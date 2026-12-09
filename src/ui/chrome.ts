/**
 * hunk-style chrome: menu bar (label boxes + file name), dropdown overlay,
 * sticky breadcrumb row, status bar. Pure models live in core/menu.ts and
 * core/crumb.ts; this file only wires OpenTUI boxes and mouse handlers.
 */
import { BoxRenderable, StyledText, TextRenderable, bg, fg } from "@opentui/core";
import type { CliRenderer, KeyEvent, MouseEvent, TextChunk } from "@opentui/core";
import type { Overlay } from "./overlay.ts";
import { prefix, step, type Menu, type Spec, width } from "../core/menu.ts";
import { displayWidth, pad } from "../core/unicode.ts";
import { span } from "../core/tabs.ts";
import { cut as clip } from "../core/renderer.ts";
import { chunk } from "./styled.ts";

import { THEME } from "../core/theme.ts";
export { THEME } from "../core/theme.ts";

export class MenuBar {
  readonly node: BoxRenderable;
  private readonly boxes: BoxRenderable[] = [];
  private readonly labels: TextRenderable[] = [];
  /** Right end: edit state, file name and/or the mode badge (what goes where is the shell's call). */
  readonly tail: Tail;

  constructor(
    renderer: CliRenderer,
    specs: readonly Spec[],
    on: { hover(i: number): void; toggle(i: number): void },
  ) {
    this.node = new BoxRenderable(renderer, {
      id: "menubar",
      height: 1,
      width: "100%",
      flexDirection: "row",
      backgroundColor: THEME.bar,
    });
    specs.forEach((s, i) => {
      const box = new BoxRenderable(renderer, {
        id: `menu-${s.id}`,
        width: s.width,
        height: 1,
        backgroundColor: THEME.bar,
        onMouseOver: () => on.hover(i),
        onMouseUp: () => on.toggle(i),
      });
      const label = new TextRenderable(renderer, {
        content: ` ${s.label} `,
        fg: THEME.muted,
        selectable: false,
        wrapMode: "none",
      });
      box.add(label);
      this.node.add(box);
      this.boxes.push(box);
      this.labels.push(label);
    });
    this.tail = new Tail(renderer);
    this.node.add(this.tail.node);
  }

  /** Highlight menu `i` (null clears). */
  set active(i: number | null) {
    this.boxes.forEach((b, k) => {
      b.backgroundColor = k === i ? THEME.active : THEME.bar;
      this.labels[k]!.fg = k === i ? THEME.text : THEME.muted;
    });
  }
}

/** Bordered dropdown under a menu label. Keys: ↑/↓ move, ↵ runs, ←/→ switch menus, esc closes. */
export class Dropdown implements Overlay {
  readonly node: BoxRenderable;
  private readonly rows: BoxRenderable[] = [];
  index = 0;

  constructor(
    renderer: CliRenderer,
    private readonly menu: Menu,
    spec: Spec,
    private readonly on: { run(id: string): void; close(): void; switch(delta: number): void },
    at = 0,
  ) {
    const inner = Math.min(width(menu), Math.max(20, renderer.width - 4));
    this.node = new BoxRenderable(renderer, {
      id: "dropdown",
      position: "absolute",
      top: 1,
      left: Math.max(0, Math.min(spec.left, renderer.width - inner - 2)),
      width: inner + 2,
      height: menu.entries.length + menu.entries.filter((e) => e.group).length + 2,
      zIndex: 40,
      border: true,
      borderColor: THEME.border,
      backgroundColor: THEME.panel,
      flexDirection: "column",
    });
    let rows = 0;
    menu.entries.forEach((e, i) => {
      if (e.group) {
        // Spacer keeps the flex column honest; the title row overdraws the border so it joins it.
        this.node.add(new BoxRenderable(renderer, { height: 1, width: inner }));
        this.node.add(
          new TextRenderable(renderer, {
            position: "absolute",
            top: rows,
            left: -1,
            // A nameless section is just a rule; no gap where the title would sit.
            content: e.group.trim()
              ? `├─ ${e.group} ${"─".repeat(Math.max(0, inner - displayWidth(e.group) - 3))}┤`
              : `├${"─".repeat(inner)}┤`,
            fg: THEME.border,
            selectable: false,
            wrapMode: "none",
          }),
        );
        rows++;
      }
      rows++;
      const row = new BoxRenderable(renderer, {
        height: 1,
        width: inner,
        backgroundColor: THEME.panel,
        onMouseOver: () => this.focus(i),
        onMouseUp: () => on.run(e.id),
      });
      // Title, then the hint flush right, as one line of styled text.
      row.add(
        new TextRenderable(renderer, {
          content: new StyledText([
            fg(THEME.text)(chunk(pad(prefix(e) + e.title, inner - displayWidth(e.hint) - 1))),
            fg(THEME.hint)(chunk(e.hint)),
          ]),
          selectable: false,
          wrapMode: "none",
        }),
      );
      this.node.add(row);
      this.rows.push(row);
    });
    this.focus(Math.min(at, this.rows.length - 1));
  }

