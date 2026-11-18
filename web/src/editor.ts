// The editor seam: the one file that imports the editor library. Text in, text and line-mapped changes out.
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { defineLanguageFacet, Language, syntaxTree } from "@codemirror/language";
import {
  EditorState,
  Transaction,
  type ChangeSet,
  type Extension,
  type Range,
  type Text,
  type TransactionSpec,
} from "@codemirror/state";
import {
  Decoration,
  EditorView,
  keymap,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import { GFM, parser } from "@lezer/markdown";
import { patch } from "./patch.ts";
import { matter } from "./render.ts";

/** Source lines `from` to `to` (0-based, `to` exclusive) of the old text were replaced by `lines`. */
export interface Change {
  from: number;
  to: number;
  lines: string[];
}

/** `set` is a rewrite from outside, the caret survives it. */
export interface Editor {
  set(text: string): void;
  close(): void;
}

// The same value is in the style-src of index.html: CodeMirror writes its base styles into a <style> element.
// Static, since a static page has no server to mint one per load; it admits only styles, never scripts.
const NONCE = "mdtation-editor";

// The parser alone: `@codemirror/lang-markdown` would pull in the html, css and javascript languages.
const markdown = new Language(defineLanguageFacet(), parser.configure(GFM), [], "markdown");

class Bullet extends WidgetType {
  eq(): boolean {
    return true;
  }
  toDOM(): HTMLElement {
    const dot = document.createElement("span");
    dot.className = "cm-bullet";
    dot.textContent = "•";
    return dot;
  }
}

class Check extends WidgetType {
  on: boolean;
  constructor(on: boolean) {
    super();
    this.on = on;
  }
  eq(other: Check): boolean {
    return other.on === this.on;
  }
  toDOM(view: EditorView): HTMLElement {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = this.on;
    box.addEventListener("click", () => {
      const at = view.posAtDOM(box);
      view.dispatch({ changes: { from: at + 1, to: at + 2, insert: this.on ? " " : "x" } });
      // Back in the text, so the next keys type instead of running the page's shortcuts.
      view.focus();
    });
    return box;
  }
}

const marks: Record<string, string> = {
  StrongEmphasis: "cm-b",
  Emphasis: "cm-i",
  InlineCode: "cm-code",
  Strikethrough: "cm-s",
  Link: "cm-a",
};
const rows: Record<string, string> = {
  FencedCode: "cm-pre",
  CodeBlock: "cm-pre",
  Blockquote: "cm-quote",
  Table: "cm-table",
  HorizontalRule: "cm-hr",
};
const hidden = new Set([
  "HeaderMark",
  "EmphasisMark",
  "CodeMark",
  "StrikethroughMark",
  "LinkMark",
  "QuoteMark",
]);

/** Styles what is on screen, and hides the marks on every line the selection does not touch. */
function paint(view: EditorView): DecorationSet {
  const { doc, selection } = view.state;
  const out: Range<Decoration>[] = [];
  const line = (pos: number) => doc.lineAt(pos).number;
  const busy = (pos: number) =>
    selection.ranges.some((r) => line(r.from) <= line(pos) && line(pos) <= line(r.to));
  // Front matter reads as muted mono lines, as the page leaves it out; looked for in the first 100 lines.
  const top = matter(doc.sliceString(0, doc.line(Math.min(doc.lines, 100)).to));
  for (const n of Array.from({ length: top }, (_, i) => i + 1)) {
    out.push(Decoration.line({ class: "cm-front" }).range(doc.line(n).from));
  }
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter(node) {
        if (top > 0 && node.to <= doc.line(top).to) {
          return false;
        }
        const head = /^(?:ATX|Setext)Heading(\d)$/.exec(node.name);
        // A list item hangs its mark in the indent, as the page does; a task's box sits at the edge.
        const item = node.name === "ListItem" && !node.node.getChild("Task");
        const row = head ? `cm-h${head[1]}` : item ? "cm-li" : rows[node.name];
        if (row) {
          const first = line(node.from);
          for (const n of Array.from({ length: line(node.to) - first + 1 }, (_, i) => first + i)) {
            out.push(Decoration.line({ class: row }).range(doc.line(n).from));
          }
        }
        const mark = marks[node.name];
        if (mark) {
          out.push(Decoration.mark({ class: mark }).range(node.from, node.to));
        }
        if (busy(node.from) || node.from === node.to) {
          return;
        }
        const parent = node.node.parent?.name;
        const text = doc.sliceString(node.from, node.to);
        const space = doc.sliceString(node.to, node.to + 1) === " " ? 1 : 0;
        if (node.name === "ListMark" && node.node.nextSibling?.name === "Task") {
          out.push(Decoration.replace({}).range(node.from, node.to + space));
          return;
        }
        if (node.name === "TaskMarker") {
          out.push(
            Decoration.replace({ widget: new Check(text[1] !== " ") }).range(node.from, node.to),
          );
          return;
        }
        if (node.name === "ListMark") {
          out.push(
            /^[-*+]$/.test(text)
              ? Decoration.replace({ widget: new Bullet() }).range(node.from, node.to + space)
              : Decoration.mark({ class: "cm-num" }).range(node.from, node.to + space),
          );
          return;
        }
        if (node.name === "URL" && parent === "Link") {
          out.push(Decoration.replace({}).range(node.from, node.to));
          return;
        }
        // An image keeps its source in view: hiding only the marks would read `pichttps://…`.
        if (hidden.has(node.name) && parent !== "FencedCode" && parent !== "Image") {
          const space = node.name === "HeaderMark" && node.to < doc.lineAt(node.to).to ? 1 : 0;
          out.push(Decoration.replace({}).range(node.from, node.to + space));
        }
      },
    });
  }
  return Decoration.set(out, true);
}

