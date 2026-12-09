/** Pure parts of the tabs: the names in the strip, the strip's window, and the opener's rows. */
import type { Command } from "./commands.ts";
import { score } from "./fuzzy.ts";
import { cut as clip } from "./renderer.ts";

/** Longest name a tab shows, in cells; a longer one ends in `…`. */
const LONG = 24;

/** Shortest names that tell the files apart: `README.md`, or `docs/README.md` next to `site/README.md`. */
export function names(files: readonly string[], depth = files.map(() => 1)): string[] {
  const parts = files.map((f) => f.split("/").filter(Boolean));
  const shown = parts.map((p, i) => p.slice(-depth[i]!).join("/"));
  const more = depth.map(
    (d, i) => d + Number(d < parts[i]!.length && shown.some((s, j) => j !== i && s === shown[i])),
  );
  return more.some((d, i) => d !== depth[i]) ? names(files, more) : shown.map((s) => clip(s, LONG));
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

/** A tab as the opener lists it. */
export interface Row {
  readonly name: string;
  /** Its place in the strip, from 1. */
  readonly place: number;
  /** When it was last in front. */
  readonly used: number;
}

/** `path` with the `home` folder shown as `~`: the folder itself, or what is under it. */
export function tilde(path: string, home: string): string {
  return path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}

/** `docs/re` is directory `docs/` and query `re`. */
export function cut(query: string): { dir: string; rest: string } {
  const at = query.lastIndexOf("/") + 1;
  return { dir: query.slice(0, at), rest: query.slice(at) };
}

/** The opener's rows for `query`: `tabs` (all but the front one) most recently used first, then the
 * `files` of a folder (folders end in `/`): `../`, folders, its own files, then files deeper down
 * (`sub/x.md`, the folder part muted), each by name or path. A query filters
 * and sorts both groups by score, tabs staying on top; a query that leads with a folder lists only
 * that folder's files. The row to select is the best of both, a tab on a tie; with no query the
 * first tab, else the first file. Ids are `tab:<place>`, and `file:` with the folder typed and the name. */
export function rows(
  query: string,
  tabs: readonly Row[],
  files: readonly string[],
  where = "",
): { list: Command[]; sel: number } {
  const { dir, rest } = cut(query);
  const order = [
    ...files.filter((f) => f === "../"),
    ...files.filter((f) => f.endsWith("/") && f !== "../").toSorted(),
    ...files.filter((f) => !f.includes("/")).toSorted(),
    ...files.filter((f) => f.includes("/") && !f.endsWith("/")).toSorted(),
  ];
  const ranked = <T>(list: readonly T[], title: (x: T) => string) =>
    list
      .flatMap((x) => {
        const hit = score(rest, title(x));
        return hit ? [{ x, hit }] : [];
      })
      .toSorted((a, b) => b.hit.score - a.hit.score);
  const head = ranked(dir ? [] : tabs.toSorted((a, b) => b.used - a.used), (t) => t.name);
  const tail = ranked(order, (f) => f);
  const list: Command[] = [
    ...head.map(({ x, hit }) => ({
      id: `tab:${x.place}`,
      title: x.name,
      category: "Open",
      keys: [],
      group: "Tabs",
      marks: hit.at,
    })),
    ...tail.map(({ x, hit }) => ({
      id: `file:${dir}${x}`,
      title: x,
      category: "Open",
      keys: [],
      group: where ? `Files  ${where}` : "Files",
      marks: hit.at,
      lead: x.endsWith("/") ? undefined : x.lastIndexOf("/") + 1,
    })),
  ];
  const scores = [...head, ...tail].map((h) => h.hit.score);
  const file = list.findIndex((c) => c.id.startsWith("file:") && !c.title.endsWith("/"));
  const best = scores.indexOf(Math.max(...scores));
  return { list, sel: rest.trim() ? Math.max(0, best) : head.length ? 0 : Math.max(0, file) };
}
