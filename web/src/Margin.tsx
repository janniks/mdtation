import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { Card, type Use } from "./Card.tsx";
import { typing } from "./keys.ts";
import { cycle, group, next, owner } from "./layout.ts";
import { NOTE, place, state, SURE } from "./threads.ts";
import type { Doc, Fault, Op, Session } from "./wire.ts";
import "./margin.css";

/** What the card shows: nothing, a new comment on a line, a thread, or one of its comments being edited. */
type Open =
  | { tag: "shut" }
  | { tag: "new"; line: number; quote?: string }
  | { tag: "thread"; id: string }
  | { tag: "edit"; id: string; target: string };

/** A block of the page, relative to the margin; `key` is its 1-based `data-line`. */
interface Box {
  key: number;
  top: number;
  bottom: number;
}

/** Each thread line's block, and where the page's text column sits. */
interface Frame {
  boxes: Map<number, Box>;
  left: number;
  width: number;
}

interface Props {
  all: Session;
  doc: Doc;
  // Null in a tab that only shows the document.
  act: ((op: Op) => Fault | null) | null;
  // Told whether a typed comment is waiting, so the app does not leave the read view under it.
  hold: (busy: boolean) => void;
  children: ComponentChildren;
}

function blocks(page: HTMLElement): HTMLElement[] {
  return Array.from(page.querySelectorAll<HTMLElement>("[data-line]"));
}

/** The element of the block that holds the 0-based `line`. */
function block(page: HTMLElement, line: number): HTMLElement | undefined {
  const list = blocks(page);
  const starts = list.map((b) => Number(b.dataset.line));
  const key = owner(starts, line);
  return key === undefined ? undefined : list[starts.indexOf(key)];
}

function measure(page: HTMLElement, root: HTMLElement, lines: number[]): Frame {
  const base = root.getBoundingClientRect();
  const sheet = page.getBoundingClientRect();
  const style = getComputedStyle(page);
  const pad = parseFloat(style.paddingLeft);
  const boxes = new Map(
    lines.map((line): [number, Box] => {
      const el = block(page, line);
      const rect = el?.getBoundingClientRect() ?? sheet;
      return [
        line,
        {
          key: Number(el?.dataset.line ?? 0),
          top: rect.top - base.top,
          bottom: rect.bottom - base.top,
        },
      ];
    }),
  );
  return {
    boxes,
    left: sheet.left - base.left + pad,
    width: page.clientWidth - pad - parseFloat(style.paddingRight),
  };
}

/** The 0-based line and the text of a selection made on the page. */
function selected(page: HTMLElement): { line: number; quote: string } | null {
  const sel = getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
    return null;
  }
  const start = sel.getRangeAt(0).startContainer;
  const el = (start instanceof Element ? start : start.parentElement)?.closest<HTMLElement>(
    "[data-line]",
  );
  const quote = sel.toString().trim().slice(0, NOTE);
  if (!el || !page.contains(el) || !quote) {
    return null;
  }
  return { line: Number(el.dataset.line) - 1, quote };
}

/** The 0-based line of the first block in view. */
function first(page: HTMLElement): number {
  const el = blocks(page).find((b) => b.getBoundingClientRect().bottom > 0);
  return Number(el?.dataset.line ?? 1) - 1;
}

/** What the thread's line said when it was made. */
function was(doc: Doc, id: string): string | undefined {
  const spot = doc.spots[id];
  return doc.versions
    .find((v) => v.n === spot?.n)
    ?.text.split("\n")
    [spot?.line ?? 0]?.trim();
}

