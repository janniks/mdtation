// Comment threads: where they were made, where they sit now, and the event log the agent reads. Pure.
import { CommentStore, type Comment } from "../../src/core/comment.ts";
import { anchorFor } from "../../src/core/comments.ts";
import { parseDocument } from "../../src/core/document.ts";
import { read as inline } from "../../src/core/read.ts";
import { track, type Spot } from "../../src/core/track.ts";
import {
  Fault,
  never,
  type Ctx,
  type Doc,
  type Fact,
  type Op,
  type Session,
  type Step,
  type Version,
} from "./wire.ts";

/** Where a thread sits on the head text: a 0-based line, and how sure `track` is of it. */
export interface Place {
  line: number;
  sure: number;
}

/** The ops that change a file's threads. */
export type Talk = Extract<Op, { op: "add" | "amend" | "archive" | "revive" }>;

/** Below this a thread says "line changed" and shows its quote. */
export const SURE = 0.6;

/** The most characters a comment or its quote holds. */
export const NOTE = 10_000;

// The person's name in what the agent reads, as the CLI writes it for a comment with no author.
const ME = "you";

/** One origin version tracked onto a head text, and which of its lines read the same as another. */
interface Trail {
  head: string;
  map: Spot[];
  lines: string[];
  twice: Set<string>;
}

// Versions are never changed in place, so a version is its own key; a new head text tracks again.
const trails = new WeakMap<Version, Trail>();

function follow(origin: Version, head: string): Trail {
  const kept = trails.get(origin);
  if (kept?.head === head) {
    return kept;
  }
  const lines = origin.text.split("\n");
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const line of lines.map((l) => l.trim())) {
    if (seen.has(line)) {
      twice.add(line);
    }
    seen.add(line);
  }
  const made = { head, map: track(lines, head.split("\n")), lines, twice };
  trails.set(origin, made);
  return made;
}

/** Where a thread made at `spot` sits on the head text. */
function locate(doc: Doc, spot: { n: number; line: number }): Place {
  if (spot.n === doc.head) {
    return { line: spot.line, sure: 1 };
  }
  const origin = doc.versions.find((v) => v.n === spot.n);
  const trail = origin ? follow(origin, doc.text) : undefined;
  const to = trail?.map[spot.line];
  if (!trail || !to) {
    return { line: Math.min(spot.line, doc.text.split("\n").length - 1), sure: 0 };
  }
  if (!trail.twice.has(trail.lines[spot.line]?.trim() ?? "")) {
    return { line: to.to, sure: to.sure };
  }
  // A line that repeats (a fence, a rule, a table header) is only as sure as a neighbour that went along with it.
  const agrees = (line: number, at: number) => {
    const near = trail.map[line];
    return near !== undefined && near.sure >= SURE && near.to === at;
  };
  const held = agrees(spot.line + 1, to.to + 1) || agrees(spot.line - 1, to.to - 1);
  return { line: to.to, sure: held ? to.sure : Math.min(to.sure, 0.5) };
}

/** The line where comment `c`'s thread sits now. */
function where(doc: Doc, c: Comment): number {
  const spot = doc.spots[c.re ?? c.id];
  return spot ? locate(doc, spot).line : 0;
}

/** Every thread's place, from the version it was made on: one `track(origin, head)` per origin version. */
export function place(doc: Doc): Record<string, Place> {
  const at = Object.fromEntries(
    Object.entries(doc.spots).map(([id, spot]): [string, Place] => [id, locate(doc, spot)]),
  );
  const replies = doc.file.comments.flatMap((c): [string, Place][] => {
    const top = c.re === undefined ? undefined : at[c.re];
    return top ? [[c.id, top]] : [];
  });
  return { ...at, ...Object.fromEntries(replies) };
}

/** The comments anchored on the head text, so core's `byLine` and `read` work unchanged. Derived, never saved. */
export function placed(doc: Doc): CommentStore {
  const at = place(doc);
  const comments = doc.file.comments.map((c): Comment => {
    const p = at[c.id];
    if (!p) {
      return c;
    }
    const { lost: _, ...rest } = c;
    return {
      ...rest,
      anchor: { kind: "line", n: p.line },
      ...(p.sure < SURE ? { lost: true } : {}),
    };
  });
  return CommentStore.fromJSON({ comments, marks: doc.file.marks });
}

/** The markdown, with the open comments inlined under their lines when `comments` is set. */
export function read(doc: Doc, comments: boolean): string {
  if (!comments) {
    return doc.text;
  }
  const store = placed(doc);
  const out = inline(store.live(), store, parseDocument(doc.text), ME);
  // Core joins the lines and adds a break after the last, one more than the text has.
  return out.slice(0, -1);
}

/** The events past the cursor that `agent` did not make itself. */
export function fresh(all: Session, agent: string): Session["events"] {
  return all.events.filter((e) => e.seq > all.seen && e.by !== agent);
}

/** Moves the cursor forward to `seq`, never back and never past the last event, and drops what it passed. */
export function ack(all: Session, seq: number): Session | Fault {
  if (!Number.isInteger(seq) || seq < 0) {
    return new Fault(400, "ack must be a whole number");
  }
  const seen = Math.max(all.seen, Math.min(seq, all.seq));
  return { ...all, seen, events: all.events.filter((e) => e.seq > seen) };
}

