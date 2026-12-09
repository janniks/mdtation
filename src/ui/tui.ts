/**
 * OpenTUI fullscreen shell for mdtation.
 *
 * OpenTUI's native core only loads under Bun, so the interactive shell runs via
 * `bun src/bin.ts <file>`. Layout is a column flex: menu bar / breadcrumb /
 * body / status bar. Key dispatch is pure (toChord -> matchKey -> run) and the
 * shell keeps at most one overlay (src/ui/overlay.ts), which sees keys first.
 * The body is a single `TextRenderable` with `wrapMode: "none"`: the frame is
 * pre-wrapped by `render()` and must never be re-wrapped by OpenTUI.
 */
import { FRAME, THEME, ease, mix } from "../core/theme.ts";
import { createCliRenderer, TextRenderable } from "@opentui/core";
import type { CliRenderer, KeyEvent, MouseEvent, Selection } from "@opentui/core";
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { SGR, strip } from "../core/sgr.ts";
import { styled } from "./styled.ts";
import type { Overlay } from "./overlay.ts";
import { Crumb, Dropdown, MenuBar, StatusBar, Strip } from "./chrome.ts";
import { cut, names, rows as opened, tilde } from "../core/tabs.ts";
import { deep, type Found } from "../core/walk.ts";
import { Help } from "./help.ts";
import { Palette } from "./palette.ts";
import { Modal } from "./modal.ts";
import { Prompt } from "./prompt.ts";
import { All } from "./all.ts";
import { copy } from "./clipboard.ts";
import { CommentStore, changes } from "../core/comment.ts";
import { follow } from "../core/watch.ts";
import {
  end as last,
  fit,
  free,
  gap,
  hold,
  pin,
  place,
  step as walk,
  type Caret,
} from "../core/caret.ts";
import type { Comment } from "../core/comment.ts";
import { create, markers } from "../core/comments.ts";
import { track } from "../core/track.ts";
import { away, label } from "../core/notice.ts";
import { Toast } from "./toast.ts";
import { make, type Tab } from "./tab.ts";
import { lay, notes, type Align, type Layout, type Time } from "../core/inline.ts";
import { append, atomic, home, load, path as storePath, save } from "../core/store.ts";
import type { Change } from "../core/comment.ts";
import { load as loadPrefs, save as savePrefs } from "../core/prefs.ts";
import { report } from "../core/report.ts";
import { end, field, set } from "../core/front.ts";
import { cycle, DEFAULTS, rows as settings, TTL, type Values } from "../core/settings.ts";
import { nextComment, prevComment } from "../core/nav.ts";
import { parse } from "../core/line.ts";
import { parseDocument, type Document } from "../core/document.ts";
import { box, toggle } from "../core/edit.ts";
import { align, cell } from "../core/table.ts";
import { displayWidth } from "../core/unicode.ts";
import { crumb } from "../core/crumb.ts";
import { near, rows as outline } from "../core/outline.ts";
import { loadConfig } from "../core/config.ts";
import { hint, menus, specs, step } from "../core/menu.ts";
import {
  body,
  flow,
  gutter,
  hidden,
  render as renderFrame,
  span,
  statusBar,
} from "../core/renderer.ts";
import { filter, jump as numbered, named } from "../core/palette.ts";
import { scan, slab, step as hop, type Hit } from "../core/search.ts";
import {
  clampViewport,
  createViewport,
  jumpToLine,
  moveCursor,
  type Viewport,
} from "../core/viewport.ts";
import {
  COMMANDS,
  CYCLES,
  matchKey,
  reduceCommand,
  toChord,
  type Command,
  type CommandId,
  type Cycle,
  verbs,
} from "../core/commands.ts";

/** Rows of chrome below the body (status bar). */
const FOOTER = 1;
/** Window for the second quit on unsaved changes (Claude Code uses the same 2 s). */
const AGAIN = 2000;
/** `file` with links resolved, or as given when it cannot be. */
function real(file: string): string {
  try {
    return realpathSync(file);
  } catch {
    return file;
  }
}

/** How long the opener's query must rest before a folder typed into it is walked, in ms. */
const REST = 150;
/** A change on disk glows: these ms to come up, to stay, and to fade, redrawn every `FRAME` ms. */
const GLOW = [200, 500, 1300] as const;
/** How long the new-comment notice shows when it is set to go by itself. */
const NOTICE = 4000;
/** Window for a double click, macOS's default. */
const DOUBLE = 500;

/** A file to open: its path, its parsed text and its comments. */
export interface Page {
  readonly file: string;
  readonly doc: Document;
  readonly store: CommentStore;
}

export class TuiShell {
  readonly renderer: CliRenderer;
  /** The open files, in strip order. */
  private tabs: Tab[];
  /** The front one, always set. */
  private tab: Tab;
  /** The command last refused on unsaved edits (`quit`, `close`) and when; the same one within `AGAIN` ms goes through. */
  private guard = { id: "", at: 0 };
  /** Chord of the key being dispatched (for the status hint). */
  private chord = "";
  private count: number | null = null;
  /** `g` (Top) just ran: where the caret was and the count it took, kept for one key. A `g` after
   * a counted one is the second half of `42gg`; a `t` or `T` puts the caret back and switches tabs. */
  private back?: { view: Viewport; seg: number; row?: number; n: number | null };
  overlay: Overlay | null = null;
  private readonly spec = specs(menus(COMMANDS));
  /** View-menu toggles keyed by command id, seeded from `mdtation.json`; flips are session-only. */
  private on: Record<string, boolean>;
  /** Settings palette values (scroll margin, beta flags). */
  private prefs: Values = DEFAULTS;
  /** Current index per cycler. */
  private pick: Record<Cycle, number> = {
    viewFences: 0,
    viewCaret: 0,
    viewCheck: 0,
    viewCopy: 1,
    viewQuote: 0,
    viewNumbers: 0,
  };
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Clears a transient status badge after `AGAIN` ms. */
  private fade: ReturnType<typeof setTimeout> | null = null;
  private readonly bar: MenuBar;
  /** Tab names under the menu bar, from two tabs on. */
  private readonly strip: Strip;
  private readonly crumb: Crumb;
  private readonly text: TextRenderable;
  private readonly status: StatusBar;
  /** Index of the open menu, or null. */
  private cur = -1;

  /** Where the opener looks while the front page has no file. */
  private readonly dir: string;