/** Threads beside their lines on the read view: a mark per block, and one card open at a time. */
export function Margin({ all, doc, act, hold, children }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  // Where focus was before the card opened, to give it back on close.
  const back = useRef<Element | null>(null);
  // The thread opened last, so `]` and `[` go on from it after the card shuts.
  const last = useRef<string | undefined>(undefined);
  // Agent replies newer than this glow once, as they arrive; then they are in `glowed`.
  const born = useRef(Date.now());
  const glowed = useRef(new Set<string>());
  const [open, set] = useState<Open>({ tag: "shut" });
  const [draft, write] = useState("");
  const [frame, fit] = useState<Frame>({ boxes: new Map(), left: 0, width: 0 });
  const [size, grow] = useState(0);

  const at = useMemo(() => place(doc), [doc]);
  const ids = useMemo(
    () =>
      doc.file.comments
        .filter((c) => c.re === undefined && c.archivedAt === undefined)
        .toSorted(
          (a, b) => (at[a.id]?.line ?? 0) - (at[b.id]?.line ?? 0) || a.createdAt - b.createdAt,
        )
        .map((c) => c.id),
    [doc, at],
  );
  const groups = group(ids, (id) => frame.boxes.get(at[id]?.line ?? 0)?.key);
  const thread = open.tag === "thread" || open.tag === "edit" ? open.id : undefined;
  const live = thread !== undefined && ids.includes(thread);
  const line = open.tag === "new" ? open.line : live ? at[thread]?.line : undefined;
  const box = line === undefined ? undefined : frame.boxes.get(line);
  const entries = live
    ? doc.file.comments
        .filter((c) => c.id === thread || c.re === thread)
        .toSorted((a, b) => a.createdAt - b.createdAt)
    : [];
  const stored =
    open.tag === "edit" ? (doc.file.comments.find((c) => c.id === open.target)?.text ?? "") : "";
  // Typed text that a change of card would lose; only Escape drops it.
  const busy = open.tag !== "shut" && draft.trim() !== "" && draft !== stored;

  const page = () => root.current?.parentElement?.querySelector<HTMLElement>(":scope > .mt-doc");

  useLayoutEffect(() => {
    const sheet = page();
    if (!sheet || !root.current) {
      return;
    }
    const lines = ids.map((id) => at[id]?.line ?? 0);
    fit(measure(sheet, root.current, line === undefined ? lines : [...lines, line]));
  }, [doc, open, size]);

  useEffect(() => {
    const sheet = page();
    if (!sheet) {
      return;
    }
    const watch = new ResizeObserver(() => grow((n) => n + 1));
    watch.observe(sheet);
    return () => watch.disconnect();
  }, []);

  // The open block takes the comment slab; a class on the rendered html, gone with the next render of it.
  useEffect(() => {
    const sheet = page();
    const el = line === undefined || !sheet ? undefined : block(sheet, line);
    el?.classList.add("mt-on");
    return () => el?.classList.remove("mt-on");
  }, [line, doc]);

  // In the same commit as the card, so a key pressed straight after `c` or a click lands in it.
  useLayoutEffect(() => {
    if (open.tag === "thread") {
      card.current?.focus();
      return;
    }
    if (open.tag !== "shut") {
      (field.current ?? card.current)?.focus();
    }
  }, [open, box !== undefined]);

  useEffect(() => hold(busy), [busy]);
  useEffect(() => () => hold(false), []);

  /** Opens `next` in the card, unless that would lose typed text. */
  function go(next: Open) {
    if (busy) {
      field.current?.focus();
      return;
    }
    swap(next);
  }

  function swap(next: Open) {
    if (open.tag === "shut") {
      back.current = document.activeElement;
    }
    if (next.tag === "thread" || next.tag === "edit") {
      last.current = next.id;
    }
    const edited = next.tag === "edit" ? doc.file.comments.find((c) => c.id === next.target) : null;
    write(edited?.text ?? "");
    set(next);
  }

  function shut() {
    set({ tag: "shut" });
    write("");
    if (back.current instanceof HTMLElement && back.current.isConnected) {
      back.current.focus();
    }
  }

  function start(line: number, quote?: string) {
    if (act) {
      go(quote ? { tag: "new", line, quote } : { tag: "new", line });
    }
  }

  /** Opens the next thread on block `key`, round again; a new comment when it has none. */
  function visit(key: number) {
    const id = cycle(groups.get(key) ?? [], thread);
    if (id) {
      go({ tag: "thread", id });
      return;
    }
    start(key - 1);
  }

  function step(by: 1 | -1) {
    const id = next(ids, thread ?? last.current, by);
    if (id) {
      go({ tag: "thread", id });
    }
  }

  function send() {
    const text = draft.trim();
    if (!act || !text) {
      return;
    }
    if (open.tag === "new") {
      const quote = open.quote ? { quote: open.quote } : {};
      if (!act({ op: "add", line: open.line, text, ...quote })) {
        shut();
      }
      return;
    }
    if (open.tag === "thread") {
      if (!act({ op: "add", re: open.id, text })) {
        write("");
      }
      return;
    }
    if (open.tag === "edit" && !act({ op: "amend", id: open.target, text })) {
      swap({ tag: "thread", id: open.id });
    }
  }

  function archive() {
    if (act && thread && !act({ op: "archive", id: thread })) {
      shut();
    }
  }

  // No dependency lists: the listeners are bound again after each render so they see the current state.
  useEffect(() => {
    const sheet = page();
    if (!sheet) {
      return;
    }
    function onclick(e: MouseEvent) {
      const target = e.target instanceof Element ? e.target : null;
      const el = target?.closest<HTMLElement>("[data-line]");
      // A selection is for copying; `c` makes it a comment.
      if (getSelection()?.isCollapsed === false) {
        return;
      }
      if (!el || target?.closest("a, input, button, label, summary")) {
        return;
      }
      visit(Number(el.dataset.line));
    }
    function ondown(e: MouseEvent) {
      // A click on the page opens what it opens; anywhere else outside the card shuts an empty one.
      const inside =
        e.target instanceof Node && (root.current?.contains(e.target) || sheet?.contains(e.target));
      if (open.tag !== "shut" && !busy && !inside) {
        shut();
      }
    }
    function onkey(e: KeyboardEvent) {
      const quiet = e.metaKey || e.ctrlKey || e.altKey || typing(e.target);
      if (quiet || !sheet || document.querySelector("dialog[open], :popover-open")) {
        return;
      }
      if (e.key === "Escape" && open.tag !== "shut") {
        shut();
        return;
      }
      if (e.key === "c" && act) {
        e.preventDefault();
        const pick = selected(sheet);
        start(pick?.line ?? line ?? first(sheet), pick?.quote);
        return;
      }
      if (e.key === "]" || e.key === "[") {
        e.preventDefault();
        step(e.key === "]" ? 1 : -1);
      }
    }
    sheet.addEventListener("click", onclick);
    document.addEventListener("mousedown", ondown);
    window.addEventListener("keydown", onkey);
    return () => {
      sheet.removeEventListener("click", onclick);
      document.removeEventListener("mousedown", ondown);
      window.removeEventListener("keydown", onkey);
    };
  });

  /** Keys inside the card; `e` and Escape stop here, so the page behind does not act on them too. */
  function press(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (open.tag === "edit") {
        swap({ tag: "thread", id: open.id });
        return;
      }
      shut();
      return;
    }
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      send();
      return;
    }
    if (e.key === "e" && open.tag === "thread" && !typing(e.target) && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      e.stopPropagation();
      const mine = entries.findLast((c) => c.author === undefined);
      if (act && mine) {
        go({ tag: "edit", id: open.id, target: mine.id });
      }
    }
  }

  const changed = live && (at[thread]?.sure ?? 1) < SURE;
  const top = live ? doc.file.comments.find((c) => c.id === thread) : undefined;
  const old = changed && thread ? was(doc, thread) : undefined;
  const quote = open.tag === "new" ? open.quote : (top?.quote ?? old);
  const status = live ? state(all, thread) : "new";
  const fresh = new Set(
    entries
      .filter((c) => c.agent && c.createdAt > born.current && !glowed.current.has(c.id))
      .map((c) => c.id),
  );
  const use: Use | null = open.tag === "shut" || (open.tag !== "new" && !live) ? null : open.tag;

  return (
    <div class="mt-paper">
      {children}
      <div ref={root} class="mt-margin">
        {Array.from(groups, ([key, list]) => {
          const top = frame.boxes.get(at[list[0] ?? ""]?.line ?? 0)?.top ?? 0;
          const replied = list.some((id) => state(all, id) === "replied");
          return (
            <button
              key={key}
              type="button"
              class={replied ? "mt-pin mt-replied" : "mt-pin"}
              style={{ top: `${top}px`, left: `${frame.left - 8}px` }}
              aria-label={`${list.length} ${list.length === 1 ? "comment" : "comments"} on line ${key}`}
              onClick={() => visit(key)}
            >
              {list.length}
            </button>
          );
        })}
        {box && line !== undefined && use && (
          <Card
            card={card}
            field={field}
            use={use}
            line={line}
            changed={changed}
            status={status === "new" ? null : status}
            quote={quote}
            entries={entries}
            fresh={fresh}
            draft={draft}
            write={act ? write : null}
            send={send}
            edit={(id) => go({ tag: "edit", id: thread ?? "", target: id })}
            archive={act && use === "thread" ? archive : null}
            glowed={(id) => glowed.current.add(id)}
            press={press}
            at={{ top: box.bottom + 8, left: frame.left, width: frame.width }}
          />
        )}
      </div>
    </div>
  );
}
