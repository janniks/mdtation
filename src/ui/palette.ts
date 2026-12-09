/** `:` command palette: input on top, filtered items (default `COMMANDS`) below, ↵ runs the selected id.
 * With `stay`, the palette stays open and re-reads `items` after each run (settings mode).
 * With `heads`, a dim heading row names the `group` where it changes (the opener). */
import {
  BoxRenderable,
  InputRenderable,
  StyledText,
  TextRenderable,
  bg,
  bold,
  dim,
  fg,
} from "@opentui/core";
import type { CliRenderer, KeyEvent, MouseEvent, TextChunk } from "@opentui/core";
import { COMMANDS } from "../core/commands.ts";
import type { Command } from "../core/commands.ts";
import { hint } from "../core/menu.ts";
import { filter } from "../core/palette.ts";
import { cut } from "../core/renderer.ts";
import { displayWidth } from "../core/unicode.ts";
import { center } from "./overlay.ts";
import type { Overlay } from "./overlay.ts";
import { chunk } from "./styled.ts";
import { THEME } from "../core/theme.ts";

export class Palette implements Overlay {
  readonly node: BoxRenderable;
  private readonly renderer: CliRenderer;
  private input: InputRenderable;
  private list: TextRenderable;
  private hits: Command[];
  private sel = 0;
  private inner: number;
  private max: number;
  private readonly items: () => readonly Command[];
  private readonly stay: boolean;
  private readonly find: (query: string) => Command[];
  private readonly move?: (id: string) => void;
  private readonly first: (query: string) => number;
  private readonly heads: boolean;
  private readonly foot?: () => string | undefined;

  constructor(
    renderer: CliRenderer,
    private run: (id: string, dir: number) => void,
    private close: () => void,
    opts: {
      title?: string;
      hint?: string;
      items?: () => readonly Command[];
      stay?: boolean;
      query?: string;
      /** Replaces the default filter: the rows for a query, best first. */
      rank?: (query: string) => Command[];
      /** Told the row id each time typing or the arrows move the selection. */
      move?: (id: string) => void;
      /** Row selected while the query is empty; or, as a function, the row to select for a query. */
      sel?: number | ((query: string) => number);
      /** Draw a dim heading where the rows' `group` changes. */
      heads?: boolean;
      /** Widest the popup may grow, in columns. */
      width?: number;
      /** Keep one height whatever the rows: two thirds of the screen, at least 12 list rows,
       * at most the screen less 4; typing never resizes it, spare rows sit under the list. */
      tall?: boolean;
      /** A dim line under the rows, if any. */
      foot?: () => string | undefined;
    } = {},
  ) {
    this.renderer = renderer;
    this.items = opts.items ?? (() => COMMANDS);
    this.stay = opts.stay ?? false;
    this.find = opts.rank ?? ((q) => filter(this.items(), q));
    this.move = opts.move;
    const sel = opts.sel ?? 0;
    this.first = typeof sel === "function" ? sel : (q) => (q.trim() ? 0 : sel);
    this.heads = opts.heads ?? false;
    this.foot = opts.foot;
    this.hits = this.find(opts.query ?? "");
    this.sel = this.first(opts.query ?? "");
    this.inner = Math.min(opts.width ?? 48, Math.max(24, renderer.width - 4));
    const rows = renderer.height;
    this.max = opts.tall
      ? Math.max(1, Math.min(rows - 4, Math.max(16, Math.floor((rows * 2) / 3))) - 4)
      : Math.max(1, Math.min(this.lines().length, rows - 5));
    const height = this.max + 4 + (this.stay ? 1 : 0);
    this.node = new BoxRenderable(renderer, {
      position: "absolute",
      zIndex: 100,
      width: this.inner + 2,
      height,
      border: true,
      borderColor: THEME.accent,
      backgroundColor: THEME.panel,
      title: ` ${opts.title ?? "Command"} `,
      titleAlignment: "center",
      flexDirection: "column",
    });
    this.place();
    this.input = new InputRenderable(renderer, {
      textColor: THEME.text,
      focusedTextColor: THEME.text,
      placeholderColor: THEME.muted,
      width: "100%",
      value: opts.query ?? "",
      placeholder: opts.hint ?? (this.stay ? "↵ cycles the value" : "type a command…"),
      backgroundColor: THEME.panel,
      focusedBackgroundColor: THEME.panel,
    });
    this.input.on("input", () => {
      this.hits = this.find(this.input.value);
      this.sel = this.first(this.input.value);
      this.draw();
      this.moved();
    });
    this.list = new TextRenderable(renderer, {
      fg: THEME.text,
      width: "100%",
      height: this.max,
      selectable: false,
      onMouseUp: (e: MouseEvent) => this.pick(this.at(e.y - this.list.y)),
      onMouseMove: (e: MouseEvent) => this.hover(e.y - this.list.y),
    });
    this.node.add(this.input);
    this.node.add(
      new TextRenderable(renderer, {
        fg: THEME.text,
        content: new StyledText([dim(chunk("─".repeat(this.inner)))]),
      }),
    );
    this.node.add(this.list);
    if (this.stay) {
      this.node.add(
        new TextRenderable(renderer, {
          fg: THEME.text,
          content: new StyledText([dim(chunk("esc close  ← → or ↵ change".padStart(this.inner)))]),
        }),
      );
    }
    // Focus now, so keys typed in the same burst (`:42` Enter) reach the input; the shell has
    // already stopped the opening key with `preventDefault`, so it does not land there.
    this.input.focus();
    this.draw();
  }