const live = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = paint(view);
    }
    update(u: ViewUpdate) {
      this.decorations = paint(u.view);
    }
  },
  { decorations: (v) => v.decorations },
);

/** The changed source lines of one transaction. */
export function lines(before: Text, changes: ChangeSet, after: Text): Change[] {
  const out: Change[] = [];
  changes.iterChanges((fromA, toA, fromB, toB) => {
    const start = after.lineAt(fromB);
    const end = after.lineAt(toB);
    out.push({
      from: before.lineAt(fromA).number - 1,
      to: before.lineAt(toA).number,
      lines: after.sliceString(start.from, end.to).split("\n"),
    });
  });
  return out;
}

/** The smallest change from the editor's text to `text`, so a caret outside it stays where it is. */
export function fit(state: EditorState, text: string): TransactionSpec {
  const { from, to, insert } = patch(state.doc.toString(), text);
  return { changes: { from, to, insert }, annotations: Transaction.remote.of(true) };
}

/** The editor's state for `text`; any line break, also in a paste, becomes "\n", as `plain` does for stored text. */
export function create(text: string, extra: Extension[] = []): EditorState {
  return EditorState.create({
    doc: text,
    extensions: [
      markdown,
      live,
      history(),
      keymap.of([...defaultKeymap, ...historyKeymap]),
      EditorView.lineWrapping,
      EditorView.cspNonce.of(NONCE),
      EditorView.contentAttributes.of({ "aria-label": "Document" }),
      ...extra,
    ],
  });
}

export async function mount(
  el: HTMLElement,
  text: string,
  on: (text: string, changes: Change[]) => void,
): Promise<Editor> {
  const listen = EditorView.updateListener.of((u) => {
    const typed = u.transactions.filter(
      (tr) => tr.docChanged && !tr.annotation(Transaction.remote),
    );
    if (typed.length === 0) {
      return;
    }
    const changes = typed.flatMap((tr) => lines(tr.startState.doc, tr.changes, tr.state.doc));
    on(u.state.doc.toString(), changes);
  });
  const view = new EditorView({ parent: el, state: create(text, [listen]) });
  view.focus();
  return {
    set(next) {
      if (next !== view.state.doc.toString()) {
        view.dispatch(fit(view.state, next));
      }
    },
    close() {
      view.destroy();
    },
  };
}
