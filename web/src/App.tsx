import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { apply, idle } from "./apply.ts";
import { walk } from "./drop.ts";
import { Edit } from "./Edit.tsx";
import { DRAFT, useFiles } from "./files.ts";
import { Help } from "./Help.tsx";
import { action, jump, typing, type Action } from "./keys.ts";
import { short, stamp, within } from "./links.ts";
import { useListen } from "./listen.ts";
import { Margin } from "./Margin.tsx";
import { Menu } from "./Menu.tsx";
import { Bar, type Note } from "./Note.tsx";
import { Page } from "./Page.tsx";
import { meta, render } from "./render.ts";
import { go, useRoute } from "./route.ts";
import { download, print } from "./save.ts";
import { useSession } from "./session.ts";
import { roam } from "./tabs.ts";
import { Tabs } from "./Tabs.tsx";
import { label, Peek, Versions } from "./Versions.tsx";
import { Fault, never, OTHER, type Ctx, type Op } from "./wire.ts";

function id(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A drag the page does not take: one inside the editor, a field or a dialog, or one already handled. */
function own(e: DragEvent): boolean {
  const el = e.target instanceof Element ? e.target : null;
  return e.defaultPrevented || typing(el) || Boolean(el?.closest(".mt-edit, dialog"));
}

function ctx(): Ctx {
  return { now: Date.now(), by: "you", agent: false, id };
}

export function App() {
  const [note, say] = useState<Note | null>(null);
  const [over, drag] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const help = useRef<HTMLDialogElement>(null);
  // A comment is being typed in the read view; leaving it would lose the text.
  const pending = useRef(false);
  const { ready, all, other, live, commit } = useSession(tell);
  const { view, to, unpeek } = useRoute(held);
  const { show, shift, rename, take, paste, start } = useFiles({
    live,
    other,
    ctx,
    commit,
    act,
    held,
    tell,
    unpeek,
  });

  const doc = all.docs.find((d) => d.id === all.front) ?? null;
  const names = all.docs.map((d) => d.name);
  const peeked = view.tag === "peek" ? doc?.versions.find((v) => v.n === view.n) : undefined;
  const info = useMemo(() => (doc ? meta(doc.text) : null), [doc?.text]);
  const heading = doc ? (info?.title ?? doc.name) : "mdtation";
  const at = doc ? doc.versions.findIndex((v) => v.n === doc.head) : -1;
  const edit = view.tag === "edit";

  useEffect(() => {
    document.title = heading;
  }, [heading]);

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
    if (ready && view.tag === "peek" && !peeked) {
      tell("That version is gone.");
      go({ tag: "read" });
    }
  }, [ready, view, peeked]);

  /** Applies `op` to file `id`, the one in front unless named. */
  function act(op: Op, id = live.current.front): Fault | null {
    if (other) {
      tell(OTHER);
      return new Fault(409, OTHER);
    }
    const out = apply(live.current, id, op, ctx());
    if (out instanceof Fault) {
      tell(out.message);
      return out;
    }
    commit(out.all);
    if (op.op === "archive") {
      // The undo is for this file, whichever is in front by then.
      say({ text: "Thread archived.", undo: () => act({ op: "revive", id: op.id }, id) });
    }
    return null;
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
      case "new":
        start();
        return;
      case "undo":
      case "redo":
        act({ op: task });
        return;
      case "edit":
        if (doc && other) {
          tell(OTHER);
          return;
        }
        if (doc) {
          to(edit ? { tag: "read" } : { tag: "edit" });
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
          peeked ? stamp(doc.name, `-v${peeked.n}`) : doc.name,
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
          render(peeked?.text ?? doc.text, { images: doc.images, link: within(names, doc.name) }),
        );
        return;
      case "images":
        if (doc) {
          act({ op: "allow" });
        }
        return;
      case "prev":
      case "next": {
        const at = all.docs.findIndex((d) => d.id === all.front);
        const n = roam(task === "next" ? "ArrowRight" : "ArrowLeft", at, all.docs.length);
        const next = n === null ? undefined : all.docs[n];
        if (next) {
          show(next.id);
        }
        return;
      }
      case "close": {
        // One file waits in the spare; the one there before is gone for good.
        const gone = all.spare ? ` ${short(all.spare.name)} is gone for good.` : "";
        // An empty untitled file goes without a word: there is nothing to bring back.
        if (doc && !shift({ op: "close" }) && !idle(doc)) {
          say({ text: `Closed ${short(doc.name)}.${gone}`, undo: () => shift({ op: "back" }) });
        }
        return;
      }
      case "back":
        shift({ op: "back" });
        return;
      // The menu asks for the new name itself.
      case "rename":
        return;
      default:
        never(task);
    }
  }

  useListen("keydown", (e) => {
    // An open dialog or popover takes the keys for itself, Escape included.
    if (document.querySelector("dialog[open], :popover-open")) {
      return;
    }
    if (e.key === "Escape" && view.tag !== "read") {
      go({ tag: "read" });
      return;
    }
    const press = {
      key: e.key,
      mod: e.metaKey || e.ctrlKey || e.altKey,
      typing: typing(e.target),
    };
    const n = jump(press);
    const file = n === null ? undefined : all.docs[n];
    if (file) {
      e.preventDefault();
      show(file.id);
      return;
    }
    const task = action(press);
    if (!task) {
      return;
    }
    e.preventDefault();
    run(task);
  });

  useListen("paste", (e) => {
    if (typing(e.target)) {
      return;
    }
    e.preventDefault();
    paste(e.clipboardData?.getData("text/plain") ?? "");
  });

  useListen("dragover", (e) => {
    if (own(e)) {
      return;
    }
    e.preventDefault();
    drag(true);
  });

  useListen("dragleave", (e) => {
    if (!e.relatedTarget) {
      drag(false);
    }
  });

  useListen("drop", (e) => {
    drag(false);
    if (own(e)) {
      return;
    }
    e.preventDefault();
    const files = Array.from(e.dataTransfer?.files ?? [], (f) => ({ name: f.name, file: f }));
    if (files.length === 0) {
      paste(e.dataTransfer?.getData("text/plain") ?? "");
      return;
    }
    // Entries are read inside the event; the browser takes the items away after it.
    const entries = Array.from(e.dataTransfer?.items ?? []).flatMap((item) => {
      const entry = item.webkitGetAsEntry?.();
      return entry ? [entry] : [];
    });
    (entries.length > 0 ? walk(entries) : Promise.resolve(files)).then(take);
  });

  useListen("click", (e) => {
    const link = e.target instanceof Element ? e.target.closest<HTMLElement>("a[data-file]") : null;
    if (!link) {
      return;
    }
    e.preventDefault();
    const file = all.docs.find((d) => d.name === link.dataset.file);
    if (file) {
      show(file.id, link.dataset.hash ?? "");
    }
  });

  function page() {
    if (!ready) {
      return null;
    }
    if (doc && !other && view.tag === "edit") {
      return (
        <Edit
          key={doc.id}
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
      return <Page doc={null} names={names} open={() => run("open")} start={start} />;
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
        <Page doc={doc} names={names} open={() => run("open")} start={start} />
      </Margin>
    );
  }

  return (
    <div class={over ? "mt-app mt-over" : "mt-app"}>
      <header class="mt-bar">
        <span class="mt-pebble" aria-hidden="true" />
        <span class="mt-mark">mdtation</span>
        <nav class="mt-actions" aria-label="Document">
          {doc && !other && <Versions doc={doc} act={act} peek={(n) => to({ tag: "peek", n })} />}
          {doc && !other && (
            <button
              type="button"
              class="mt-chip mt-swap"
              onClick={() => run("edit")}
              aria-keyshortcuts="e"
            >
              <span aria-hidden={edit}>Edit</span>
              <span aria-hidden={!edit}>Done</span>
            </button>
          )}
          <Menu
            name={doc?.name ?? null}
            spare={all.spare?.name ?? null}
            pictures={!doc?.images && (info?.pictures ?? false)}
            undo={!other && at > 0}
            redo={!other && doc !== null && at < doc.versions.length - 1}
            run={run}
            rename={other ? null : rename}
          />
        </nav>
      </header>
      <Tabs docs={all.docs} front={all.front} pick={(id) => show(id)} add={start} />
      <input
        ref={picker}
        type="file"
        accept=".md,.markdown,.mdown,.mkd,.txt,text/*"
        multiple
        hidden
        onChange={(e) => {
          const list = Array.from(e.currentTarget.files ?? [], (f) => ({ name: f.name, file: f }));
          e.currentTarget.value = "";
          take(list);
        }}
      />
      {page()}
      <Bar note={note} say={say} />
      <Help dialog={help} />
    </div>
  );
}