  private focus(i: number): void {
    this.index = i;
    this.rows.forEach((r, k) => {
      r.backgroundColor = k === i ? THEME.active : THEME.panel;
    });
  }

  key(e: KeyEvent): boolean {
    switch (e.name) {
      case "down":
        this.focus(step(this.index, 1, this.rows.length));
        return true;
      case "up":
        this.focus(step(this.index, -1, this.rows.length));
        return true;
      case "right":
        this.on.switch(1);
        return true;
      case "left":
        this.on.switch(-1);
        return true;
      case "return":
        this.on.run(this.menu.entries[this.index]!.id);
        return true;
      case "escape":
        this.on.close();
        return true;
      default:
        return false;
    }
  }
}

/** Dim heading path, sticky under the menu bar. */
export class Crumb {
  readonly node: TextRenderable;

  constructor(renderer: CliRenderer) {
    this.node = new TextRenderable(renderer, {
      id: "crumb",
      height: 1,
      width: "100%",
      content: "",
      fg: THEME.muted,
      selectable: false,
      wrapMode: "none",
      truncate: true,
    });
  }

  set text(s: string) {
    this.node.content = ` ${s}`;
  }
}

/** Cells kept at each end of an overflowing strip for the count of tabs hidden on that side. */
const ENDS = 4;

/** A tab in the strip: its name, and its mark (changed in the back, or unsaved edits). */
export interface Label {
  readonly name: string;
  readonly mark?: "news" | "dirty";
}

/** The `+` that opens the opener, on a slab one step off the bar. */
const PLUS = " + ";

/** The row of tab names under the menu bar. The front tab sits on the active slab, and a `+`
 * follows the last tab; when the tabs overflow, the row is a window on them, with a count of the
 * hidden ones at each end and the `+` at the right end. */
export class Strip {
  readonly node: BoxRenderable;
  private readonly text: TextRenderable;
  /** First tab in the window. */
  private from = 0;
  /** Tab per cell, -1 for a count or the `+`, undefined for nothing. */
  private cells: (number | undefined)[] = [];

  constructor(
    private readonly renderer: CliRenderer,
    on: { pick(i: number): void },
  ) {
    this.node = new BoxRenderable(renderer, {
      id: "strip",
      height: 1,
      width: "100%",
      backgroundColor: THEME.bar,
      onMouseUp: (e: MouseEvent) => {
        const i = this.cells[e.x - this.node.x];
        if (i !== undefined) on.pick(i);
      },
    });
    this.text = new TextRenderable(renderer, {
      content: "",
      fg: THEME.muted,
      selectable: false,
      wrapMode: "none",
    });
    this.node.add(this.text);
  }