  /** A tab per page, the first in front; with `dir`, the opener starts open on it. */
  constructor(renderer: CliRenderer, pages: readonly Page[], dir?: string) {
    this.renderer = renderer;
    this.dir = dir ?? process.cwd();
    renderer.setBackgroundColor(THEME.page);
    this.tabs = pages.map((p) => make(p.file, p.doc, p.store));
    this.tab = this.tabs[0]!;
    const cfg = loadConfig(process.cwd()).view;
    this.on = {
      viewColor: cfg.color,
      viewEmphasis: cfg.emphasis,
      viewSyntax: cfg.syntax,
      viewHashes: true,
      viewMarks: false,
      viewDeco: true,
      viewLinks: true,
      viewPipes: false,
      viewFront: false,
      viewCrumb: true,
      viewBar: true,
      viewFlow: false,
      viewGlow: true,
      viewIndent: false,
      viewArchive: false,
      viewSelect: true,
      viewInlineAgent: true,
      viewInlineOwn: true,
      viewMouse: true,
    };
    const saved = loadPrefs();
    for (const k of Object.keys(this.on)) {
      if (k !== "viewMouse" && typeof saved.toggles[k] === "boolean") {
        this.on[k] = saved.toggles[k]!;
      }
    }
    this.prefs = { ...this.prefs, ...saved.values } as Values;
    for (const k of Object.keys(this.pick) as Cycle[]) {
      this.pick[k] = (saved.picks[k] ?? this.pick[k]) % CYCLES[k].length;
    }
    for (const t of this.tabs) {
      this.start(t);
    }
    this.tab.view = clampViewport(this.fit(), this.tab.doc.lines.length);
    this.bar = new MenuBar(renderer, this.spec, {
      hover: (i) => this.cur >= 0 && this.cur !== i && this.menuOpen(i),
      toggle: (i) => {
        if (this.outside()) {
          return;
        }
        if (this.cur === i) {
          this.close();
          return;
        }
        // A menu replaces a popup the way escape would close it.
        if (this.overlay && !(this.overlay instanceof Dropdown)) this.dismiss();
        this.menuOpen(i);
      },
    });
    this.strip = new Strip(renderer, {
      pick: (i) => {
        if (this.overlay) {
          if (!this.outside()) this.dismiss();
          return;
        }
        if (i === undefined) {
          return;
        }
        if (i < 0) {
          this.opener();
          return;
        }
        if (this.tabs[i] !== this.tab) {
          this.show(this.tabs[i]!);
        }
      },
    });
    this.crumb = new Crumb(renderer);
    this.crumb.node.onMouseUp = () => this.run("outline");
    this.text = new TextRenderable(renderer, {
      id: "body",
      fg: THEME.text,
      content: "",
      width: "100%",
      flexGrow: 1,
      flexShrink: 1,
      selectable: true,
      selectionBg: THEME.active,
      selectionFg: THEME.text,
      wrapMode: "none",
      onMouseScroll: (e) => this.wheel(e),
      onMouseDown: (e) => this.click(e),
    });
    this.status = new StatusBar(renderer, { click: () => this.outside() || this.dismiss() });
    renderer.root.flexDirection = "column";
    for (const n of [
      this.bar.node,
      this.strip.node,
      this.crumb.node,
      this.text,
      this.status.node,
    ]) {
      renderer.root.add(n);
    }
    renderer.useMouse = true;
    // Drag-select in the body opens a comment on the selection (stored verbatim, see `Comment.quote`);
    // with `Comments › Select to comment` off it copies the text instead (OSC-52, like hunk).
    renderer.on("selection", (s: Selection) => {
      // Order endpoints by screen position, including reverse drags on one row.
      const start = [s.anchor, s.focus].sort((a, b) => a.y - b.y || a.x - b.x)[0]!;
      const width = gutter(this.tab.doc, this.style());
      const raw = s.isDragging ? "" : s.getSelectedText();
      const text = this.overlay
        ? raw.trim()
        : raw
            .split("\n")
            // The cursor slab pads its row to the pane; the padding is not text.
            .map((l, i) =>
              l.slice(i ? width : Math.max(0, width - (start.x - this.text.x))).trimEnd(),
            )
            .join("\n");
      if (!text.trim()) {
        return;
      }
      renderer.clearSelection();
      // Inside an overlay (e.g. All comments) a selection only copies; commenting is for the body.
      if (this.overlay || !this.on.viewSelect) {
        copy(text, renderer);
        this.draw("COPIED SELECTION");
      } else {
        const row = start.y - this.text.y;
        const hit = place(this.top(), row, this.tab.doc.lines.length, this.spans(this.lay()));
        this.tab.view = {
          ...this.tab.view,
          cursor: hit ? hit.line : Math.max(0, this.tab.doc.lines.length - 1),
        };
        this.tab.seg = 0;
        this.tab.row = row;
        this.comment(undefined, text);
      }
    });
    this.toasts = {
      above: new Toast(renderer, () => this.seek(-1)),
      below: new Toast(renderer, () => this.seek(1)),
    };
    renderer.root.add(this.toasts.above.node);
    renderer.root.add(this.toasts.below.node);
    renderer.keyInput.on("keypress", this.onKey);
    renderer.on("resize", () => this.resize());
    this.draw();
    if (dir) {
      this.opener("", dir);
    }
  }

  private pulse?: ReturnType<typeof setTimeout>;
  private toasts!: { above: Toast; below: Toast };
  private expire?: ReturnType<typeof setTimeout>;
  /** The last query, kept after the highlight is cleared so `n` lights it again. */
  private query?: string;

  get vp(): Viewport {
    return this.tab.view;
  }

  get doc(): Document {
    return this.tab.doc;
  }

  get store(): CommentStore {
    return this.tab.store;
  }

  get dirty(): boolean {
    return this.tab.dirty;
  }

  /** Sweep, watch and log `open` for a tab that just opened. */
  private start(tab: Tab): void {
    if (tab.file && tab.store.sweep(TTL[this.prefs.purge] ?? Infinity)) {
      this.safe(save(tab.file, tab.store));
    }
    this.follow(tab);
    if (tab.file) {
      append(tab.file, { event: "open", by: process.env.USER ?? "you" });
    }
  }

  /** Bring `tab` to the front: it keeps its place, and what changed while it was away glows now.
   * Key state of the tab before (a count, a `g` to take back, a refusal to confirm) stays behind. */
  private show(tab: Tab): void {
    this.tab = tab;
    this.count = null;
    this.back = undefined;
    this.guard = { id: "", at: 0 };
    tab.news = false;
    tab.used = Math.max(...this.tabs.map((t) => t.used)) + 1;
    tab.view = clampViewport(this.fit(), tab.doc.lines.length);
    tab.tap.at = 0;
    if (tab.glow) {
      tab.glow = { ...tab.glow, at: Date.now() };
    }
    this.wane();
    this.draw(tab.gone ? "FILE DELETED" : tab.stale ? "FILE CHANGED ON DISK" : undefined, true);
  }

  /** With the notice set to fade, the front tab's new comments stop counting after a while; a tab in
   * the back keeps them until it comes forward. */
  private wane(): void {
    clearTimeout(this.expire);
    if (this.prefs.toast !== "fade" || !this.tab.unseen.size) {
      return;
    }
    const tab = this.tab;
    this.expire = setTimeout(() => {
      tab.unseen.clear();
      this.draw();
    }, NOTICE);
  }

  /** Close `tab`: stop its watchers and log `quit`; the most recently used one comes to the front. */
  private shut(tab: Tab): void {
    for (const stop of tab.stops) stop();
    if (tab.file) {
      append(tab.file, { event: "quit", by: process.env.USER ?? "you" });
    }
    this.tabs = this.tabs.filter((t) => t !== tab);
    if (tab === this.tab) {
      this.show(this.tabs.reduce((a, b) => (b.used > a.used ? b : a)));
    }
  }

  /** Open `file` as a new tab at the end and bring it to the front; an open one only comes forward.
   * A page without a file (started on a folder) gives its place to the first file opened. The
   * reads take a moment: the same file may have opened meanwhile, or a popup may be up, which
   * the new tab then waits behind, marked. */
  private async add(file: string): Promise<void> {
    // A link and its file are one tab; the tab keeps the path it was opened by.
    const find = () => this.tabs.find((t) => t.file === file || real(t.file) === real(file));
    if (find()) {
      this.show(find()!);
      return;
    }
    let text: string;
    try {
      text = await readFile(file, "utf-8");
    } catch {
      this.draw(`CANNOT READ ${basename(file)}`);
      return;
    }
    const store = await load(file);
    const open = find();
    const t = open ?? make(file, parseDocument(text), store);
    if (!open) {
      this.tabs = [...this.tabs.filter((x) => x.file), t];
      this.start(t);
    }
    if (this.overlay) {
      t.news = t !== this.tab;
      this.tabbed();
      return;
    }
    this.show(t);
  }

