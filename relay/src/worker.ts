import { DurableObject } from "cloudflare:workers";
import { type Answer, BIG, BYTES, type Clock, Room, say } from "./room.ts";

interface Env {
  ROOM: DurableObjectNamespace<Relay>;
}

const clock: Clock = {
  now: () => Date.now(),
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};

// The tab chooses the type, so the agent's client must not sniff or render it as a page.
const reply = (answer: Answer) =>
  new Response([204, 205, 304].includes(answer.status) ? null : answer.body, {
    status: answer.status,
    headers: {
      "content-type": answer.type,
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox",
    },
  });

// One object per room, named by the token: the host socket and the calls in flight, in memory only.
export class Relay extends DurableObject<Env> {
  room: Room;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const host = ctx.getWebSockets().findLast((ws) => ws.deserializeAttachment() === true) ?? null;
    this.room = new Room(clock, () => crypto.randomUUID(), host);
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const [, , , ...rest] = url.pathname.split("/");
    const path = `/${rest.join("/")}`;
    if (path === "/host") {
      if (req.headers.get("upgrade") !== "websocket") {
        return reply(say(426, "the host path takes a websocket"));
      }
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    const raw = await req.arrayBuffer();
    return reply(
      await this.room.call({
        method: req.method,
        path,
        query: url.search,
        body: new TextDecoder().decode(raw),
        bytes: raw.byteLength,
      }),
    );
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    if (typeof data !== "string") return;
    // Marks the proved socket so it is found again after hibernation; the secret is never kept.
    if (ws.deserializeAttachment() === true) return this.room.message(data);
    if (await this.room.host(ws, data, this.ctx.id.name ?? "")) ws.serializeAttachment(true);
  }

  // The runtime does not answer a close for us; 1005 and 1006 may not be sent back.
  webSocketClose(ws: WebSocket, code: number, why: string): void {
    this.room.gone(ws);
    ws.close(code === 1005 || code === 1006 ? 1000 : code, why);
  }

  webSocketError(ws: WebSocket): void {
    this.webSocketClose(ws, 1006, "");
  }
}

// The platform takes the Worker as the default export.
export default {
  fetch(req, env) {
    const [, r, token = ""] = new URL(req.url).pathname.split("/");
    if (r !== "r" || !/^[0-9a-f]{32}$/.test(token)) return reply(say(404, "no such room"));
    // Chunked bodies carry no length and are counted in the room instead.
    if (Number(req.headers.get("content-length")) > BYTES) return reply(BIG);
    return env.ROOM.get(env.ROOM.idFromName(token)).fetch(req);
  },
} satisfies ExportedHandler<Env>;
