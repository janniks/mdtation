import { token } from "./token.ts";

export const PENDING = 8;
export const BYTES = 1_000_000;
export const RATE = 120;
export const SLOW = 10_000;
export const WAIT = 90;
export const MOST = 590;
export const GRACE = 10;

const MINUTE = 60_000;
const TEXT = "text/plain; charset=utf-8";

export interface Socket {
  send(text: string): void;
  close(code: number, why: string): void;
}
export interface Clock {
  now(): number;
  after(ms: number, run: () => void): () => void; // returns a cancel
}
export interface Call {
  method: string;
  path: string;
  query: string;
  body: string;
  bytes: number;
}
export interface Answer {
  status: number;
  type: string;
  body: string;
}

interface Held {
  done: (answer: Answer) => void;
  cancel: () => void;
  wait: boolean;
}

export const say = (status: number, line: string): Answer => ({
  status,
  type: TEXT,
  body: `${line}\n`,
});

const OFFLINE = say(503, "the document is not open, ask the person to open it");
const AWAY = say(503, "the page went away, try again");
const SILENT = say(504, "the page did not answer in time");
const TAKEN = say(409, "another agent took over this room, stop");
const BUSY = say(429, "too many calls pending, wait for an answer");
const FAST = say(429, `over ${RATE} calls a minute, slow down`);
export const BIG = say(413, "body over 1 MB");
const QUIET: Answer = { status: 204, type: TEXT, body: "" };

// Pure core of one room: the clock, the ids and the sockets come from outside.
export class Room {
  clock: Clock;
  id: () => string;
  socket: Socket | null;
  pending = new Map<string, Held>();
  start = 0; // when the current rate minute began
  count = 0; // calls in the current rate minute

  constructor(clock: Clock, id: () => string, socket: Socket | null = null) {
    this.clock = clock;
    this.id = id;
    this.socket = socket;
  }

  async host(socket: Socket, secret: string, room: string): Promise<boolean> {
    if ((await token(secret)) !== room) {
      socket.close(4003, "refused");
      return false;
    }
    const old = this.socket;
    this.socket = socket;
    if (old) {
      this.drop(AWAY);
      old.close(4000, "replaced");
    }
    socket.send(JSON.stringify({ proved: true }));
    return true;
  }

  async call(call: Call): Promise<Answer> {
    const now = this.clock.now();
    if (now - this.start >= MINUTE) {
      this.start = now;
      this.count = 0;
    }
    this.count += 1;
    if (this.count > RATE) return FAST;
    const socket = this.socket;
    if (!socket) return OFFLINE;
    if (call.bytes > BYTES) return BIG;
    const wait = call.path.endsWith("/wait");
    const open = [...this.pending].find(([, held]) => held.wait);
    if (wait && open) this.settle(open[0], TAKEN);
    if (this.pending.size >= PENDING) return BUSY;
    const id = this.id();
    const { method, path, query, body } = call;
    socket.send(JSON.stringify({ id, method, path, query, body }));
    return new Promise((done) => {
      const ms = wait ? (hold(query) + GRACE) * 1000 : SLOW;
      const cancel = this.clock.after(ms, () => this.settle(id, wait ? QUIET : SILENT));
      this.pending.set(id, { done, cancel, wait });
    });
  }

  message(text: string): void {
    const data = frame(text);
    if (data instanceof Error) return;
    const { id, ...answer } = data;
    this.settle(id, answer);
  }

  gone(socket: Socket): void {
    if (socket !== this.socket) return;
    this.socket = null;
    this.drop(AWAY);
  }

  drop(answer: Answer): void {
    for (const id of this.pending.keys()) this.settle(id, answer);
  }

  settle(id: string, answer: Answer): void {
    const held = this.pending.get(id);
    if (!held) return;
    this.pending.delete(id);
    held.cancel();
    held.done(answer);
  }
}

// Seconds the agent asked to be held: `for`, default WAIT, at most MOST.
function hold(query: string): number {
  const n = Number(new URLSearchParams(query).get("for") || WAIT);
  if (Number.isNaN(n) || n < 0) return WAIT;
  return Math.min(n, MOST);
}

// An answer frame from the tab: { id, status, type?, body? }.
function frame(text: string): Error | (Answer & { id: string }) {
  const data = json(text);
  if (data instanceof Error) return data;
  if (typeof data !== "object" || data === null || !("id" in data) || !("status" in data)) {
    return new Error("no id or status");
  }
  const { id, status } = data;
  const type = "type" in data ? data.type : TEXT;
  const body = "body" in data ? data.body : "";
  if (typeof id !== "string" || typeof status !== "number") return new Error("bad id or status");
  if (!Number.isInteger(status) || status < 200 || status > 599) return new Error("bad status");
  if (typeof type !== "string" || !/^[\x20-\x7e]+$/.test(type)) return new Error("bad type");
  if (typeof body !== "string") return new Error("bad body");
  return { id, status, type, body };
}

function json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return new Error("not json");
  }
}
