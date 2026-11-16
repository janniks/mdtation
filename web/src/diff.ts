export interface Hunk {
  at: number; // 0-based line in the new text where the hunk sits
  gone: string[];
  came: string[];
}

// Past this many changed lines the middle is one hunk: the trace grows with its square (1,000 is 4 MB).
const EDITS = 1_000;

/** How many lines `x` from `i` and `y` from `j` share. */
function slide(x: string[], y: string[], i: number, j: number): number {
  const at = { k: 0 };
  while (i + at.k < x.length && j + at.k < y.length && x[i + at.k] === y[j + at.k]) {
    at.k += 1;
  }
  return at.k;
}

/** Myers' O(ND) walk: per number of edits `d`, the furthest line of `x` reached on each diagonal. Null past EDITS. */
function trace(x: string[], y: string[]): Int32Array[] | null {
  const max = Math.min(x.length + y.length, EDITS);
  const off = max + 1;
  const v = new Int32Array(2 * max + 3);
  const out: Int32Array[] = [];
  for (const d of Array.from({ length: max + 1 }).keys()) {
    for (const k of Array.from({ length: d + 1 }, (_, i) => -d + 2 * i)) {
      const down = k === -d || (k !== d && (v[off + k - 1] ?? 0) < (v[off + k + 1] ?? 0));
      const i = down ? (v[off + k + 1] ?? 0) : (v[off + k - 1] ?? 0) + 1;
      const end = i + slide(x, y, i, i - k);
      v[off + k] = end;
      if (end >= x.length && end - k >= y.length) {
        out.push(v.slice(off - d, off + d + 1));
        return out;
      }
    }
    out.push(v.slice(off - d, off + d + 1));
  }
  return null;
}

/** One edit, and where the walk stood in both texts before it. */
interface Step {
  gone: boolean;
  i: number;
  j: number;
}

/** The edits of the shortest script, first to last, walking the trace back from the end. */
function steps(x: string[], y: string[], log: Int32Array[]): Step[] {
  const at = { i: x.length, j: y.length };
  const out: Step[] = [];
  for (const d of Array.from(log.keys()).toReversed().slice(0, -1)) {
    const k = at.i - at.j;
    const prev = (q: number) => log[d - 1]?.[q + d - 1] ?? 0;
    const down = k === -d || (k !== d && prev(k - 1) < prev(k + 1));
    const pk = down ? k + 1 : k - 1;
    at.i = prev(pk);
    at.j = at.i - pk;
    out.push({ gone: !down, i: at.i, j: at.j });
  }
  return out.toReversed();
}

/** Edits that touch make one hunk, placed by its line in `y`. */
function group(x: string[], y: string[], list: Step[]): Hunk[] {
  const hunks: Hunk[] = [];
  const after = { i: -1, j: -1 };
  for (const s of list) {
    const last = hunks.at(-1);
    const hunk =
      last && s.i === after.i && s.j === after.j ? last : { at: s.j, gone: [], came: [] };
    if (hunk !== last) {
      hunks.push(hunk);
    }
    if (s.gone) {
      hunk.gone.push(x[s.i] ?? "");
    }
    if (!s.gone) {
      hunk.came.push(y[s.j] ?? "");
    }
    after.i = s.gone ? s.i + 1 : s.i;
    after.j = s.gone ? s.j : s.j + 1;
  }
  return hunks;
}

/** How many leading lines `a` and `b` share. */
function same(a: string[], b: string[]): number {
  return slide(a, b, 0, 0);
}

function lines(text: string): string[] {
  return text === "" ? [] : text.split("\n");
}

/** The changes from `old` to `next` by line, deletions included. */
export function diff(old: string, next: string): Hunk[] {
  const a = lines(old);
  const b = lines(next);
  const top = same(a, b);
  const tail = same(a.slice(top).toReversed(), b.slice(top).toReversed());
  const x = a.slice(top, a.length - tail);
  const y = b.slice(top, b.length - tail);
  if (x.length === 0 && y.length === 0) {
    return [];
  }
  const log = trace(x, y);
  if (!log) {
    return [{ at: top, gone: x, came: y }];
  }
  return group(x, y, steps(x, y, log)).map((h) => ({ ...h, at: h.at + top }));
}
