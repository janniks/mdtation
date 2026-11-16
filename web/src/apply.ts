import { version } from "./versions.ts";
import {
  Fault,
  never,
  type Ctx,
  type Doc,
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

/** `name`, or the first of `plan-2.md`, `plan-3.md` … that no file has. */
function unique(name: string, docs: Doc[]): string {
  const taken = new Set(docs.map((d) => d.name));
  const tries = Array.from({ length: FILES + 1 }, (_, i) =>
    i === 0 ? name : name.replace(/(\.[^./]+)?$/, `-${i + 1}$1`),
  );
  return tries.find((t) => !taken.has(t)) ?? name;
}

function open(all: Session, name: string, raw: string, ctx: Ctx): Out | Fault {
  const text = plain(raw);
  if (all.docs.length >= FILES) {
    return new Fault(409, `a session holds at most ${FILES} files`);
  }
  const doc: Doc = {
    id: ctx.id(),
    name: unique(name, all.docs),
    text,
    file: { comments: [], marks: [] },
    spots: {},
    versions: [{ n: 1, at: ctx.now, by: ctx.by, began: ctx.now, text }],
    head: 1,
    kept: 1,
    news: 0,
  };
  return { all: { ...all, docs: [...all.docs, doc], front: doc.id }, events: [] };
}

/** Puts a file's step into the session and stamps its events with the next seqs and the file. */
function commit(all: Session, id: string, step: Step): Out {
  const events = step.events.map((e, i) => ({ ...e, seq: all.seq + i + 1, file: id }));
  const docs = all.docs.map((d) => (d.id === id ? step.doc : d));
  const next = { ...all, docs, events: [...all.events, ...events], seq: all.seq + events.length };
  return { all: next, events, reply: step.reply };
}

/** The only way a session changes. `id` names the file the op is for. */
export function apply(all: Session, id: string, op: Op, ctx: Ctx): Out | Fault {
  if (op.op === "open") {
    return open(all, op.name, op.text, ctx);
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
      return commit(all, id, step);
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
      return commit(all, id, step);
    }
    case "allow":
      return commit(all, id, { doc: { ...doc, images: true }, events: [] });
    case "serve":
    case "ack":
    case "add":
    case "amend":
    case "archive":
    case "revive":
    case "close":
    case "rename":
    case "front":
      return new Fault(501, `${op.op} is not built yet`);
    default:
      return never(op);
  }
}
