import { Fault } from "./wire.ts";

export interface Patch {
  from: number;
  to: number;
  insert: string;
}

/** The longest n at most `hi` where the first n characters of `a` and `b` agree, found by halving. */
function prefix(a: string, b: string, lo: number, hi: number): number {
  if (lo >= hi) {
    return lo;
  }
  const mid = Math.ceil((lo + hi) / 2);
  return a.slice(0, mid) === b.slice(0, mid) ? prefix(a, b, mid, hi) : prefix(a, b, lo, mid - 1);
}

/** The same from the end. */
function suffix(a: string, b: string, lo: number, hi: number): number {
  if (lo >= hi) {
    return lo;
  }
  const mid = Math.ceil((lo + hi) / 2);
  return a.slice(a.length - mid) === b.slice(b.length - mid)
    ? suffix(a, b, mid, hi)
    : suffix(a, b, lo, mid - 1);
}

/** The one span of `old` to replace to get `next`: everything between the common prefix and suffix. */
export function patch(old: string, next: string): Patch {
  const from = prefix(old, next, 0, Math.min(old.length, next.length));
  const end = suffix(old, next, 0, Math.min(old.length, next.length) - from);
  return { from, to: old.length - end, insert: next.slice(from, next.length - end) };
}

function line(text: string, at: number): number {
  return text.slice(0, at).split("\n").length - 1;
}

/** Both sides' changes to `base` in one text, or a 409 when they touch the same line. */
export function merge(base: string, mine: string, theirs: string): string | Fault {
  if (mine === base || mine === theirs) {
    return theirs;
  }
  if (theirs === base) {
    return mine;
  }
  const a = patch(base, mine);
  const b = patch(base, theirs);
  if (line(base, a.from) <= line(base, b.to) && line(base, b.from) <= line(base, a.to)) {
    return new Fault(409, "the document changed on the same lines, fetch it again");
  }
  const [first, second] = a.from <= b.from ? [a, b] : [b, a];
  return (
    base.slice(0, first.from) +
    first.insert +
    base.slice(first.to, second.from) +
    second.insert +
    base.slice(second.to)
  );
}
