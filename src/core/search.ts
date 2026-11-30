/** Find in the file: literal, smart-case hits in rendered text, and the slabs that mark them. Pure. */
import { SGR, strip } from "./sgr.ts";

/** One hit: the source line that draws it and its offset in that line's plain rendered text. */
export interface Hit {
  readonly line: number;
  readonly at: number;
}

/** Start offsets of `query` in `text`, without overlap. A lowercase query ignores case; one capital makes it exact. */
export function find(text: string, query: string): number[] {
  if (!query) {
    return [];
  }
  const hay = query === query.toLowerCase() ? text.toLowerCase() : text;
  const out: number[] = [];
  for (let i = hay.indexOf(query); i >= 0; i = hay.indexOf(query, i + query.length)) {
    out.push(i);
  }
  return out;
}

/** Code that opens a hit: a slab in color, an underline without (the current hit also bold). */
export function slab(on: boolean, cur: boolean): string {
  return on ? (cur ? SGR.bgCur : SGR.bgHit) : cur ? "\x1b[4;1m" : SGR.underline;
}

// oxlint-disable-next-line no-control-regex -- SGR escapes are the point here
const TOKENS = /\u001b\[[0-9;]*m|./gsu;

/** `text` (SGR styled) with each hit of `query` on its slab; `cur` is the offset of the current hit.
 * A reset inside a hit re-opens the slab; after the hit the styles open before it come back. */
export function mark(text: string, query: string, on: boolean, cur?: number): string {
  const hits = find(strip(text), query);
  if (!hits.length) {
    return text;
  }
  let out = "";
  let open = "";
  let code = "";
  let i = 0;
  let k = 0;
  for (const tok of text.match(TOKENS) ?? []) {
    if (tok.startsWith("\x1b")) {
      open = tok === SGR.reset ? "" : open + tok;
      out += tok === SGR.reset ? tok + code : tok;
      continue;
    }
    if (code && i >= hits[k]! + query.length) {
      out += SGR.reset + open;
      code = "";
      k++;
    }
    if (!code && i === hits[k]) {
      code = slab(on, i === cur);
      out += code;
    }
    out += tok;
    i += tok.length;
  }
  return code ? out + SGR.reset : out;
}

/** Every hit in reading order; `text(line)` is the plain rendered line, `""` when it has no row. */
export function scan(total: number, text: (line: number) => string, query: string): Hit[] {
  const out: Hit[] = [];
  if (!query) {
    return out;
  }
  for (let line = 0; line < total; line++) {
    for (const at of find(text(line), query)) {
      out.push({ line, at });
    }
  }
  return out;
}

/** Index of the hit after (`dir` 1) or before (-1) `from` in reading order, and whether it wrapped
 * past an end; `-1` when there are none. `from.at` -1 stands for the start of a line. */
export function step(
  hits: readonly Hit[],
  from: Hit,
  dir: 1 | -1,
): { i: number; wrapped: boolean } {
  if (!hits.length) {
    return { i: -1, wrapped: false };
  }
  const cmp = (h: Hit) => h.line - from.line || h.at - from.at;
  const i = dir > 0 ? hits.findIndex((h) => cmp(h) > 0) : hits.findLastIndex((h) => cmp(h) < 0);
  return i < 0 ? { i: dir > 0 ? 0 : hits.length - 1, wrapped: true } : { i, wrapped: false };
}
