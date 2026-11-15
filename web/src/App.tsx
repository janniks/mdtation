import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { load, save } from "./db.ts";
import { action, keys, type Action } from "./keys.ts";
import { Menu } from "./Menu.tsx";
import { Page } from "./Page.tsx";
import { meta } from "./render.ts";
import { download, print } from "./save.ts";
import { Fault, never, type Sheet } from "./wire.ts";

type Session = { tag: "loading" } | { tag: "empty" } | { tag: "open"; doc: Sheet };

const TEXT = /\.(md|markdown|mdown|mkd|txt)$/i;

// Prose of this size renders in about 300 ms (measured in node); a page of nothing but `![` takes seconds.
const LIMIT = 1_000_000;

const mac = /Mac|iPhone|iPad/.test(navigator.userAgent);

function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

export function App() {
  const [session, set] = useState<Session>({ tag: "loading" });
  const [note, tell] = useState<string | null>(null);
  const [over, drag] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const help = useRef<HTMLDialogElement>(null);

  const doc = session.tag === "open" ? session.doc : null;
  const info = useMemo(() => (doc ? meta(doc.text) : null), [doc?.text]);
  const heading = doc ? (info?.title ?? doc.name) : "mdtation";

  useEffect(() => {
    load().then((out) => {
      if (out instanceof Fault) {
        tell(`Could not restore the last document. ${out.message}`);
      }
      const next: Session =
        out instanceof Fault || !out ? { tag: "empty" } : { tag: "open", doc: out };
      // A paste can land while storage is still loading; it wins.
      set((now) => (now.tag === "loading" ? next : now));
    });
  }, []);

  useEffect(() => {
    document.title = heading;
  }, [heading]);

  function keep(next: Sheet) {
    set({ tag: "open", doc: next });
    save(next).then((err) => {
      if (err) {
        tell(`Shown but not saved, a reload will lose it. ${err.message}`);
      }
    });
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
    if (doc && !confirm(`Replace "${heading}" with the new document?`)) {
      return;
    }
    tell(null);
    window.scrollTo(0, 0);
    keep({ v: 1, name, text });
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
    open(file.name.replace(TEXT, ""), text);
  }

  function paste(text: string) {
    open(text.length > LIMIT ? "untitled" : (meta(text).title ?? "untitled"), text);
  }

  function run(act: Action) {
    switch (act) {
      case "down":
        window.scrollBy(0, 80);
        return;
      case "up":
        window.scrollBy(0, -80);
        return;
      case "open":
        picker.current?.click();
        return;
      case "help":
        help.current?.showModal();
        return;
      case "save":
        if (!doc) {
          tell("Nothing to download yet.");
          return;
        }
        download(`${doc.name}.md`, doc.text, "text/markdown");
        return;
      case "print":
        if (!doc) {
          tell("Nothing to print yet.");
          return;
        }
        print();
        return;
      case "images":
        if (doc) {
          keep({ ...doc, images: true });
        }
        return;
      default:
        never(act);
    }
  }

  // No dependency list: the listeners are bound again after each render so they always see the current document.
  useEffect(() => {
    function onkey(e: KeyboardEvent) {
      const act = action({
        key: e.key,
        mod: e.metaKey || e.ctrlKey || e.altKey,
        typing: typing(e.target),
      });
      if (!act || help.current?.open) {
        return;
      }
      e.preventDefault();
      run(act);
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

  return (
    <div class={over ? "mt-app mt-over" : "mt-app"}>
      <header class="mt-bar">
        <span class="mt-pebble" aria-hidden="true" />
        <span class="mt-mark">mdtation</span>
        <Menu open={doc !== null} pictures={!doc?.images && (info?.pictures ?? false)} run={run} />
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
      {session.tag !== "loading" && <Page doc={doc} open={() => run("open")} />}
      {note && (
        <div class="mt-note" role="alert">
          <span>{note}</span>
          <button type="button" class="mt-chip" onClick={() => tell(null)}>
            Dismiss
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
