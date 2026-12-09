/** Pure models behind the help dialog and the command palette. Both derive from `COMMANDS`. */
import type { Command } from "./commands.ts";
import { hint } from "./menu.ts";

/** Rank commands for `query`: exact alias > title prefix > title substring > id/category substring. Empty query keeps catalog order. */
export function filter(commands: readonly Command[], query: string): Command[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...commands];
  const rank = (c: Command) => {
    const title = c.title.toLowerCase();
    if (c.alias?.includes(q)) return -1;
    if (title.startsWith(q)) return 0;
    if (title.includes(q)) return 1;
    if (`${c.id} ${c.category}`.toLowerCase().includes(q)) return 2;
    return 3;
  };
  return commands
    .map((c, i) => ({ c, r: rank(c), i }))
    .filter((x) => x.r < 3)
    .toSorted((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.c);
}

/** `e name` or `b name` (vim's `:e`, `:b`): the one row that opens the opener with `name` typed. */
export function named(query: string): Command | undefined {
  const name = /^[eb]\s+(\S.*)$/.exec(query.trim())?.[1];
  return name
    ? { id: `open:${name}`, title: `Open ${name}`, category: "File", keys: [] }
    : undefined;
}

/** A digits-only query is a line number: the one `Go to line N` row, else undefined. */
export function jump(query: string): Command | undefined {
  const q = query.trim();
  return /^[0-9]+$/.test(q)
    ? { id: `:${q}`, title: `Go to line ${q}`, category: "Cursor", keys: [] }
    : undefined;
}

export interface Row {
  readonly category: string;
  readonly items: { readonly title: string; readonly hint: string }[];
}

/** Help rows grouped by category, in catalog order. Keyless commands (menu-only toggles) are left out. */
export function rows(commands: readonly Command[]): Row[] {
  const out: Row[] = [];
  for (const c of commands) {
    if (c.keys.length === 0) {
      continue;
    }
    let row = out.find((r) => r.category === c.category);
    if (!row) {
      row = { category: c.category, items: [] };
      out.push(row);
    }
    row.items.push({ title: c.title, hint: hint(c.keys[0]) });
  }
  return out;
}

/** A list's screen rows in order: a heading's text where the group changes (with `heads`), a
 * hit's index, and the `foot` under them; no hits, no foot, so the list can say it has none. */
export function layout(
  hits: readonly Command[],
  heads: boolean,
  foot?: string,
): (string | number)[] {
  return [
    ...hits.flatMap((c, i) =>
      heads && c.group !== hits[i - 1]?.group ? [` ${c.group ?? ""}`, i] : [i],
    ),
    ...(foot && hits.length ? [`  ${foot}`] : []),
  ];
}

/** The first row of a window of `max` rows on `lines`: the selected hit stays in view, and the
 * last hit brings the foot when both fit. */
export function start(lines: readonly (string | number)[], sel: number, max: number): number {
  const hits = lines.filter((x) => typeof x === "number").length;
  const at = sel === hits - 1 && max > 1 ? lines.length - 1 : lines.indexOf(sel);
  return Math.max(0, Math.min(at - max + 1, lines.length - max));
}