/** How far the person's last word in a thread got: made, sent in a wait answer, acked, or answered by the agent. */
export function state(all: Session, id: string): "new" | "sent" | "received" | "replied" {
  const list = all.docs.flatMap((d) => d.file.comments).filter((c) => c.id === id || c.re === id);
  const last = list.toSorted((a, b) => a.createdAt - b.createdAt).at(-1);
  if (last?.agent) {
    return "replied";
  }
  const mine = new Set(list.filter((c) => !c.agent).map((c) => c.id));
  const seq = all.events.reduce(
    (top, e) => (e.event === "comment" && mine.has(e.id) ? Math.max(top, e.seq) : top),
    0,
  );
  if (seq === 0) {
    return "received";
  }
  return seq <= all.sent ? "sent" : "new";
}

function check(text: string, quote?: string): Fault | null {
  if (!text.trim()) {
    return new Fault(400, "a comment needs text");
  }
  if (text.length > NOTE || (quote?.length ?? 0) > NOTE) {
    return new Fault(400, `a comment holds at most ${NOTE} characters`);
  }
  return null;
}

function find(doc: Doc, id: string): Comment | Fault {
  return doc.file.comments.find((c) => c.id === id) ?? new Fault(404, `there is no thread ${id}`);
}

/** The event for a change to `c` on the 0-based `line`; only a new comment carries its quote. */
function event(
  doc: Doc,
  c: Comment,
  what: "new" | "edit" | "archive" | "restore",
  line: number,
  ctx: Ctx,
): Fact {
  return {
    at: ctx.now,
    by: ctx.by,
    version: doc.head,
    event: "comment",
    what,
    id: c.id,
    line: line + 1,
    text: c.text,
    ...(c.quote === undefined || what !== "new" ? {} : { quote: c.quote }),
    ...(c.re === undefined ? {} : { re: c.re }),
  };
}

function add(doc: Doc, op: Extract<Talk, { op: "add" }>, ctx: Ctx): Step | Fault {
  const bad = check(op.text, op.quote);
  if (bad) {
    return bad;
  }
  const base = {
    id: ctx.id(),
    text: op.text,
    createdAt: ctx.now,
    ...(op.quote ? { quote: op.quote } : {}),
    ...(ctx.agent ? { author: ctx.by, agent: true as const } : {}),
  };
  if (op.re !== undefined) {
    const parent = find(doc, op.re);
    if (parent instanceof Fault) {
      return parent;
    }
    const top = find(doc, parent.re ?? parent.id);
    if (top instanceof Fault) {
      return top;
    }
    if (top.archivedAt !== undefined) {
      return new Fault(409, `thread ${top.id} is archived`);
    }
    const reply: Comment = { ...base, anchor: top.anchor, re: top.id };
    const next = { ...doc, file: { ...doc.file, comments: [...doc.file.comments, reply] } };
    const made = event(next, reply, "new", where(next, reply), ctx);
    return { doc: next, events: [made], reply: { id: reply.id } };
  }
  const text = parseDocument(doc.text);
  const line = op.line;
  if (line === undefined) {
    return new Fault(400, "a comment needs a line or a thread to answer");
  }
  if (!Number.isInteger(line) || line < 0 || line >= text.lines.length) {
    return new Fault(400, `there is no line ${line + 1}`);
  }
  const made: Comment = { ...base, anchor: anchorFor(text, line) };
  const next = {
    ...doc,
    file: { ...doc.file, comments: [...doc.file.comments, made] },
    spots: { ...doc.spots, [made.id]: { n: doc.head, line } },
  };
  return { doc: next, events: [event(next, made, "new", line, ctx)], reply: { id: made.id } };
}

function amend(doc: Doc, id: string, text: string, ctx: Ctx): Step | Fault {
  const c = find(doc, id);
  if (c instanceof Fault) {
    return c;
  }
  if (ctx.agent ? c.author !== ctx.by : c.author !== undefined) {
    return new Fault(403, "only its author can change a comment");
  }
  const bad = check(text);
  if (bad) {
    return bad;
  }
  if (text === c.text) {
    return { doc, events: [] };
  }
  const changed = { ...c, text };
  const comments = doc.file.comments.map((x) => (x.id === id ? changed : x));
  const next = { ...doc, file: { ...doc.file, comments } };
  return { doc: next, events: [event(next, changed, "edit", where(next, changed), ctx)] };
}

/** Archives or revives a comment with its replies; one event, none when nothing changes. */
function shelve(doc: Doc, id: string, off: boolean, ctx: Ctx): Step | Fault {
  const c = find(doc, id);
  if (c instanceof Fault) {
    return c;
  }
  if ((c.archivedAt !== undefined) === off) {
    return { doc, events: [] };
  }
  const comments = doc.file.comments.map((x): Comment => {
    if (x.id !== id && x.re !== id) {
      return x;
    }
    const { archivedAt: _, ...rest } = x;
    return off ? { ...rest, archivedAt: ctx.now } : rest;
  });
  const next = { ...doc, file: { ...doc.file, comments } };
  const what = off ? "archive" : "restore";
  return { doc: next, events: [event(next, c, what, where(next, c), ctx)] };
}

/** One op on one file's threads. Pure: time, author and ids come in `ctx`. */
export function thread(doc: Doc, op: Talk, ctx: Ctx): Step | Fault {
  switch (op.op) {
    case "add":
      return add(doc, op, ctx);
    case "amend":
      return amend(doc, op.id, op.text, ctx);
    case "archive":
      return shelve(doc, op.id, true, ctx);
    case "revive":
      return shelve(doc, op.id, false, ctx);
    default:
      return never(op);
  }
}