  set(labels: readonly Label[], front: number): void {
    const cols = this.renderer.width;
    // The `+` takes one blank cell and its slab after the last tab.
    const over = labels.reduce((n, t) => n + displayWidth(t.name) + 2, 0) + 1 + PLUS.length > cols;
    const room = over ? cols - ENDS * 2 - PLUS.length : cols;
    // A name wider than the whole window is cut to it, so the front tab always shows.
    const tabs = labels.map((t) => ({ ...t, name: clip(t.name, Math.max(1, room - 2)) }));
    const widths = tabs.map((t) => displayWidth(t.name) + 2);
    const total = (a: number, b: number) => widths.slice(a, b).reduce((x, y) => x + y, 0);
    const from = (this.from = span(widths, front, this.from, room));
    const fit = widths.findIndex((_, i) => i >= from && total(from, i + 1) > room);
    const to = fit < 0 ? tabs.length : fit;
    // Each end: four cells, the count when tabs hide on that side, else blank.
    const left = over ? (from ? `‹${from}`.padStart(3).padEnd(ENDS) : " ".repeat(ENDS)) : "";
    const hidden = tabs.length - to;
    const right = over ? (hidden ? `${hidden}›`.padEnd(3).padStart(ENDS) : " ".repeat(ENDS)) : "";
    const gap = " ".repeat(
      Math.max(0, cols - left.length - right.length - PLUS.length - total(from, to)),
    );
    // Overflowing, the `+` takes the right end; else it follows the last tab after one blank cell.
    const [before, after] = over ? [gap, ""] : [" ", gap.slice(1)];
    const out: TextChunk[] = [chunk(left)];
    for (let i = from; i < to; i++) {
      const name = chunk(` ${tabs[i]!.name}`);
      const dot = mark(tabs[i]!.mark);
      out.push(...(i === front ? [fg(THEME.text)(name), dot].map(bg(THEME.active)) : [name, dot]));
    }
    out.push(chunk(before + right), bg(THEME.input)(fg(THEME.muted)(chunk(PLUS))), chunk(after));
    this.cells = [
      ...[...left].map(() => (from ? -1 : undefined)),
      ...widths.slice(from, to).flatMap((w, k) => Array<number>(w).fill(from + k)),
      ...[...before].map(() => undefined),
      ...[...right].map(() => (hidden ? -1 : undefined)),
      ...[...PLUS].map(() => -1),
    ];
    this.text.content = new StyledText(out);
  }
}

/** The tab's right padding cell: a dot for news or unsaved edits, else blank. */
function mark(m: Label["mark"]): TextChunk {
  return m ? fg(m === "news" ? THEME.badge : THEME.warn)(chunk("•")) : chunk(" ");
}

/** Right end of a bar: `(unsaved changes)`, the file name, and the mode badge, each optional. */
export class Tail {
  readonly node: BoxRenderable;
  private readonly state: TextRenderable;
  private readonly file: TextRenderable;
  private readonly badge: TextRenderable;

  constructor(renderer: CliRenderer) {
    this.node = new BoxRenderable(renderer, {
      flexGrow: 1,
      height: 1,
      flexDirection: "row",
      justifyContent: "flex-end",
      backgroundColor: THEME.bar,
    });
    this.state = new TextRenderable(renderer, { content: "", fg: THEME.warn, selectable: false });
    this.file = new TextRenderable(renderer, {
      content: "",
      fg: THEME.muted,
      selectable: false,
      wrapMode: "none",
      truncate: true,
    });
    this.badge = new TextRenderable(renderer, {
      content: "",
      fg: THEME.panel,
      bg: THEME.badge,
      selectable: false,
      wrapMode: "none",
    });
    for (const t of [this.state, this.file, this.badge]) {
      this.node.add(t);
    }
  }

  set(parts: { state?: string; file?: string; badge?: string }): void {
    this.state.content = parts.state ? `${parts.state} ` : "";
    this.file.content = parts.file ? ` ${parts.file} ` : "";
    this.badge.content = parts.badge ? ` ${parts.badge} ` : "";
  }
}

/** Left info text, right `Tail`. */
export class StatusBar {
  readonly node: BoxRenderable;
  private readonly left: TextRenderable;
  readonly tail: Tail;

  constructor(renderer: CliRenderer, on: { click(): void }) {
    this.node = new BoxRenderable(renderer, {
      id: "statusbar",
      height: 1,
      width: "100%",
      flexDirection: "row",
      paddingLeft: 1,
      backgroundColor: THEME.bar,
      onMouseUp: () => on.click(),
    });
    this.left = new TextRenderable(renderer, {
      content: "",
      fg: THEME.muted,
      selectable: false,
      wrapMode: "none",
      truncate: true,
    });
    this.tail = new Tail(renderer);
    this.node.add(this.left);
    this.node.add(this.tail.node);
  }

  update(info: string): void {
    this.left.content = info;
  }
}
