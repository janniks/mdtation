import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { apply, blank, LIMIT } from "./apply.ts";
import { load, save } from "./db.ts";
import { Edit } from "./Edit.tsx";
import { action, keys, mac, typing, type Action } from "./keys.ts";
import { Margin } from "./Margin.tsx";
import { Menu } from "./Menu.tsx";
import { Page } from "./Page.tsx";
import { meta, render } from "./render.ts";
import { download, print } from "./save.ts";
import { hold, saver, type Saver } from "./saver.ts";
import { label, Peek, Versions } from "./Versions.tsx";
import { Fault, never, type Ctx, type Op, type Session } from "./wire.ts";

// `owner` is false in a tab that found the document open in another: it shows, and never writes.
type Boot = { tag: "loading" } | { tag: "ready"; all: Session; owner: boolean };

/** What the page shows, kept in the URL hash. */
type Mode = { tag: "read" } | { tag: "edit" } | { tag: "peek"; n: number };

const TEXT = /\.(md|markdown|mdown|mkd|txt)$/i;

// A change is written at most this long after it is made.
const SAVE_MS = 400;

const OTHER = "Already open in another tab.";

const DRAFT = "Send or drop the comment first.";

// How long a note with an undo stays.
const UNDO_MS = 6000;

/** A quiet line at the foot of the page, with one way to take back what it reports. */
interface Note {
  text: string;
  undo?: () => void;
}

// The comment keys, as in the terminal tool; `Margin` handles them.
const notes = [
  ["c", "Comment on the selection or the line"],
  ["[", "Previous comment"],
  ["]", "Next comment"],
];

const timer = {
  set: (fn: () => void, ms: number) => window.setTimeout(fn, ms),
  clear: (key: number) => window.clearTimeout(key),
};

function mode(hash: string): Mode {
  if (hash === "#edit") {
    return { tag: "edit" };
  }
  const peek = /^#v(\d+)$/.exec(hash);
  return peek ? { tag: "peek", n: Number(peek[1]) } : { tag: "read" };
}

function go(next: Mode) {
  location.hash = next.tag === "read" ? "" : next.tag === "edit" ? "edit" : `v${next.n}`;
}

