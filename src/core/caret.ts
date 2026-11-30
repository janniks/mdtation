/**
 * Visual-row caret on top of the line viewport. Pure.
 * A caret addresses one rendered row: `line` plus `seg`, the row index inside
 * that line's block (wrap segments first, then inline comment rows).
 * `rows(line)` is the block height (0 when hidden), as `span()` reports it.
 */
import type { Viewport } from "./viewport.ts";

export interface Caret {
  readonly line: number;
  readonly seg: number;
}

export type Rows = (line: number) => number;

/** Move one visual row up or down, skipping hidden lines; clamps at the ends. */
export function step(c: Caret, d: 1 | -1, total: number, rows: Rows): Caret {
  if (d > 0) {
    if (c.seg + 1 < rows(c.line)) {
      return { line: c.line, seg: c.seg + 1 };
    }
    for (let l = c.line + 1; l < total; l++) {
      if (rows(l) > 0) return { line: l, seg: 0 };
    }
    return c;
  }
  if (c.seg > 0) {
    return { line: c.line, seg: c.seg - 1 };
  }
  for (let l = c.line - 1; l >= 0; l--) {
    if (rows(l) > 0) return { line: l, seg: rows(l) - 1 };
  }
  return c;
}

/** Caret for the screen row `row` below the window's top caret `top`, or null past the end. */
export function place(top: Caret, row: number, total: number, rows: Rows): Caret | null {
  // The first line contributes only the rows left after `top.seg` scrolled off.
  let acc = -top.seg;
  for (let l = Math.max(0, top.line); l < total; l++) {
    const n = rows(l);
    if (row < acc + n) {
      return { line: l, seg: row - acc };
    }
    acc += n;
  }
  return null;
}

/** Rendered rows from `a` down to `b`; negative when `b` sits above `a`.
 * With `cap`, stops counting once the magnitude reaches it (callers only ask "at least N"). */
export function gap(a: Caret, b: Caret, rows: Rows, cap = Infinity): number {
  if (a.line > b.line) {
    return -gap(b, a, rows, cap);
  }
  let n = b.seg - a.seg;
  for (let l = a.line; l < b.line && n < cap; l++) n += rows(l);
  return n;
}

/** Whether `b` sits strictly below `a`. */
function after(a: Caret, b: Caret): boolean {
  return b.line > a.line || (b.line === a.line && b.seg > a.seg);
}

/** The document's last rendered row. */
export function end(total: number, rows: Rows): Caret {
  return pin({ line: total - 1, seg: Infinity }, total, rows);
}

/** Clamp a stale caret onto a real row of its (or the nearest visible) line. */
export function pin(c: Caret, total: number, rows: Rows): Caret {
  const line = Math.max(0, Math.min(c.line, total - 1));
  const n = rows(line);
  if (n > 0) {
    return { line, seg: Math.max(0, Math.min(c.seg, n - 1)) };
  }
  // Nothing visible below (say, trailing lines merged into a flowed paragraph): go up instead.
  const down = step({ line, seg: 0 }, 1, total, rows);
  return rows(down.line) > 0 ? down : step({ line, seg: 0 }, -1, total, rows);
}

/** The first row the window may start on. */
function home(vp: Viewport, total: number, rows: Rows): Caret {
  return pin({ line: vp.first ?? 0, seg: 0 }, total, rows);
}

/** Whether the window can scroll one row toward `d` without showing empty rows. */
export function free(vp: Viewport, d: 1 | -1, total: number, rows: Rows): boolean {
  const top = { line: vp.offset, seg: vp.skip ?? 0 };
  return d > 0 ? place(top, vp.height, total, rows) !== null : after(home(vp, total, rows), top);
}

/** Top row that puts the first row of `c`'s line on screen row `row`, whatever changed around it,
 * moved only as far as `fill` needs. With `low` off (a section jump) blank rows may stay under the end. */
export function hold(
  vp: Viewport,
  c: Caret,
  row: number,
  total: number,
  rows: Rows,
  low = true,
): Caret {
  const first = home(vp, total, rows);
  let top = { line: c.line, seg: -Math.min(row, vp.height - 1 - c.seg) };
  while (top.seg < 0 && after(first, { line: top.line, seg: 0 })) {
    const up = step({ line: top.line, seg: 0 }, -1, total, rows);
    top = { line: up.line, seg: top.seg + up.seg + 1 };
  }
  return fill(vp, after(c, top) ? c : top, total, rows, low);
}

/** No blank rows while text is off screen: none above the first line, and none under the last
 * unless the window starts at the first. */
function fill(vp: Viewport, top: Caret, total: number, rows: Rows, low = true): Caret {
  const first = home(vp, total, rows);
  top = { line: top.line, seg: Math.max(0, top.seg) };
  // Each row the top climbs shows one more row under the last.
  let n = low ? vp.height - 1 - gap(top, end(total, rows), rows, vp.height) : 0;
  for (; n > 0 && after(first, top); n--) {
    top = step(top, -1, total, rows);
  }
  return top;
}

/** The window's top row: the caret keeps `margin` rows on each side, then `fill` closes any gap.
 * Row-granular, so scrolling advances one wrapped row at a time and a tall block
 * may start half off the top.
 * With `row`, the screen row the caret stood on before a move, the window follows by the
 * smallest shift: the margin asks for no more than the caret had. */
export function fit(vp: Viewport, c: Caret, total: number, rows: Rows, row?: number): Caret {
  if (total <= 0 || vp.height <= 0) {
    return { line: vp.offset, seg: vp.skip ?? 0 };
  }
  const m = Math.max(0, Math.min(vp.margin ?? 0, Math.floor((vp.height - 1) / 2)));
  const first = home(vp, total, rows);
  const tail = end(total, rows);
  let top = pin({ line: vp.offset, seg: vp.skip ?? 0 }, total, rows);
  // After a move from screen row `row` the margin asks for no more than the caret already had.
  const above = Math.min(m, Math.max(0, row ?? m));
  const under = Math.min(m, Math.max(0, vp.height - 1 - (row ?? 0)));
  // The caret may have moved above the window; never start below it.
  if (after(c, top)) {
    top = c;
  }
  // Margin above, then caret plus margin below, both measured in rendered rows.
  while (after(first, top) && gap(top, c, rows, above) < above) {
    top = step(top, -1, total, rows);
  }
  const below = Math.min(under, gap(c, tail, rows, m));
  while (gap(top, c, rows, vp.height) + 1 + below > vp.height) {
    top = step(top, 1, total, rows);
  }
  return fill(vp, top, total, rows);
}
