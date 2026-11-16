// Which block holds which thread, and the order the keys walk them in. Pure: blocks are their 1-based start lines.

/** The block that holds the 0-based `line`: the last one starting at or above it, else the first. */
export function owner(starts: number[], line: number): number | undefined {
  return starts.findLast((s) => s <= line + 1) ?? starts[0];
}

/** Thread ids by the block they sit on, in the order given. */
export function group(
  ids: string[],
  block: (id: string) => number | undefined,
): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const id of ids) {
    const key = block(id);
    if (key !== undefined) {
      out.set(key, [...(out.get(key) ?? []), id]);
    }
  }
  return out;
}

/** The thread after `now` (or before it), from the ends when `now` is not in the list; none past an end. */
export function next(ids: string[], now: string | undefined, by: 1 | -1): string | undefined {
  const at = now === undefined ? -1 : ids.indexOf(now);
  if (at >= 0) {
    return ids[at + by];
  }
  return by > 0 ? ids[0] : ids.at(-1);
}

/** The thread to open on a block: its first, or the one after `now` when `now` is open there, round again. */
export function cycle(ids: string[], now: string | undefined): string | undefined {
  const at = now === undefined ? -1 : ids.indexOf(now);
  return ids[(at + 1) % ids.length];
}