function id(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function ctx(): Ctx {
  return { now: Date.now(), by: "you", agent: false, id };
}

export function App() {
  const [boot, set] = useState<Boot>({ tag: "loading" });
  const [view, route] = useState<Mode>(mode(location.hash));
  const [note, say] = useState<Note | null>(null);
  const [over, drag] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const help = useRef<HTMLDialogElement>(null);
  // The newest session, ahead of the render, so two edits in one frame both land.
  const live = useRef<Session>(blank);
  const store = useRef<Saver<Session> | null>(null);
  // A comment is being typed in the read view; leaving it would lose the text.
  const pending = useRef(false);

  const all = boot.tag === "ready" ? boot.all : blank;
  // Found open in another tab: this one shows the document and never writes.
  const other = boot.tag === "ready" && !boot.owner;
  const doc = all.docs.find((d) => d.id === all.front) ?? null;
  const peeked = view.tag === "peek" ? doc?.versions.find((v) => v.n === view.n) : undefined;
  const info = useMemo(() => (doc ? meta(doc.text) : null), [doc?.text]);
  const heading = doc ? (info?.title ?? doc.name) : "mdtation";

  useEffect(() => {
    Promise.all([load(), hold(navigator.locks)]).then(([out, mine]) => {
      if (out instanceof Fault) {
        tell(`Could not restore the last document. ${out.message}`);
      }
      if (!mine) {
        tell(OTHER);
      }
      const base = out instanceof Fault ? null : out;
      // A paste can land while storage is still loading; it wins.
      const next = live.current !== blank ? live.current : (base ?? blank);
      live.current = next;
      store.current = mine
        ? saver(
            save,
            (err) => tell(`Shown but not saved, a reload will lose it. ${err.message}`),
            base,
            timer,
            SAVE_MS,
          )
        : null;
      if (next !== base) {
        store.current?.change(next);
      }
      set({ tag: "ready", all: next, owner: mine });
    });
    const onhash = () => route(mode(location.hash));
    const onhide = () => document.visibilityState === "hidden" && store.current?.flush();
    const ongo = () => store.current?.flush();
    const onleave = (e: BeforeUnloadEvent) => {
      if (store.current?.dirty()) {
        store.current.flush();
        e.preventDefault();
      }
    };
    window.addEventListener("hashchange", onhash);
    document.addEventListener("visibilitychange", onhide);
    window.addEventListener("pagehide", ongo);
    window.addEventListener("beforeunload", onleave);
    return () => {
      window.removeEventListener("hashchange", onhash);
      document.removeEventListener("visibilitychange", onhide);
      window.removeEventListener("pagehide", ongo);
      window.removeEventListener("beforeunload", onleave);
    };
  }, []);

  useEffect(() => {
    document.title = heading;
  }, [heading]);

  useEffect(() => {
    if (!note?.undo) {
      return;
    }
    const key = window.setTimeout(() => say((now) => (now === note ? null : now)), UNDO_MS);
    return () => window.clearTimeout(key);
  }, [note]);

  function tell(text: string | null) {
    say(text === null ? null : { text });
  }

  /** Whether a typed comment holds the read view, said quietly when it does. */
  function held(): boolean {
    if (pending.current) {
      tell(DRAFT);
    }
    return pending.current;
  }

  useEffect(() => {
    if (boot.tag === "ready" && view.tag === "peek" && !peeked) {
      tell("That version is gone.");
      go({ tag: "read" });
    }
  }, [boot.tag, view, peeked]);

  function commit(next: Session) {
    live.current = next;
    set({ tag: "ready", all: next, owner: !other });
    store.current?.change(next);
  }

  function act(op: Op): Fault | null {
    if (other) {
      tell(OTHER);
      return new Fault(409, OTHER);
    }
    const out = apply(live.current, live.current.front, op, ctx());
    if (out instanceof Fault) {
      tell(out.message);
      return out;
    }
    commit(out.all);
    if (op.op === "archive") {
      say({ text: "Thread archived.", undo: () => act({ op: "revive", id: op.id }) });
    }
    return null;
  }

  function open(name: string, text: string) {
    if (!text.trim()) {
      tell("That was empty, so nothing changed.");
      return;
    }
    if (text.length > LIMIT) {
      tell(
        `That is ${Math.ceil(text.length / 1000)} kB. The most that opens here is ${LIMIT / 1000} kB.`,
      );
      return;
    }
    if (other) {
      tell(OTHER);
      return;
    }
    if (held()) {
      return;
    }
    if (doc && !confirm(`Replace "${heading}" with the new document?`)) {
      return;
    }
    // Until files sit side by side in tabs, a new file replaces the session.
    const out = apply(blank, "", { op: "open", name, text }, ctx());
    if (out instanceof Fault) {
      tell(out.message);
      return;
    }
    tell(null);
    go({ tag: "read" });
    window.scrollTo(0, 0);
    commit(out.all);
    navigator.storage
      ?.persist()
      .catch(() => tell("This browser may clear the document after a while."));
  }

  async function read(file: File) {
    if (!TEXT.test(file.name) && !file.type.startsWith("text/")) {
      tell(`${file.name} is not a markdown or text file.`);
      return;
    }
    if (file.size > LIMIT) {
      tell(
        `${file.name} is ${Math.ceil(file.size / 1000)} kB. The most that opens here is ${LIMIT / 1000} kB.`,
      );
      return;
    }
    const text = await file.text().catch((err: unknown) => new Fault(422, String(err)));
    if (text instanceof Fault) {
      tell(`Could not read ${file.name}. ${text.message}`);
      return;
    }
    open(file.name, text);
  }

  function paste(text: string) {
    const title = text.length > LIMIT ? null : meta(text).title;
    open(title ? `${title.replaceAll("/", "-")}.md` : "untitled.md", text);
  }

  function run(task: Action) {
    switch (task) {
      case "down":
        window.scrollBy(0, 80);
        return;
      case "up":
        window.scrollBy(0, -80);
        return;
      case "open":
        picker.current?.click();
        return;
      case "edit":
        if (doc && other) {
          tell(OTHER);
          return;
        }
        if (doc && !held()) {
          go(view.tag === "edit" ? { tag: "read" } : { tag: "edit" });
        }
        return;
      case "help":
        help.current?.showModal();
        return;
      case "save":
        if (!doc) {
          tell("Nothing to download yet.");
          return;
        }
        download(
          peeked ? doc.name.replace(/(\.[^./]+)?$/, `-v${peeked.n}$1`) : doc.name,
          peeked?.text ?? doc.text,
          "text/markdown",
        );
        return;
      case "print":
        if (!doc) {
          tell("Nothing to print yet.");
          return;
        }
        if (view.tag === "read") {
          print(heading);
          return;
        }
        print(
          peeked ? `${heading}, ${label(peeked)}` : heading,
          render(peeked?.text ?? doc.text, { images: doc.images }),
        );
        return;
      case "images":
        if (doc) {
          act({ op: "allow" });
        }
        return;
      default:
        never(task);
    }
  }

  // No dependency list: the listeners are bound again after each render so they always see the current document.
  useEffect(() => {
    function onkey(e: KeyboardEvent) {
      // An open popover or dialog takes Escape for itself.
      if (
        e.key === "Escape" &&
        view.tag !== "read" &&
        !help.current?.open &&
        !document.querySelector(":popover-open")
      ) {
        go({ tag: "read" });
        return;
      }
      const task = action({
        key: e.key,
        mod: e.metaKey || e.ctrlKey || e.altKey,
        typing: typing(e.target),
      });
      if (!task || help.current?.open) {
        return;
      }
      e.preventDefault();
      run(task);
    }
    function onpaste(e: ClipboardEvent) {
      if (typing(e.target)) {
        return;
      }
      e.preventDefault();
      paste(e.clipboardData?.getData("text/plain") ?? "");
    }
    function onover(e: DragEvent) {
      e.preventDefault();
      drag(true);
    }
    function onleave(e: DragEvent) {
      if (!e.relatedTarget) {
        drag(false);
      }
    }
    function ondrop(e: DragEvent) {
      e.preventDefault();
      drag(false);
      const file = e.dataTransfer?.files[0];
      if (file) {
        read(file);
        return;
      }
      paste(e.dataTransfer?.getData("text/plain") ?? "");
    }
    window.addEventListener("keydown", onkey);
    document.addEventListener("paste", onpaste);
    window.addEventListener("dragover", onover);
    window.addEventListener("dragleave", onleave);
    window.addEventListener("drop", ondrop);
    return () => {
      window.removeEventListener("keydown", onkey);
      document.removeEventListener("paste", onpaste);
      window.removeEventListener("dragover", onover);
      window.removeEventListener("dragleave", onleave);
      window.removeEventListener("drop", ondrop);
    };
  });

  function page() {
    if (boot.tag === "loading") {
      return null;
    }
    if (doc && !other && view.tag === "edit") {
      return (
        <Edit
          text={doc.text}
          act={act}
          fail={(err) => {
            tell(err.message);
            go({ tag: "read" });
          }}
        />
      );
    }
    if (doc && peeked) {
      return <Peek doc={doc} n={peeked.n} act={act} close={() => go({ tag: "read" })} />;
    }
    if (!doc) {
      return <Page doc={null} open={() => run("open")} />;
    }
    return (
      <Margin
        key={doc.id}
        all={all}
        doc={doc}
        act={other ? null : act}
        hold={(busy) => {
          pending.current = busy;
        }}
      >
        <Page doc={doc} open={() => run("open")} />
      </Margin>
    );
  }

  return (
    <div class={over ? "mt-app mt-over" : "mt-app"}>
      <header class="mt-bar">
        <span class="mt-pebble" aria-hidden="true" />
        <span class="mt-mark">mdtation</span>
        <nav class="mt-actions" aria-label="Document">
          {doc && !other && (
            <Versions
              doc={doc}
              act={act}
              peek={(n) => {
                if (!held()) {
                  go({ tag: "peek", n });
                }
              }}
            />
          )}
          {doc && !other && (
            <button
              type="button"
              class="mt-chip mt-edit-chip"
              onClick={() => run("edit")}
              aria-keyshortcuts="e"
            >
              {view.tag === "edit" ? "Done" : "Edit"}
            </button>
          )}
          <Menu
            open={doc !== null}
            pictures={!doc?.images && (info?.pictures ?? false)}
            run={run}
          />
        </nav>
      </header>
      <input
        ref={picker}
        type="file"
        accept=".md,.markdown,.mdown,.mkd,.txt,text/*"
        hidden
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file) {
            read(file);
          }
        }}
      />
      {page()}
      {note && (
        <div class="mt-note" role="alert">
          <span>{note.text}</span>
          <button
            type="button"
            class="mt-chip"
            onClick={() => {
              note.undo?.();
              tell(null);
            }}
          >
            {note.undo ? "Undo" : "Dismiss"}
          </button>
        </div>
      )}
      <dialog ref={help} class="mt-help" aria-label="Keyboard shortcuts">
        <dl>
          {keys.map((k) => (
            <div key={k.key}>
              <dt>
                <kbd>{k.key}</kbd>
              </dt>
              <dd>{k.label}</dd>
            </div>
          ))}
          {notes.map(([key, label]) => (
            <div key={key}>
              <dt>
                <kbd>{key}</kbd>
              </dt>
              <dd>{label}</dd>
            </div>
          ))}
          <div>
            <dt>
              <kbd>Esc</kbd>
            </dt>
            <dd>Close a comment, or back to reading</dd>
          </div>
          <div>
            <dt>
              <kbd>{mac ? "Cmd+V" : "Ctrl+V"}</kbd>
            </dt>
            <dd>Paste markdown</dd>
          </div>
        </dl>
        <button type="button" class="mt-chip" onClick={() => help.current?.close()} autofocus>
          Close
        </button>
      </dialog>
    </div>
  );
}
