/** Pure parts of the tabs: the names in the strip and the strip's window. */
import { cut } from "./renderer.ts";

/** Longest name a tab shows, in cells; a longer one ends in `…`. */
const LONG = 24;

/** Shortest names that tell the files apart: `README.md`, or `docs/README.md` next to `site/README.md`. */
export function names(files: readonly string[], depth = files.map(() => 1)): string[] {
  const parts = files.map((f) => f.split("/").filter(Boolean));
  const shown = parts.map((p, i) => p.slice(-depth[i]!).join("/"));
  const more = depth.map(
    (d, i) => d + Number(d < parts[i]!.length && shown.some((s, j) => j !== i && s === shown[i])),
  );
  return more.some((d, i) => d !== depth[i]) ? names(files, more) : shown.map((s) => cut(s, LONG));
}

/** First tab of the strip's window, `widths` in cells: `from` unless the front tab would be cut,
 * then the least move; never empty room on the right while tabs hide on the left. */
export function span(widths: readonly number[], front: number, from: number, room: number): number {
  const fits = (a: number, b: number) => widths.slice(a, b).reduce((x, y) => x + y, 0) <= room;
  const fill = widths.findIndex((_, i) => fits(i, widths.length));
  const start = fill < 0 ? from : Math.min(from, fill);
  if (front < start) {
    return front;
  }
  const at = widths.findIndex((_, i) => i >= start && fits(i, front + 1));
  return at < 0 || at > front ? front : at;
}