  private moved(): void {
    const c = this.hits[this.sel];
    if (c) this.move?.(c.id);
  }

  /** The rows changed under the same query: find them again, the selected row kept. */
  redo(): void {
    const id = this.hits[this.sel]?.id;
    this.hits = this.find(this.input.value);
    const i = this.hits.findIndex((c) => c.id === id);
    this.sel = i < 0 ? this.first(this.input.value) : i;
    this.draw();
  }

  /** Screen rows in order: a heading's text (or the foot), or the index of a hit. */
  private lines(): (string | number)[] {
    const foot = this.foot?.();
    return [
      ...this.hits.flatMap((c, i) =>
        this.heads && c.group !== this.hits[i - 1]?.group ? [` ${c.group ?? ""}`, i] : [i],
      ),
      ...(foot ? [`  ${foot}`] : []),
    ];
  }

  /** The window's first screen row: the selected hit stays in view, and the last one brings the foot. */
  private top(lines: (string | number)[]): number {
    const at = this.sel === this.hits.length - 1 ? lines.length - 1 : lines.indexOf(this.sel);
    return Math.max(0, Math.min(at - this.max + 1, lines.length - this.max));
  }

  /** The hit on screen row `row`, if that row holds one. */
  private at(row: number): number | undefined {
    const lines = this.lines();
    const x = row >= 0 && row < this.max ? lines[this.top(lines) + row] : undefined;
    return typeof x === "number" ? x : undefined;
  }

  private draw(): void {
    const lines = this.lines();
    const out: TextChunk[] = [];
    lines.slice(this.top(lines), this.top(lines) + this.max).forEach((x) => {
      if (typeof x === "string") {
        out.push(dim(chunk(cut(x, this.inner))), chunk("\n"));
        return;
      }
      const c = this.hits[x]!;
      // Settings rows carry their value, not a chord: show it verbatim, like the menu does.
      const h = this.stay ? `[${c.keys[0] ?? ""}]` : hint(c.keys[0]);
      const title = cut(c.title, this.inner - h.length - 5);
      const pad = " ".repeat(this.inner - displayWidth(title) - h.length - 4);
      // Letters a fuzzy query matched are bold, a file's folder muted; a plain row stays one chunk.
      const lead = c.lead ?? 0;
      const row =
        c.marks?.length || lead
          ? [
              chunk("  "),
              ...title.split("").map((ch, k) => {
                const cell = c.marks?.includes(k) ? bold(chunk(ch)) : chunk(ch);
                return k < lead ? fg(THEME.muted)(cell) : cell;
              }),
              chunk(`${pad}${h}  `),
            ]
          : [chunk(`  ${title}${pad}${h}  `)];
      out.push(...(x === this.sel ? row.map(bg(THEME.active)) : row), chunk("\n"));
    });
    this.list.content = new StyledText(
      out.length ? out.slice(0, -1) : [dim(chunk("  no matches"))],
    );
  }

  /** Mouse over a row moves the highlight there (same as arrowing to it). */
  private hover(row: number): void {
    const i = this.at(row);
    if (i !== undefined && i !== this.sel) {
      this.sel = i;
      this.draw();
    }
  }

  /** Run hit `i`. */
  private pick(i: number | undefined, dir = 1): void {
    const c = this.hits[i ?? -1];
    if (!c) return;
    if (this.stay) {
      this.run(c.id, dir);
      this.hits = this.find(this.input.value);
      this.draw();
      return;
    }
    this.close();
    this.run(c.id, dir);
  }

  place(): void {
    center(this.node, this.renderer);
  }

  key(e: KeyEvent): boolean {
    if (e.name === "escape") {
      e.preventDefault();
      this.close();
    } else if (e.name === "down" || e.name === "up") {
      e.preventDefault();
      const n = this.hits.length;
      if (n) this.sel = (this.sel + (e.name === "down" ? 1 : n - 1)) % n;
      this.draw();
      this.moved();
    } else if (
      e.name === "return" ||
      e.name === "enter" ||
      (this.stay && (e.name === "left" || e.name === "right"))
    ) {
      e.preventDefault();
      this.pick(this.sel, e.name === "left" ? -1 : 1);
    }
    return true;
  }

  dispose(): void {
    this.input.blur();
    this.node.destroyRecursively();
  }
}
