import { diff } from "./diff.ts";
import { merge, patch } from "./patch.ts";
import {
  Fault,
  never,
  type Ctx,
  type Doc,
  type Fact,
  type Move,
  type Step,
  type Version,
} from "./wire.ts";

export const BURST = 60_000;
export const LONG = 300_000;
export const CHARS = 2_000;
export const KEEP = 50;

function tip(doc: Doc): Version {
  const last = doc.versions.at(-1);
  if (!last) {
    throw new Error(`file ${doc.id} has no versions`);
  }
  return last;
}

/** Changed lines of `next`, 1-based and inclusive; a deletion marks the line after it. */
function ranges(old: string, next: string): [number, number][] {
  return diff(old, next).map((h) => [h.at + 1, h.at + Math.max(h.came.length, 1)]);
}

/** Whether an edit by `ctx.by` now still belongs to the burst in the tip. */
function burst(doc: Doc, ctx: Ctx): boolean {
  const last = tip(doc);
  const before = doc.versions.at(-2);
  // Version 1 is the paste, a restored copy is a copy, and a thread's origin must keep its text.
  if (
    !before ||
    doc.head !== last.n ||
    last.name !== undefined ||
    last.from !== undefined ||
    last.by !== ctx.by ||
    Object.values(doc.spots).some((s) => s.n === last.n)
  ) {
    return false;
  }
  if (ctx.now - last.at >= BURST || ctx.now - last.began >= LONG) {
    return false;
  }
  const span = patch(before.text, last.text);
  return Math.max(span.to - span.from, span.insert.length) <= CHARS;
}

/**
 * Every named version and the newest KEEP unnamed, never the paste, the head, a thread's origin, or either side of a change of author.
 * Both sides, so dropping what lies between can never make a new pair of authors meet, or part one.
 */
function trim(list: Version[], head: number, doc: Doc): Version[] {
  const unnamed = list.filter((v) => v.name === undefined);
  if (unnamed.length <= KEEP) {
    return list;
  }
  const pinned = new Set([
    1,
    head,
    ...Object.values(doc.spots).map((s) => s.n),
    ...list
      .filter((v, i) => [list[i - 1], list[i + 1]].some((x) => x && x.by !== v.by))
      .map((v) => v.n),
  ]);
  const drop = new Set(
    unnamed
      .filter((v) => !pinned.has(v.n))
      .slice(0, unnamed.length - KEEP)
      .map((v) => v.n),
  );
  return list.filter((v) => !drop.has(v.n));
}

function write(at: number, by: string, n: number, old: string, next: string): Fact {
  return { at, by, version: n, event: "write", ranges: ranges(old, next) };
}

/**
 * The write event for the burst in the tip, now that a new version closes it.
 * A person's op closes their own burst; an agent's closes everyone else's. Version 1 and restored copies were never a burst.
 */
function close(doc: Doc, ctx: Ctx): Fact[] {
  const last = tip(doc);
  const before = doc.versions.at(-2);
  if (!before || last.from !== undefined || (last.by === ctx.by) === ctx.agent) {
    return [];
  }
  return [write(last.at, last.by, last.n, before.text, last.text)];
}

/** A new version at the tip, and the event for the burst it closes. */
function append(doc: Doc, text: string, ctx: Ctx, from?: number): Step {
  const n = tip(doc).n + 1;
  const fresh: Version = { n, at: ctx.now, by: ctx.by, began: ctx.now, text };
  const versions = trim([...doc.versions, from === undefined ? fresh : { ...fresh, from }], n, doc);
  return { doc: { ...doc, text, versions, head: n }, events: close(doc, ctx) };
}

/** `append`, announcing the new version at once: a put or a restore is not a burst. */
function announce(doc: Doc, text: string, ctx: Ctx, from?: number): Step {
  const step = append(doc, text, ctx, from);
  return {
    ...step,
    events: [...step.events, write(ctx.now, ctx.by, step.doc.head, doc.text, text)],
  };
}

function edit(doc: Doc, text: string, ctx: Ctx): Step {
  if (text === doc.text) {
    return { doc, events: [] };
  }
  if (!burst(doc, ctx)) {
    return append(doc, text, ctx);
  }
  const amended = { ...tip(doc), at: ctx.now, text };
  return { doc: { ...doc, text, versions: [...doc.versions.slice(0, -1), amended] }, events: [] };
}

function put(doc: Doc, text: string, base: string | undefined, ctx: Ctx): Step | Fault {
  const last = tip(doc).text;
  const merged = base === undefined ? text : merge(base, text, last);
  if (merged instanceof Fault) {
    return merged;
  }
  if (merged === last) {
    return { doc, events: [] };
  }
  return announce({ ...doc, text: last }, merged, ctx);
}

function check(doc: Doc, name: string, ctx: Ctx): Step | Fault {
  const label = name.trim();
  if (!label) {
    return new Fault(400, "a checkpoint needs a name");
  }
  const versions = doc.versions.map((v) => (v.n === doc.head ? { ...v, name: label } : v));
  const event: Fact = { at: ctx.now, by: ctx.by, version: doc.head, event: "check", name: label };
  return { doc: { ...doc, versions }, events: [event] };
}

function walk(doc: Doc, by: -1 | 1): Step | Fault {
  const at = doc.versions.findIndex((v) => v.n === doc.head);
  const target = doc.versions[at + by];
  if (!target) {
    return new Fault(400, by < 0 ? "nothing to undo" : "nothing to redo");
  }
  return { doc: { ...doc, head: target.n, text: target.text }, events: [] };
}

function find(doc: Doc, n: number): Version | Fault {
  return doc.versions.find((v) => v.n === n) ?? new Fault(404, `there is no version ${n}`);
}

/** One op on one file's versions. Pure: time and author come in `ctx`. */
export function version(doc: Doc, op: Move, ctx: Ctx): Step | Fault {
  switch (op.op) {
    case "edit":
      return edit(doc, op.text, ctx);
    case "put":
      return put(doc, op.text, op.base, ctx);
    case "check":
      return check(doc, op.name, ctx);
    case "undo":
      return walk(doc, -1);
    case "redo":
      return walk(doc, 1);
    case "restore": {
      const old = find(doc, op.n);
      if (old instanceof Fault) {
        return old;
      }
      return announce(doc, old.text, ctx, old.n);
    }
    case "keep": {
      const kept = find(doc, op.n);
      if (kept instanceof Fault) {
        return kept;
      }
      return { doc: { ...doc, kept: kept.n }, events: [] };
    }
    default:
      return never(op);
  }
}