  /** `O`: the other tabs and the files of `base` (the front page's folder) in one fuzzy list.
   * A query that leads with a folder (`../`, `sub/`, `/abs/`, `~/`) lists that folder instead;
   * Enter on a folder reopens with its path typed, so the list walks into it. */
  private opener(query = "", base = this.tab.file ? dirname(this.tab.file) : this.dir): void {
    // Per folder, read once while the opener is open: its own entries at once, the files deeper
    // down when the walk returns (the list then fills in, the selected row kept). The own entries
    // are what is on disk, ignored or not, so browsing reaches any file; only the walk follows
    // `.gitignore`. The first folder walks at once; one typed later waits for the typing to rest,
    // so `/Users/x/` does not walk `/` and `/Users/` on the way.
    const seen = new Map<string, { own: string[]; found: Found }>();
    let wait: { at: string; timer: ReturnType<typeof setTimeout> } | undefined;
    let now = "";
    let full = false;
    const list = (q: string) => {
      const { dir } = cut(q);
      const at = resolve(base, dir.replace(/^~\//, `${homedir()}/`));
      now = at;
      if (!seen.has(at)) {
        const entry = { own: this.listing(at), found: { files: [] as string[], full: false } };
        seen.set(at, entry);
        const go = () =>
          deep(at).then((found) => {
            entry.found = found;
            memo = undefined;
            // A walk that comes back after the opener closed, or moved to another folder, shows nothing.
            if (this.overlay === popup && now === at) popup.redo();
          });
        if (wait) {
          clearTimeout(wait.timer);
          seen.delete(wait.at);
        }
        wait = undefined;
        if (seen.size === 1) {
          go();
        } else {
          wait = {
            at,
            timer: setTimeout(() => {
              wait = undefined;
              go();
            }, REST),
          };
        }
      }
      const { own, found } = seen.get(at)!;
      full = found.full;
      const all = names(this.tabs.map((t) => t.file));
      const others = this.tabs.flatMap((t, i) =>
        t === this.tab || !t.file ? [] : [{ name: all[i]!, place: i + 1, used: t.used }],
      );
      const deeper = found.files.filter(
        (f) => f.includes("/") && !this.tabs.some((t) => t.file === join(at, f)),
      );
      return opened(q, others, [...own, ...deeper], tilde(at, homedir()));
    };
    // `rank` and `sel` ask for the same query in a row: rank it once.
    let memo: { q: string; out: ReturnType<typeof list> } | undefined;
    const ranked = (q: string) => {
      if (memo?.q !== q) memo = { q, out: list(q) };
      return memo.out;
    };
    const popup = new Palette(
      this.renderer,
      (id) => {
        const path = id.slice(5);
        if (id.startsWith("tab:")) {
          this.show(this.tabs[Number(id.slice(4)) - 1]!);
          return;
        }
        if (path.endsWith("/")) {
          this.opener(path, base);
          return;
        }
        this.safe(this.add(resolve(base, path.replace(/^~\//, `${homedir()}/`))));
      },
      () => this.close(),
      {
        title: "Open",
        hint: "type a file name…",
        width: 58,
        query,
        heads: true,
        tall: true,
        rank: (q) => ranked(q).list,
        sel: (q) => ranked(q).sel,
        foot: () => (full ? "first 5000 files" : undefined),
      },
    );
    this.open(popup);
  }

  /** `../`, the folders (ending in `/`) and the markdown files in `dir`; dot files and open files left out. */
  private listing(dir: string): string[] {
    try {
      return [
        "../",
        ...readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
          const md = (e.isFile() || e.isSymbolicLink()) && /\.(md|mdx|markdown)$/i.test(e.name);
          const open = this.tabs.some((t) => t.file === join(dir, e.name));
          return e.name.startsWith(".") || open || !(md || e.isDirectory())
            ? []
            : [e.isDirectory() ? `${e.name}/` : e.name];
        }),
      ];
    } catch {
      return [];
    }
  }

  /** `t` and `T`: the next or previous tab, round. A count on `t` is a place, on `T` a number of steps. */
  private flip(dir: 1 | -1, n: number | null): void {
    const all = this.tabs.length;
    if (all === 1) {
      this.draw("ONE TAB");
      return;
    }
    if (dir === 1 && n !== null && (n < 1 || n > all)) {
      this.draw(`NO TAB ${n}`);
      return;
    }
    const at = this.tabs.indexOf(this.tab) + dir * (n ?? 1);
    this.show(this.tabs[dir === 1 && n !== null ? n - 1 : ((at % all) + all) % all]!);
  }

  /** True when `id` was refused on unsaved edits within `AGAIN` ms, so it goes through now; else it is refused. */
  /** The key to name in "again": the one just pressed if it ran `id`, else `id`'s own (a palette
   * row or a menu click ran it). */
  private key(id: CommandId): string {
    return hint(
      matchKey(this.chord)?.id === id ? this.chord : COMMANDS.find((c) => c.id === id)?.keys[0],
    );
  }

  private twice(id: string): boolean {
    const ok = this.guard.id === id && Date.now() - this.guard.at <= AGAIN;
    this.guard = { id: ok ? "" : id, at: Date.now() };
    return ok;
  }

  /** The window's top row, as a caret. */
  private top(): Caret {
    return { line: this.tab.view.offset, seg: this.tab.view.skip ?? 0 };
  }

  private fit(tab = this.tab): Viewport {
    const width = this.renderer.width || 80;
    const header =
      Number(this.on.viewCrumb) + Number(this.on.viewBar) + Number(this.tabs.length > 1);
    const height = Math.max(1, (this.renderer.height || 24) - header - FOOTER);
    return {
      ...createViewport(tab.view.offset, tab.view.cursor, width, height, Number(this.prefs.margin)),
      // Shown frontmatter starts under its opener; without any, line 0 (often the H1) stays reachable.
      first: this.on.viewFront && end(tab.doc.lines) > 0 ? 1 : this.first(tab),
      // Keep the row inside the top line, so a resize or toggle doesn't snap the window to a line edge.
      skip: tab.view.skip ?? 0,
    };
  }

  /** First line after hidden frontmatter, skipping blank lines. */
  private first(tab: Tab): number {
    let i = end(tab.doc.lines) + 1;
    while (i < tab.doc.lines.length - 1 && tab.doc.lines[i]!.trim() === "") {
      i++;
    }
    return i;
  }

  /** Put the caret on `line`: the one way a motion goes. `rule` says where its row lands.
   * `jump` fits the window strictly (margin, refill); `follow` shifts it the least;
   * `hold` keeps the line on screen row `row`, as a reload does, moving it only to fill the window;
   * `land` (a section jump) holds the row and may leave blank rows under the end. */
  private go(
    line: number,
    seg = 0,
    rule: "jump" | "follow" | "hold" | "land" = "jump",
    row = this.tab.row,
  ): void {
    this.tab.view =
      rule === "jump"
        ? jumpToLine(this.tab.view, line, this.tab.doc.lines.length)
        : { ...this.tab.view, cursor: line };
    this.tab.seg = seg;
    this.tab.row = rule === "jump" ? undefined : row;
    this.draw(undefined, rule === "hold" || rule === "land", rule === "land");
  }

  /** Show `o` (replacing any open overlay). It sees keys first until closed. */
  open(o: Overlay): void {
    if (this.count !== null) {
      this.count = null;
      this.draw();
    }
    this.drop();
    // A click before the overlay must not pair with one after it.
    this.tab.tap.at = 0;
    // Setting a style turns a border on, so a borderless overlay (the find row) keeps none.
    if (o.node.border) {
      o.node.borderStyle = this.prefs.corners === "round" ? "rounded" : "single";
    }
    this.overlay = o;
    this.renderer.root.add(o.node);
    this.renderer.requestRender();
  }

  /** Close the overlay, then apply a reload that waited on it. */
  close(): void {
    this.drop();
    if (this.tab.stale) {
      this.safe(this.reloadDoc(this.tab));
    }
  }

  private drop(): void {
    const o = this.overlay;
    this.overlay = null;
    this.cur = -1;
    this.bar.active = null;
    if (o) {
      this.renderer.root.remove(o.node);
      o.dispose?.();
    }
    this.renderer.requestRender();
  }

  /** Live menu model: View entries carry their current check state. */
  private menus() {
    return menus(COMMANDS, (id) => (id in CYCLES ? this.value(id as Cycle) : this.on[id]));
  }

  private menuOpen(i: number, at = 0): void {
    this.open(
      new Dropdown(
        this.renderer,
        this.menus()[i]!,
        this.spec[i]!,
        {
          run: (id) => {
            // Toggles and cyclers keep the menu open (rebuilt in place); anything else closes it.
            const keep = this.on[id] !== undefined || id in CYCLES;
            const row = (this.overlay as Dropdown).index;
            this.close();
            this.run(id as CommandId);
            if (keep) {
              this.menuOpen(i, row);
            }
          },
          close: () => this.close(),
          switch: (d) => this.menuOpen(step(i, d, this.spec.length)),
        },
        at,
      ),
    );
    this.cur = i;
    this.bar.active = i;
  }

  /** Wheel steps one row per notch, the way the `scroll` setting says. */
  private wheel(e: MouseEvent): void {
    const dir = e.scroll?.direction;
    if (dir !== "down" && dir !== "up") {
      return;
    }
    this.move(dir === "down" ? 1 : -1, this.prefs.scroll === "page");
  }

  /** Step `n` rows, drawn once. Plain: the caret moves and the window follows at the margin.
   * With `page` the page scrolls and the caret keeps its screen row, taking the row that arrives
   * there. Where the page cannot scroll (an end of the file, empty rows) the caret moves instead:
   * scrolling never makes empty rows. */
  private move(d: 1 | -1, page: boolean, n = 1): void {
    const total = this.tab.doc.lines.length;
    const rows = this.spans(this.lay());
    const c = this.stride(d, n, rows);
    this.go(c.line, c.seg, page && free(this.tab.view, d, total, rows) ? "hold" : "follow");
  }

  /** The caret `n` rows toward `d`, stopping early where it no longer moves. */
  private stride(d: 1 | -1, n: number, rows: (l: number) => number): Caret {
    let c = { line: this.tab.view.cursor, seg: this.tab.seg };
    for (let i = 0; i < n; i++) {
      const next = walk(c, d, this.tab.doc.lines.length, rows);
      if (next.line === c.line && next.seg === c.seg) break;
      c = next;
    }
    return c;
  }

  /** A click outside an overlay that handles them: close it if it agrees, and swallow the click either way. */
  private outside(): boolean {
    if (!this.overlay?.away) {
      return false;
    }
    if (this.overlay.away()) {
      this.dismiss();
    }
    return true;
  }

  /** Close the overlay as escape does, so what it previewed is undone. */
  private dismiss(): void {
    if (this.overlay?.cancel) {
      this.overlay.cancel();
      return;
    }
    this.close();
  }

  private click(e: MouseEvent): void {
    if (this.overlay instanceof Dropdown) {
      this.close();
      return;
    }
    if (this.outside()) {
      return;
    }
    const row = e.y - this.text.y;
    if (row < 0 || row >= this.tab.view.height || this.tab.doc.lines.length === 0) {
      return;
    }
    const total = this.tab.doc.lines.length;
    const opts = this.lay();
    const rows = this.spans(opts);
    // A click below the last rendered row lands on the last row instead of nowhere.
    const hit = place(this.top(), row, total, rows) ?? last(total, rows);
    const line = hit.line;
    this.tab.view = { ...this.tab.view, cursor: line };
    this.tab.seg = hit.seg;
    // The caret now rests where the pointer is; the margin must not scroll the page under it.
    this.tab.row = row;
    const twice = this.again(hit);
    if (hit.seg > 0) {
      // Continuation and note rows just take the caret; targets below live on a line's first row.
      // A second click on a wrapped row comments on it; note rows are the comments already.
      if (twice && !this.note(opts)) {
        this.comment(undefined, this.slice(opts));
        return;
      }
      this.draw();
      return;
    }
    const b = box(this.tab.doc.lines[line] ?? "");
    const col = e.x - this.text.x - gutter(this.tab.doc, opts);
    const left = b ? displayWidth(this.tab.doc.lines[line]!.slice(0, b.at)) : -1;
    const f = this.prefs.front === "on" ? field(this.tab.doc.lines, line) : null;
    if ((b && col >= left && col <= left + 2) || (f && col > f.key.length)) {
      this.toggle();
      return;
    }
    // Clicking a header or separator cell cycles that column's alignment.
    const t = this.on.viewPipes ? cell(this.tab.doc.lines, line, col) : null;
    if (t && (t.row === 0 || line === t.sep)) {
      this.edit(align(this.tab.doc.text, t.sep, t.col));
      return;
    }
    // Nothing else was under it: a second click on the same row comments on the line.
    if (twice) {
      this.comment(undefined, this.slice(opts));
      return;
    }
    this.draw();
  }

  /** True when this click lands on the row the last one did, inside the double-click window.
   * The pair is then spent, so a third click starts over instead of firing again. */
  private again(hit: Caret): boolean {
    const now = Date.now();
    const twice =
      now - this.tab.tap.at < DOUBLE &&
      this.tab.tap.line === hit.line &&
      this.tab.tap.seg === hit.seg;
    this.tab.tap = { at: twice ? 0 : now, line: hit.line, seg: hit.seg };
    return twice;
  }

  /** Flip the task box on the cursor line, or edit a frontmatter field there; marks the document dirty. */
  private toggle(): void {
    const line = this.tab.view.cursor;
    const f = this.prefs.front === "on" ? field(this.tab.doc.lines, line) : null;
    if (f) {
      this.open(
        new Modal(this.renderer, {
          title: `Edit ${f.key}`,
          quote: this.tab.doc.lines[line] ?? "",
          value: f.value,
          submit: (value) => this.edit(set(this.tab.doc.text, line, value)),
          close: () => this.close(),
        }),
      );
      return;
    }
    this.edit(toggle(this.tab.doc.text, line));
  }

  /** Replace the document text (null = nothing editable here). */
  private edit(text: string | null): void {
    if (text === null) {
      this.draw("NOTHING TO EDIT");
      return;
    }
    this.tab.doc = parseDocument(text);
    this.tab.store.rebase(this.tab.doc);
    this.tab.glow = undefined;
    this.tab.dirty = true;
    this.draw(undefined, true);
  }

  /** Write all comments (with provenance) to a temp file and open it in `$EDITOR`. */
  private editor(): void {
    const path = join(tmpdir(), "mdtation-comments.md");
    writeFileSync(
      path,
      report(this.tab.store.live(), this.tab.doc, this.tab.file, { mode: this.value("viewCopy") }),
    );
    this.renderer.suspend();
    spawnSync(process.env.EDITOR ?? "vi", [path], { stdio: "inherit" });
    this.renderer.resume();
    this.draw();
  }

  /** A background promise's failure becomes a status badge; unhandled, OpenTUI would pop its console over the page. */
  private safe(p: Promise<unknown>): void {
    p.catch((e: unknown) => this.draw(`ERROR ${e instanceof Error ? e.message : String(e)}`));
  }

  /** Write the store once; with `what` and ids, log each change for anyone watching. */
  private persist(what?: Change["what"], ...ids: string[]): void {
    const { file, store } = this.tab;
    if (file) {
      // Events follow the write, so a watcher never wakes for a comment that is not on disk yet.
      this.safe(
        save(file, store).then(() => {
          for (const id of what ? ids : []) {
            append(file, { event: "comment", by: process.env.USER ?? "you", id, what });
          }
        }),
      );
    }
  }

  /** The file is the channel: follow the comments json and the markdown on disk, no mode.
   * Our own writes come back as no-ops because the content matches. The markdown's directory
   * is watched with no name filter: an editor's save can show up under a temp name only. */
  private follow(tab: Tab): void {
    if (!tab.file) {
      return;
    }
    const dir = join(home(), "comments");
    mkdirSync(dir, { recursive: true });
    const mine = basename(storePath(tab.file));
    try {
      tab.stops = [
        follow(
          dir,
          (name) => name.startsWith(mine),
          () => this.safe(this.reloadStore(tab)),
        ),
        follow(
          dirname(tab.file),
          () => true,
          () => this.safe(this.reloadDoc(tab)),
        ),
      ];
    } catch {
      // Watching is best effort (some mounts refuse); the TUI still works without it.
    }
  }

  /** Re-read the comments of `tab`; badge what changed elsewhere, keep an open comment box untouched.
   * Only the front tab draws; a tab in the back keeps what glows for when it comes forward. */
  private async reloadStore(tab: Tab): Promise<void> {
    const fresh = await load(tab.file);
    const diff = changes(tab.store, fresh).filter((x) => x.what !== "new" || !x.c.archivedAt);
    // Adopt disk every time: a CLI clear, prune or mark shows up as no diff, yet must not be written back.
    tab.store = fresh.rebase(tab.doc);
    const ids = diff.filter((x) => x.what === "new" || x.what === "edit").map((x) => x.c.id);
    if (this.prefs.toast !== "off") {
      for (const x of diff) if (x.what === "new") tab.unseen.add(x.c.id);
      if (tab === this.tab) this.wane();
    }
    this.shine(ids, tab);
    if (tab !== this.tab) {
      tab.news ||= diff.length > 0;
      this.tabbed();
      return;
    }
    if (diff.length === 0) {
      this.draw(undefined, true);
      return;
    }
    const added = diff.filter((x) => x.what === "new");
    const n = added.length;
    const replies = added.filter((x) => x.c.re).length;
    this.draw(
      n === 0
        ? "COMMENTS UPDATED"
        : `${n} NEW ${replies === n ? (n === 1 ? "REPLY" : "REPLIES") : n === 1 ? "COMMENT" : "COMMENTS"}`,
      true,
    );
  }

  /** Re-read the markdown of `tab`; the cursor follows its line through the rewrite (`track`).
   * Waits (badged) while edits are unsaved, or an overlay is open over it. */
  private async reloadDoc(tab: Tab): Promise<void> {
    if (!tab.file) {
      return;
    }
    let text: string;
    try {
      text = await readFile(tab.file, "utf-8");
    } catch {
      const front = tab === this.tab;
      // The tab keeps its text and comments; a save writes the file back.
      if (!tab.gone) {
        tab.gone = true;
        tab.news = !front;
        this.tabbed();
        if (front) {
          this.draw("FILE DELETED");
        }
      }
      return;
    }
    tab.gone = false;
    // Read after the wait: a key may have switched tabs meanwhile.
    const front = tab === this.tab;
    // An empty read is a writer caught between truncate and write; its next event brings the text.
    if (text === tab.doc.text || !text) {
      tab.stale = false;
      return;
    }
    if ((front && this.overlay) || tab.dirty) {
      tab.stale = true;
      tab.news = !front;
      this.tabbed();
      if (front) {
        this.draw("FILE CHANGED ON DISK");
      }
      return;
    }
    tab.stale = false;
    tab.tap.at = 0;
    const next = parseDocument(text);
    const map = track(tab.doc.lines, next.lines);
    const line = map[tab.view.cursor]?.to ?? 0;
    // Text that no old line still reads is new or reworded.
    const same = new Set(map.filter((s) => s.sure === 1).map((s) => s.to));
    tab.glow = {
      lines: new Set(next.lines.flatMap((l, i) => (l.trim() && !same.has(i) ? [i] : []))),
      ids: tab.glow?.ids ?? new Set(),
      at: Date.now(),
    };
    tab.doc = next;
    tab.store.rebase(next);
    // The current hit may be gone; the next `n` starts from the caret.
    if (tab.find) {
      tab.find = { query: tab.find.query };
    }
    tab.view = { ...this.fit(tab), cursor: line };
    tab.news = !front;
    this.tabbed();
    if (front) {
      this.draw("RELOADED", true);
    }
  }

  private async save(): Promise<void> {
    const tab = this.tab;
    const text = tab.doc.text;
    if (tab.file) {
      await atomic(tab.file, text);
    }
    // An edit that landed during the write is still unsaved.
    tab.dirty = tab.doc.text !== text;
    if (tab === this.tab) {
      this.draw("SAVED");
      return;
    }
    this.tabbed();
  }

  /** The menu cyclers as settings rows with their current values. */
  private cyclers(): Command[] {
    return COMMANDS.filter((c) => c.id in CYCLES).map((c) => ({
      id: c.id,
      title: c.title,
      category: c.category,
      keys: [this.value(c.id as Cycle)],
    }));
  }

  /** Move cycler `id` by `dir` (wrapping), persist, redraw. */
  private step(id: Cycle, dir: number): void {
    const n = CYCLES[id].length;
    this.pick[id] = (((this.pick[id] + dir) % n) + n) % n;
    this.remember();
    this.draw(undefined, true);
  }

  private value<K extends Cycle>(id: K): (typeof CYCLES)[K][number] {
    return CYCLES[id][this.pick[id]]!;
  }

  /** Render options owned by the Style cyclers. */
  private style() {
    return {
      fences: this.value("viewFences"),
      numbers: this.value("viewNumbers"),
      quote: this.value("viewQuote"),
      flow: this.on.viewFlow,
      indent: this.on.viewIndent,
      caret: this.value("viewCaret"),
      check: this.pick.viewCheck,
    };
  }

  /** Persist toggles, settings and cycle picks (debounced, atomic write). */
  private remember(): void {
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      const { viewMouse: _, ...toggles } = this.on;
      savePrefs({
        toggles,
        values: this.prefs,
        picks: this.pick,
      });
    }, 200);
  }

  /** Step the cursor off a row-less line, continuing in the direction it came from. */
  private settle(prev: number): void {
    const dir = Math.sign(this.tab.view.cursor - prev) || 1;
    let c = this.tab.view.cursor;
    while (
      hidden(this.tab.doc, c, this.style()) &&
      c + dir >= 0 &&
      c + dir < this.tab.doc.lines.length
    ) {
      c += dir;
    }
    if (c !== this.tab.view.cursor) {
      // Not `jumpToLine`: that re-anchors the window on the cursor and makes the page snap.
      this.tab.view = moveCursor(
        this.tab.view,
        c - this.tab.view.cursor,
        this.tab.doc.lines.length,
      );
    }
  }

  /** Render options for the current view; refreshes inline note rows and their comment ids. */
  private lay() {
    const inline = new Map<number, string[]>();
    this.tab.ids.clear();
    const laid = {
      agent: this.prefs.agent as Align,
      own: this.prefs.own as Align,
      width: this.prefs.width as Layout,
      time: this.prefs.time as Time,
      now: Date.now(),
      color: this.on.viewColor === true,
    };
    const cols = Math.max(1, this.tab.view.width - gutter(this.tab.doc, this.style()));
    for (const [line, list] of notes(this.tab.store, this.tab.doc, {
      agent: this.on.viewInlineAgent === true,
      own: this.on.viewInlineOwn === true,
      me: process.env.USER,
    })) {
      const l = lay(list, cols, laid);
      inline.set(
        line,
        l.rows.map((r, k) =>
          this.on.viewGlow && this.tab.glow?.ids.has(list[l.of[k]!]!.id)
            ? r.replace(SGR.bgGray, SGR.bgNote)
            : r,
        ),
      );
      this.tab.ids.set(
        line,
        l.of.map((i) => list[i]!.id),
      );
    }
    return {
      inline,
      color: this.on.viewColor,
      emphasis: this.on.viewEmphasis,
      syntax: this.on.viewSyntax,
      hashes: this.on.viewHashes,
      marks: this.on.viewMarks,
      deco: this.on.viewDeco,
      links: this.on.viewLinks,
      pipes: this.on.viewPipes,
      highlight: this.prefs.line,
      ...this.style(),
    };
  }

  /** Screen rows per line under the current options. */
  private spans(opts: ReturnType<TuiShell["lay"]>): (l: number) => number {
    return (l) => span(this.tab.doc, l, this.tab.view, opts);
  }

  /** Quote for a new comment: the caret's wrap segment when the line wraps, else nothing. */
  private slice(opts = this.lay()): string | undefined {
    const chunks = flow(
      this.tab.doc,
      this.tab.view.cursor,
      { ...opts, inline: undefined },
      Math.max(1, this.tab.view.width - gutter(this.tab.doc, opts)),
    );
    if (chunks.length < 2 || this.tab.seg >= chunks.length) {
      return undefined;
    }
    // Continuation rows carry the hanging prefix (quote bars, list indent); the quote drops it.
    return strip(chunks[this.tab.seg]!)
      .replace(/^[\s\u2502]+/, "")
      .trimEnd();
  }

  /** The comment id under the caret when it rests on an inline note row. */
  private note(opts = this.lay()): string | undefined {
    const w = span(this.tab.doc, this.tab.view.cursor, this.tab.view, {
      ...opts,
      inline: undefined,
    });
    return this.tab.seg >= w
      ? this.tab.ids.get(this.tab.view.cursor)?.[this.tab.seg - w]
      : undefined;
  }

  draw(mode = this.tab.dirty ? "UNSAVED" : "VIEW", keep = false, land = false): void {
    if (this.count !== null) {
      mode = String(this.count);
    }
    const marks = markers(this.tab.store, this.tab.doc);
    this.crumb.node.visible = this.on.viewCrumb === true;
    this.bar.node.visible = this.on.viewBar === true;
    this.crumb.text = crumb(
      this.tab.doc,
      this.tab.view.cursor,
      Number(this.prefs.crumb) || Infinity,
    );
    const opts = this.lay();
    // Keep the scroll margin honest in screen rows (hidden lines take none, wrapped ones several).
    const total = this.tab.doc.lines.length;
    const rows = this.spans(opts);
    const first = this.tab.view.first ?? 0;
    let line = Math.max(first, this.tab.view.cursor);
    // A line that lost its rows under the reader (flow on, fences hidden) hands the caret to the text above.
    while (keep && line > first && rows(line) === 0) line--;
    const c = pin({ line, seg: this.tab.seg }, total, rows);
    const t =
      keep && this.tab.row !== undefined
        ? hold(this.tab.view, c, this.tab.row - this.tab.seg, total, rows, !land)
        : fit(this.tab.view, c, total, rows, this.tab.row);
    this.tab.seg = c.seg;
    this.tab.view = { ...this.tab.view, cursor: c.line, offset: t.line, skip: t.seg };
    this.tab.row = gap(t, c, rows);
    this.notice(t.line, place(t, this.tab.view.height - 1, total, rows)?.line ?? total - 1);
    this.paint(opts);
    const held = this.note(opts);
    const badge = held && this.tab.store.get(held);
    this.status.update(
      statusBar(this.tab.doc, this.tab.view, {
        markers: marks,
        note: badge
          ? `${badge.author ?? "you"}: ${badge.text.split("\n")[0]!}  (r to reply)`
          : undefined,
      }),
    );
    // `Status > Badge corner` picks its corner; file name + edit state take the other one.
    const top = this.prefs.status === "top";
    // With the strip showing, the file name is there.
    const name = {
      state: this.tab.dirty ? "(unsaved changes)" : "",
      file: this.tabs.length > 1 ? "" : basename(this.tab.file),
    };
    this.tabbed();
    this.bar.tail.set(top ? { badge: mode } : name);
    this.status.tail.set(top ? name : { badge: mode });
    this.renderer.requestRender();
    if (this.fade) {
      clearTimeout(this.fade);
    }
    this.fade =
      this.count !== null || mode === "VIEW" || mode === "UNSAVED"
        ? null
        : setTimeout(() => this.draw(), AGAIN);
  }

  /** Draw the strip: shown from two tabs on, each tab with its mark. */
  private tabbed(): void {
    this.strip.node.visible = this.tabs.length > 1;
    const list = names(this.tabs.map((t) => t.file));
    this.strip.set(
      this.tabs.map((t, i) => ({
        name: list[i]!,
        mark: t.news ? "news" : t.dirty ? "dirty" : undefined,
      })),
      this.tabs.indexOf(this.tab),
    );
    this.renderer.requestRender();
  }

  /** Line of an unseen comment, or undefined once it is archived or gone. */
  private spot(id: string): number | undefined {
    const c = this.tab.store.get(id);
    return c && !c.archivedAt
      ? this.tab.store.resolve(c.anchor, this.tab.doc)?.startLine
      : undefined;
  }

  /** Let the comments `ids` glow, as lines changed on disk do. */
  private shine(ids: string[], tab = this.tab): void {
    if (ids.length) {
      tab.glow = { lines: tab.glow?.lines ?? new Set(), ids: new Set(ids), at: Date.now() };
    }
  }

  /** Count new comments outside lines `top`..`end` into the two toasts; one inside counts as seen. */
  private notice(top: number, end: number): void {
    if (this.prefs.toast === "off") this.tab.unseen.clear();
    for (const id of this.tab.unseen) {
      const n = this.spot(id);
      if (n === undefined || (n >= top && n <= end)) this.tab.unseen.delete(id);
    }
    const n = away(this.waiting(), top, end);
    this.toasts.above.set(label(n.above, "above"), this.text.y);
    this.toasts.below.set(label(n.below, "below"), this.text.y + this.tab.view.height - 1);
  }

  private waiting(): number[] {
    return [...this.tab.unseen].map((id) => this.spot(id) ?? -1);
  }

  /** Jump to the nearest unseen comment above (`dir` -1) or below the cursor. */
  private seek(dir: 1 | -1): void {
    const at = this.waiting()
      .filter((n) => (n - this.tab.view.cursor) * dir > 0)
      .toSorted((a, b) => (a - b) * dir)[0];
    if (at !== undefined) this.go(at);
  }

  /** Paint the body. While a change glows, its slabs sit between their color and what lies under
   * them, and the body alone is repainted every `FRAME` until the glow is gone. */
  private paint(opts = this.lay()): void {
    clearTimeout(this.pulse);
    const ms = Date.now() - (this.tab.glow?.at ?? 0);
    if (!this.on.viewGlow || ms >= GLOW[0] + GLOW[1] + GLOW[2]) {
      this.tab.glow = undefined;
    }
    const t = ease(ms < GLOW[0] ? 1 - ms / GLOW[0] : (ms - GLOW[0] - GLOW[1]) / GLOW[2]);
    const bg = {
      ...THEME.bg,
      41: mix(THEME.bg[41]!, THEME.page, t),
      42: mix(THEME.bg[42]!, THEME.bg[40]!, t),
    };
    this.text.content = styled(
      renderFrame(this.tab.doc, this.tab.view, {
        ...opts,
        fresh: this.tab.glow?.lines,
        find: this.tab.find,
        markers: markers(this.tab.store, this.tab.doc),
        seg: this.tab.seg,
      }).join("\n"),
      { ...THEME, bg },
    );
    if (this.tab.glow) {
      this.pulse = setTimeout(() => {
        this.paint();
        this.renderer.requestRender();
      }, FRAME);
    }
  }

  /** Open the comment box on the cursor row; `c` (existing comment) turns it into an edit,
   * `sel` (drag-selected text) is kept on the comment and shown instead of the line. */
  private comment(c?: Comment, sel?: string): void {
    const line = this.tab.view.cursor;
    const shown = sel ?? c?.quote ?? this.tab.doc.lines[line] ?? "";
    this.open(
      new Modal(this.renderer, {
        title: c ? "Edit comment" : sel ? "Comment on selection" : "Comment",
        quote: shown.split("\n")[0]! + (shown.includes("\n") ? " …" : ""),
        value: c?.text,
        submit: (text) => {
          const n = c ? { ...c, text } : create(this.tab.doc, line, text, Date.now(), sel);
          this.tab.store.add(n);
          this.persist(c ? "edit" : "new", n.id);
          this.shine([n.id]);
          this.close();
          this.draw("SAVED", true);
        },
        close: () => this.close(),
      }),
    );
  }

  /** `r`: answer the thread on the cursor row (its first comment is the parent); several threads → pick one. */
  private reply(): void {
    const tops = this.tops();
    const open = (parent: Comment) =>
      this.open(
        new Modal(this.renderer, {
          title: "Reply",
          quote: `${parent.author ?? "you"}: ${parent.text.split("\n")[0]!}`,
          submit: (text) => {
            const n = {
              ...create(this.tab.doc, this.tab.view.cursor, text),
              anchor: parent.anchor,
              re: parent.id,
            };
            this.tab.store.add(n);
            this.persist("new", n.id);
            this.shine([n.id]);
            this.close();
            this.draw("SAVED", true);
          },
          close: () => this.close(),
        }),
      );
    const held = this.note();
    if (held) {
      const p = this.root(held);
      if (p) {
        open(p);
        return;
      }
    }
    if (tops.length === 0) {
      this.draw("NO COMMENT HERE");
    } else if (tops.length === 1) {
      open(tops[0]!);
    } else {
      this.open(
        new Palette(
          this.renderer,
          (id) => open(this.tab.store.get(id)!),
          () => this.close(),
          {
            title: "Reply to which",
            hint: "type to filter…",
            items: () =>
              tops.map((x) => ({
                id: x.id,
                title: x.text.split("\n")[0]!,
                category: "",
                keys: [],
              })),
          },
        ),
      );
    }
  }

  /** The first comment of the thread `id` belongs to (itself when it is no reply). */
  private root(id: string): Comment | undefined {
    let p = this.tab.store.get(id);
    while (p?.re && this.tab.store.get(p.re)) {
      p = this.tab.store.get(p.re);
    }
    return p;
  }

  /** Threads whose first comment sits on the cursor row. */
  private tops(): readonly Comment[] {
    return this.here().filter((c) => !c.re || !this.tab.store.get(c.re));
  }

  /** `d`: archive the thread on the cursor row, replies included; several threads → pick one.
   * Archive is the TUI's delete: gone from the screen at once, back with `restore`, pruned by retention. */
  private archive(): void {
    const done = (top: Comment) => {
      const ids = [top.id];
      for (const c of this.tab.store.live()) {
        if (c.re && ids.includes(c.re)) ids.push(c.id);
      }
      for (const id of ids) this.tab.store.archive(id);
      this.persist("archive", ...ids);
      this.draw(`ARCHIVED ${ids.length}  restore via cli`, true);
    };
    const held = this.note();
    const top = held ? this.root(held) : undefined;
    if (top) {
      done(top);
      return;
    }
    const list = this.tops();
    if (list.length === 0) {
      this.draw("NO COMMENT HERE");
    } else if (list.length === 1) {
      done(list[0]!);
    } else {
      this.open(
        new Palette(
          this.renderer,
          (id) => done(this.tab.store.get(id)!),
          () => this.close(),
          {
            title: "Archive which thread",
            hint: "type to filter…",
            items: () =>
              list.map((x) => ({
                id: x.id,
                title: x.text.split("\n")[0]!,
                category: "",
                keys: [],
              })),
          },
        ),
      );
    }
  }

  /** Live comments anchored on the cursor row. */
  private here(): readonly Comment[] {
    return this.tab.store
      .live()
      .filter(
        (x) => this.tab.store.resolve(x.anchor, this.tab.doc)?.startLine === this.tab.view.cursor,
      );
  }

  /** `e`: edit the comment on the cursor row; with several, pick one first.
   * On an inline note row the caret names the comment, so it is edited directly. */
  private amend(): void {
    const held = this.note();
    if (held) {
      const c = this.tab.store.get(held);
      if (c?.agent) {
        this.draw("AGENT COMMENT  r to reply");
        return;
      }
      if (c) {
        this.comment(c);
        return;
      }
    }
    const list = this.here();
    if (list.length === 0) {
      this.draw("NO COMMENT HERE");
    } else if (list.length === 1) {
      this.comment(list[0]);
    } else {
      this.open(
        new Palette(
          this.renderer,
          (id) => this.comment(this.tab.store.get(id)),
          () => this.close(),
          {
            title: "Edit which comment",
            hint: "type to filter…",
            items: () =>
              list.map((x) => ({
                id: x.id,
                title: x.text.split("\n")[0]!,
                category: "",
                keys: [],
              })),
          },
        ),
      );
    }
  }

  /** Copy the full comments report (OSC-52 + file).
   * With `Comments › Archive on copy`, the copied comments are archived (recoverable via `--restore`). */
  private copy(): void {
    const list = this.tab.store.live();
    if (!list.length) {
      this.draw("NO COMMENTS");
      return;
    }
    copy(
      report(list, this.tab.doc, this.tab.file, { mode: this.value("viewCopy") }),
      this.renderer,
    );
    // OSC-52 is fire-and-forget: over SSH/remote the terminal may accept it without reaching the host clipboard.
    const note = this.renderer.capabilities?.remote ? "  a to show comments" : "";
    if (this.on.viewArchive) {
      for (const c of list) {
        this.tab.store.archive(c.id);
      }
      this.persist("archive", ...list.map((c) => c.id));
      this.draw(`COPIED ${list.length}  ARCHIVED${note}`, true);
      return;
    }
    this.draw(`COPIED ${list.length}${note}`);
  }

  /** Go to source line `text` (1-based, clamped), as `:` and a count before `G` or `g` do. */
  private jump(text: string): void {
    if (!text.trim() || !this.tab.doc.lines.length) {
      return;
    }
    const line = parse(text, this.tab.doc.lines.length);
    if (line === undefined) {
      this.draw("INVALID LINE");
      return;
    }
    this.go(line);
  }

  /** The command palette; a digits-only query is the one row `Go to line N`. */
  private palette(tip?: string): void {
    const items = () => verbs(COMMANDS, this.on, this.pick);
    this.open(
      new Palette(
        this.renderer,
        (x) => {
          if (x.startsWith(":")) {
            this.jump(x.slice(1));
            return;
          }
          if (x.startsWith("open:")) {
            this.opener(x.slice(5));
            return;
          }
          this.run(x);
        },
        () => this.close(),
        {
          items,
          hint: tip,
          tall: true,
          rank: (q) => [numbered(q) ?? named(q) ?? filter(items(), q)].flat(),
        },
      ),
    );
  }

  /** Hits of `query` in the view as drawn: what has no cell on screen does not match. */
  private hits(query: string): Hit[] {
    const opts = { ...this.lay(), inline: undefined };
    const cols = Math.max(1, this.tab.view.width - gutter(this.tab.doc, opts));
    const first = this.tab.view.first ?? 0;
    // Rendering every line takes about 20 ms on 5,000 lines; the plain text is kept until the view changes.
    const key = JSON.stringify([opts, cols, first]);
    if (this.tab.plain?.doc !== this.tab.doc || this.tab.plain.key !== key) {
      this.tab.plain = {
        doc: this.tab.doc,
        key,
        text: this.tab.doc.lines.map((_, l) =>
          l < first || hidden(this.tab.doc, l, opts)
            ? ""
            : strip(body(this.tab.doc, l, opts, cols)),
        ),
      };
    }
    const text = this.tab.plain.text;
    return scan(text.length, (l) => text[l]!, query);
  }

  /** Make `h` the current hit and put the caret on its wrap row. On screen the page stays;
   * off screen its row lands where the caret is (or on top, by `land`). */
  private reach(h: Hit, query: string): void {
    this.tab.find = { query, line: h.line, at: h.at };
    const opts = { ...this.lay(), find: this.tab.find };
    const cols = Math.max(1, this.tab.view.width - gutter(this.tab.doc, opts));
    const code = slab(opts.color === true, true);
    const seg = Math.max(
      0,
      flow(this.tab.doc, h.line, opts, cols).findIndex((r) => r.includes(code)),
    );
    const g = gap(this.top(), { line: h.line, seg }, this.spans(opts), this.tab.view.height);
    if (g >= 0 && g < this.tab.view.height) {
      this.go(h.line, seg, "follow");
    } else {
      this.go(h.line, seg, "land", this.prefs.land === "cursor" ? (this.tab.row ?? 0) : 0);
    }
  }

  /** Step `n` hits forward (`dir` 1) or back: from the current one while the caret is on its
   * line, else from the caret line. Stops once back on the first hit it reached. The badge says
   * where it landed, and `WRAPPED` if any step went past an end. */
  private hunt(dir: 1 | -1, n = 1): void {
    const q = this.query;
    if (!q) {
      this.draw("NO SEARCH");
      return;
    }
    this.tab.find ??= { query: q };
    const f = this.tab.find;
    const hits = this.hits(q);
    const from =
      f.at !== undefined && f.line === this.tab.view.cursor
        ? { line: f.line, at: f.at }
        : { line: this.tab.view.cursor, at: -1 };
    let s = hop(hits, from, dir);
    if (s.i < 0) {
      this.draw("NO MATCH");
      return;
    }
    const first = s.i;
    for (let k = 1; k < n; k++) {
      const t = hop(hits, hits[s.i]!, dir);
      s = { i: t.i, wrapped: s.wrapped || t.wrapped };
      if (t.i === first) break;
    }
    this.reach(hits[s.i]!, q);
    // `go` already landed the caret; holding its row keeps the page where it is.
    this.draw(`${s.i + 1} OF ${hits.length}${s.wrapped ? "  WRAPPED" : ""}`, true, true);
  }

  /** Run a command by id; `n` is the count typed before its key, if any. */
  private run(id: string, n: number | null = null): void {
    // A split palette row `<cycler>=<index>` sets that value directly.
    if (id.includes("=")) {
      const [cycler, at] = id.split("=");
      this.pick[cycler as Cycle] = Number(at);
      this.remember();
      this.draw();
      return;
    }
    const total = this.tab.doc.lines.length;
    switch (id) {
      case "goto":
        this.palette("type a line number…");
        return;
      case "search": {
        // Typing searches from the place the prompt opened at; Escape goes back there.
        const { cursor, offset, skip } = this.tab.view;
        const { seg, row, find } = this.tab;
        const back = () => {
          this.tab.view = { ...this.tab.view, cursor, offset, skip };
          this.tab.seg = seg;
          this.tab.row = row;
          this.tab.find = find;
        };
        const prompt = new Prompt(this.renderer, {
          title: "Find",
          foot: true,
          hint: "find…  : for commands",
          input: (q) => {
            back();
            const hits = q ? this.hits(q) : [];
            const s = hop(hits, { line: cursor, at: -1 }, 1);
            prompt.note(!q ? "" : s.i < 0 ? "no matches" : `${s.i + 1} of ${hits.length}`);
            if (s.i < 0) {
              this.tab.find = q ? { query: q } : find;
              this.draw(undefined, true, true);
            } else {
              this.reach(hits[s.i]!, q);
            }
          },
          submit: (q) => {
            if (q) {
              this.query = q;
              this.tab.find = { query: q };
              this.hunt(1);
            }
          },
          close: () => {
            back();
            this.close();
            this.draw(undefined, true, true);
          },
        });
        this.open(prompt);
        return;
      }
      case "next":
      case "prev":
        this.hunt(id === "next" ? 1 : -1, n ?? 1);
        return;
      case "clear":
        this.tab.find = undefined;
        this.draw(undefined, true, true);
        return;
      case "outline": {
        if (!this.tab.doc.headings.length) {
          this.draw("NO HEADINGS");
          return;
        }
        // The page moves behind the popup as the selection does; escape puts it back.
        const { cursor, offset, skip } = this.tab.view;
        const { seg, row } = this.tab;
        const go = (x: string) =>
          this.go(Number(x), 0, "land", this.prefs.land === "cursor" ? (row ?? 0) : 0);
        this.open(
          new Palette(
            this.renderer,
            go,
            () => {
              this.tab.view = { ...this.tab.view, cursor, offset, skip };
              this.tab.seg = seg;
              this.tab.row = row;
              this.close();
              this.draw();
            },
            {
              title: "Outline",
              hint: "type to filter…",
              width: 72,
              rank: (q) => outline(this.tab.doc, q),
              sel: near(this.tab.doc, cursor),
              move: go,
            },
          ),
        );
        return;
      }
      case "help":
        this.open(new Help(this.renderer, () => this.close()));
        return;
      case "palette":
        this.palette();
        return;
      case "comment":
        this.comment(undefined, this.slice());
        return;
      case "edit":
        this.amend();
        return;
      case "archive":
        this.archive();
        return;
      case "copy":
        this.copy();
        return;
      case "editor":
        this.editor();
        return;
      case "all":
        this.open(
          new All(
            this.renderer,
            report(this.tab.store.live(), this.tab.doc, this.tab.file, {
              mode: this.value("viewCopy"),
            }),
            () => this.close(),
          ),
        );
        return;
      case "settings":
      case "viewMore":
        this.open(
          new Palette(
            this.renderer,
            (x, dir) => {
              if (x in CYCLES) {
                this.step(x as Cycle, dir);
                return;
              }
              this.prefs = cycle(this.prefs, x.slice(4), dir);
              this.remember();
              this.resize();
            },
            () => this.close(),
            {
              title: "Settings",
              query: id === "viewMore" ? "View >" : undefined,
              items: () => settings(this.prefs, this.cyclers()),
              stay: true,
            },
          ),
        );
        return;
      case "viewFences":
      case "viewCaret":
      case "viewCheck":
      case "viewCopy":
      case "viewQuote":
      case "viewNumbers":
        this.step(id, 1);
        return;
      case "reload":
        this.tab.dirty = false;
        const tab = this.tab;
        this.safe(this.reloadDoc(tab).then(() => this.reloadStore(tab)));
        return;
      case "save":
        this.safe(this.save());
        return;
      case "viewMouse":
        // Off: the terminal keeps the mouse, so its native select-to-copy works; `M` turns it back on.
        this.on.viewMouse = !this.on.viewMouse;
        this.renderer.useMouse = this.on.viewMouse;
        this.draw(this.on.viewMouse ? "MOUSE ON" : "MOUSE OFF | select freely | M to re-enable");
        return;
      case "viewColor":
      case "viewEmphasis":
      case "viewSyntax":
      case "viewHashes":
      case "viewMarks":
      case "viewDeco":
      case "viewLinks":
      case "viewPipes":
      case "viewFront":
      case "viewCrumb":
      case "viewBar":
      case "viewFlow":
      case "viewGlow":
      case "viewIndent":
      case "viewArchive":
      case "viewSelect":
      case "viewInlineAgent":
      case "viewInlineOwn":
        this.on[id] = !this.on[id];
        this.remember();
        this.tab.view = this.fit();
        this.draw(undefined, true);
        return;
      case "quit": {
        const dirty = this.tabs.filter((t) => t.dirty).length;
        if (dirty && !this.twice(id)) {
          const where =
            dirty === 1 && this.tab.dirty ? "" : ` in ${dirty} ${dirty === 1 ? "tab" : "tabs"}`;
          this.draw(
            `Press ${this.key("quit")} again to exit with unsaved changes${where}  ^s to save`,
          );
          return;
        }
        break;
      }
      case "open":
        this.opener();
        return;
      case "nextTab":
      case "prevTab":
        this.flip(id === "nextTab" ? 1 : -1, n);
        return;
      case "close":
        if (this.tabs.length === 1) {
          this.draw("LAST TAB  q to quit");
          return;
        }
        if (this.tab.dirty && !this.twice(id)) {
          this.draw(`UNSAVED  ${this.key("close")} again to close`);
          return;
        }
        this.shut(this.tab);
        return;
      case "nextComment":
      case "prevComment":
      case "nextAgent":
      case "prevAgent": {
        // The `n`th comment; a lap back to the start or the first hit ends the walk early.
        const to = id.startsWith("next") ? nextComment : prevComment;
        const only = id.endsWith("Agent") ? (c: Comment) => c.agent === true : undefined;
        let vp = this.tab.view;
        let hit: number | undefined;
        for (let i = 0; i < (n ?? 1); i++) {
          vp = to(vp, total, this.tab.store, this.tab.doc, only);
          if (vp.cursor === this.tab.view.cursor || vp.cursor === hit) break;
          hit ??= vp.cursor;
        }
        if (n !== 0) {
          this.go(vp.cursor);
        }
        return;
      }
      case "reply":
        this.reply();
        return;
    }
    if (n === 0) {
      return;
    }
    // The alternate keys step the other way round from what the `scroll` setting gives `j` and `k`.
    if (id === "scrollDown" || id === "scrollUp") {
      this.move(id === "scrollDown" ? 1 : -1, this.prefs.scroll !== "page", n ?? 1);
      return;
    }
    // A page is the window's height less one, or the count, in screen rows; the caret keeps its row.
    if (id === "pageDown" || id === "pageUp") {
      const c = this.stride(
        id === "pageDown" ? 1 : -1,
        n ?? this.tab.view.height - 1,
        this.spans(this.lay()),
      );
      this.go(c.line, c.seg, "hold");
      return;
    }
    if (id === "cursorDown" || id === "cursorUp") {
      if (n !== null) {
        if (n === 0) {
          return;
        }
        // A hidden tail falls back to the previous line's last row; counts land on its first.
        const line = this.tab.view.cursor + (id === "cursorDown" ? n : -n);
        this.go(
          pin(
            { line: Math.max(this.tab.view.first ?? 0, line), seg: 0 },
            total,
            this.spans(this.lay()),
          ).line,
          0,
          "follow",
        );
        return;
      }
      this.move(id === "cursorDown" ? 1 : -1, this.prefs.scroll === "page");
      return;
    }
    // `42G` and `42g` go to line 42; a zero count does nothing.
    if ((id === "top" || id === "bottom") && n !== null) {
      if (n > 0) {
        this.jump(String(n));
      }
      return;
    }
    const action = reduceCommand(id, this.tab.view, this.tab.doc.lines.length);
    if (action.quit) {
      this.dispose();
    } else if (action.vp) {
      const prev = this.tab.view.cursor;
      this.tab.view = action.vp;
      this.tab.seg = 0;
      this.tab.row = undefined;
      this.settle(prev);
      this.draw();
    }
  }

  private onKey = (e: KeyEvent): void => {
    this.chord = toChord(e);
    // Only the key right after a `g` may take it back.
    const back = this.back;
    this.back = undefined;
    if (!this.overlay && /^[0-9]$/.test(this.chord)) {
      e.preventDefault();
      this.count = Math.min(999999, (this.count ?? 0) * 10 + Number(this.chord));
      this.draw();
      return;
    }
    const n = this.count;
    this.count = null;
    if (n !== null) {
      this.draw();
    }
    if (this.overlay?.key(e)) {
      return;
    }
    if (e.name === "f10") {
      this.menuOpen(0);
      return;
    }
    const id = matchKey(this.chord)?.id as CommandId | undefined;
    // After a count, Escape, `d` and `q` only drop it; the second `g` of `42gg` does nothing.
    if (
      (n !== null && (e.name === "escape" || id === "archive" || id === "quit")) ||
      (back !== undefined && back.n !== null && id === "top" && n === null)
    ) {
      e.preventDefault();
      return;
    }
    // Opening the palette keeps the refusal, so a second `:d` confirms as a second `x` does.
    if (id !== this.guard.id && id !== "palette") {
      this.guard = { id: "", at: 0 };
    }
    if (id) {
      e.preventDefault(); // keep the opening key out of an overlay's input
      const menu = this.cur;
      const row = this.overlay instanceof Dropdown ? this.overlay.index : 0;
      const { view, seg, row: at } = this.tab;
      // `gt`, `gT`, `3gt` as in vim: the `g` already went to the top, so put the caret back first.
      const flip = back && n === null && (id === "nextTab" || id === "prevTab");
      if (flip) {
        Object.assign(this.tab, { view: back.view, seg: back.seg, row: back.row });
      }
      this.run(id, flip ? back.n : n);
      this.back = id === "top" ? { view, seg, row: at, n } : undefined;
      if (menu >= 0 && this.cur === menu) {
        this.menuOpen(menu, row); // rebuild so toggles flipped by key show their new state
      }
    }
  };

  private resize(): void {
    this.tab.view = this.fit();
    this.overlay?.place?.();
    this.draw(undefined, true);
  }

  dispose(): void {
    for (const t of this.tabs) {
      for (const stop of t.stops) stop();
      if (t.file) {
        append(t.file, { event: "quit", by: process.env.USER ?? "you" });
      }
    }
    this.renderer.keyInput.off("keypress", this.onKey);
    // destroy() waits for a frame in flight, and restores the terminal (mouse
    // off, main screen) only after it emits "destroy"; exit once that is done.
    // It may not drain the process on its own, so the shell owns the exit,
    // with a timer in case a frame never ends.
    const exit = () => process.exit(0);
    this.renderer.once("destroy", () => setImmediate(exit));
    setTimeout(exit, 500);
    this.renderer.destroy();
  }
}

/** Mount the fullscreen TUI with a tab per page, the first in front; with `dir`, the opener starts
 * open on it. The shell runs until the user quits. */
export async function runTui(
  pages: readonly { file: string; doc: Document }[],
  dir?: string,
): Promise<TuiShell> {
  const stores = await Promise.all(pages.map((p) => (p.file ? load(p.file) : new CommentStore())));
  return new TuiShell(
    await createCliRenderer({ useMouse: true, exitOnCtrlC: false }),
    pages.map((p, i) => ({ ...p, store: stores[i]! })),
    dir,
  );
}
