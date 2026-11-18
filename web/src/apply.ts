import { tidy, unique } from "./links.ts";
import { named } from "./render.ts";
import { ack, thread } from "./threads.ts";
import { version } from "./versions.ts";
import {
  Fault,
  never,
  type Ctx,
  type Doc,
  type Event,
  type Fact,
  type Op,
  type Out,
  type Session,
  type Step,
} from "./wire.ts";

export const blank: Session = { v: 2, docs: [], front: "", events: [], seq: 0, seen: 0, sent: 0 };

export const FILES = 20;

// Prose of this size renders in about 300 ms (measured in node); a page of nothing but `![` takes seconds.
export const LIMIT = 1_000_000;

/** The one normalisation: every line break becomes "\n", so the editor and the stored text agree on lines. */
export function plain(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

const FULL = `a session holds at most ${FILES} files`;

/** A fault when `text` is past the limit, so no file grows past what loads again. */
function fits(text: string): Fault | null {
  if (text.length <= LIMIT) {
    return null;
  }
  return new Fault(
    413,
    `That makes ${Math.ceil(text.length / 1000)} kB. The most a file holds is ${LIMIT / 1000} kB.`,
  );
}

/** `id` in front, its news cleared. */
function show(all: Session, id: string): Session {
  const docs = all.docs.map((d) => (d.id === id && d.news > 0 ? { ...d, news: 0 } : d));
  return { ...all, docs, front: id };
}

/** An agent's file lands behind the one in front, marked; anyone else's comes to the front. */
function add(all: Session, doc: Doc, ctx: Ctx): Session {
  const behind = ctx.agent && all.front !== "";
  const docs = [...all.docs, behind ? { ...doc, news: doc.news + 1 } : doc];
  return behind ? { ...all, docs } : show({ ...all, docs }, doc.id);
}

/** An empty untitled file nobody typed into: opening another takes its place, closing it keeps no spare. */
export function idle(doc: Doc): boolean {
  return doc.auto === true && doc.text === "" && doc.versions.length === 1;
}

/** A file still on its untitled name, renamed after its first heading. */
function follow(all: Session, doc: Doc): Doc {
  if (!doc.auto) {
    return doc;
  }
  const name = unique(
    all.docs.filter((d) => d.id !== doc.id).map((d) => d.name),
    tidy(named(doc.text)),
  );
  return name === doc.name ? doc : { ...doc, name };
}

function open(before: Session, name: string, raw: string, ctx: Ctx): Out | Fault {
  const text = plain(raw);
  const [lone, ...rest] = before.docs;
  const all = lone && rest.length === 0 && idle(lone) ? { ...before, docs: [], front: "" } : before;
  if (all.docs.length >= FILES) {
    return new Fault(409, FULL);
  }
  const big = fits(text);
  if (big) {
    return big;
  }
  const doc: Doc = {
    id: ctx.id(),
    name: unique(
      all.docs.map((d) => d.name),
      tidy(name),
    ),
    text,
    file: { comments: [], marks: [] },
    spots: {},
    versions: [{ n: 1, at: ctx.now, by: ctx.by, began: ctx.now, text }],
    head: 1,
    kept: 1,
    news: 0,
    ...(tidy(name) === "untitled.md" ? { auto: true as const } : {}),
  };
  return { all: add(all, doc, ctx), events: [] };
}

/** The file moves to the spare, the one there before gone for good; its events keep the name it had, and the front goes to its neighbour. */
function close(all: Session, doc: Doc): Out {
  const at = all.docs.indexOf(doc);
  const docs = all.docs.filter((d) => d !== doc);
  const events = all.events.map((e) => (e.file === doc.id ? { ...e, gone: doc.name } : e));
  const next = { ...all, docs, events, spare: idle(doc) ? all.spare : doc };
  if (all.front !== doc.id) {
    return { all: next, events: [] };
  }
  const near = docs[at] ?? docs[at - 1];
  return { all: near ? show(next, near.id) : { ...next, front: "" }, events: [] };
}

function back(all: Session, ctx: Ctx): Out | Fault {
  const { spare, ...rest } = all;
  if (!spare) {
    return new Fault(404, "no closed file to bring back");
  }
  if (all.docs.length >= FILES) {
    return new Fault(409, FULL);
  }
  const name = unique(
    all.docs.map((d) => d.name),
    spare.name,
  );
  // Its events are a live file's again.
  const events = all.events.map((e) => {
    if (e.file !== spare.id) {
      return e;
    }
    const { gone: _, ...kept } = e;
    return kept;
  });
  return { all: add({ ...rest, events }, { ...spare, name, news: 0 }, ctx), events: [] };
}

function rename(all: Session, doc: Doc, name: string): Out | Fault {
  if (tidy(name) !== name) {
    return new Fault(
      400,
      "A name is a path inside the session: no hidden characters, and no empty, . or .. parts.",
    );
  }
  if (all.docs.some((d) => d !== doc && d.name === name)) {
    return new Fault(409, `Another file is named ${name}.`);
  }
  const docs = all.docs.map((d) => {
    if (d !== doc) {
      return d;
    }
    const { auto: _, ...rest } = d;
    return { ...rest, name };
  });
  return { all: { ...all, docs }, events: [] };
}

/** What an agent's step adds to a background file's mark: its new version and its new comments. */
function news(before: Doc, step: Step): number {
  const grew = (step.doc.versions.at(-1)?.n ?? 0) > (before.versions.at(-1)?.n ?? 0);
  const said = step.events.filter((e) => e.event === "comment" && e.what === "new").length;
  return (grew ? 1 : 0) + said;
}

/** The event not yet sent to the agent that an edit of the same comment folds into: its new or an earlier edit, when that is its last. */
function unsent(all: Session, fact: Fact): Event | undefined {
  if (fact.event !== "comment" || fact.what !== "edit") {
    return undefined;
  }
  const sent = Math.max(all.sent, all.seen);
  // Only the comment's last event: after an archive or a restore, an edit is news of its own.
  const last = all.events.findLast(
    (e) => e.seq > sent && e.event === "comment" && e.id === fact.id,
  );
  return last?.event === "comment" && (last.what === "new" || last.what === "edit")
    ? last
    : undefined;
}

/**
 * Puts a file's step into the session and stamps its events with the next seqs and the file.
 * A comment edited again before the agent saw it keeps one event, with its seq, its kind and its quote.
 */
function commit(all: Session, id: string, raw: Step, ctx: Ctx): Out {
  const before = all.docs.find((d) => d.id === id);
  const count = ctx.agent && id !== all.front && before ? news(before, raw) : 0;
  const step = count > 0 ? { ...raw, doc: { ...raw.doc, news: raw.doc.news + count } } : raw;
  const docs = all.docs.map((d) => (d.id === id ? step.doc : d));
  const [fact] = step.events;
  const old = fact && step.events.length === 1 ? unsent(all, fact) : undefined;
  if (old?.event === "comment" && fact?.event === "comment") {
    const merged: Event = {
      ...fact,
      seq: old.seq,
      file: id,
      what: old.what,
      ...(old.quote === undefined ? {} : { quote: old.quote }),
    };
    const events = all.events.map((e) => (e === old ? merged : e));
    return { all: { ...all, docs, events }, events: [merged], reply: step.reply };
  }
  const events = step.events.map((e, i) => ({ ...e, seq: all.seq + i + 1, file: id }));
  const next = { ...all, docs, events: [...all.events, ...events], seq: all.seq + events.length };
  return { all: next, events, reply: step.reply };
}

/** The only way a session changes. `id` names the file the op is for. */
export function apply(all: Session, id: string, op: Op, ctx: Ctx): Out | Fault {
  if (op.op === "open") {
    return open(all, op.name, op.text, ctx);
  }
  if (op.op === "back") {
    return back(all, ctx);
  }
  if (op.op === "ack") {
    const next = ack(all, op.seq);
    if (next instanceof Fault) {
      return next;
    }
    return { all: next, events: [] };
  }
  const doc = all.docs.find((d) => d.id === id);
  if (!doc) {
    return new Fault(404, `there is no file ${id}`);
  }
  switch (op.op) {
    case "put": {
      const step = version(
        doc,
        { ...op, text: plain(op.text), ...(op.base === undefined ? {} : { base: plain(op.base) }) },
        ctx,
      );
      if (step instanceof Fault) {
        return step;
      }
      return fits(step.doc.text) ?? commit(all, id, { ...step, doc: follow(all, step.doc) }, ctx);
    }
    case "edit":
    case "check":
    case "undo":
    case "redo":
    case "restore":
    case "keep": {
      const step = version(doc, op, ctx);
      if (step instanceof Fault) {
        return step;
      }
      return fits(step.doc.text) ?? commit(all, id, { ...step, doc: follow(all, step.doc) }, ctx);
    }
    case "add":
    case "amend":
    case "archive":
    case "revive": {
      const step = thread(doc, op, ctx);
      if (step instanceof Fault) {
        return step;
      }
      return commit(all, id, step, ctx);
    }
    case "allow":
      return commit(all, id, { doc: { ...doc, images: true }, events: [] }, ctx);
    case "close":
      return close(all, doc);
    case "rename":
      return rename(all, doc, op.name);
    case "front":
      return { all: show(all, id), events: [] };
    case "serve":
      return new Fault(501, `${op.op} is not built yet`);
    default:
      return never(op);
  }
}
