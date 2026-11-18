import { useRef, useState } from "preact/hooks";
import { keys, type Action } from "./keys.ts";
import type { Fault } from "./wire.ts";

interface Item {
  act: Action;
  label: string;
  shown: boolean;
}

interface Props {
  // The name of the file in front, null when there is none.
  name: string | null;
  // The name of the last closed file, null when there is none.
  spare: string | null;
  pictures: boolean;
  // Whether there is a step to take back, and one to take again.
  undo: boolean;
  redo: boolean;
  run: (act: Action) => void;
  // Null in a tab that only shows the session.
  rename: ((name: string) => Fault | null) | null;
}

export function Menu({ name, spare, pictures, undo, redo, run, rename }: Props) {
  const menu = useRef<HTMLDivElement>(null);
  const ask = useRef<HTMLDialogElement>(null);
  const [draft, type] = useState("");
  const [error, fail] = useState("");
  const open = name !== null;
  const items: Item[] = [
    { act: "new", label: "New file", shown: rename !== null },
    { act: "open", label: "Open a file", shown: true },
    { act: "undo", label: "Undo", shown: undo },
    { act: "redo", label: "Redo", shown: redo },
    { act: "rename", label: "Rename", shown: open && rename !== null },
    { act: "close", label: "Close file", shown: open && rename !== null },
    { act: "back", label: `Bring back ${spare}`, shown: spare !== null && rename !== null },
    { act: "save", label: "Download markdown", shown: open },
    { act: "print", label: "Download PDF", shown: open },
    { act: "images", label: "Load images", shown: open && pictures },
    { act: "help", label: "Keys", shown: true },
  ];

  function pick(act: Action) {
    menu.current?.hidePopover();
    if (act === "rename") {
      type(name ?? "");
      fail("");
      ask.current?.showModal();
      return;
    }
    run(act);
  }

  function submit(e: Event) {
    e.preventDefault();
    const err = rename?.(draft.trim()) ?? null;
    if (err) {
      fail(err.message);
      return;
    }
    ask.current?.close();
  }

  return (
    <>
      <button type="button" class="mt-chip" popovertarget="mt-menu" aria-label="More actions">
        More
      </button>
      <div ref={menu} id="mt-menu" class="mt-menu" popover="auto">
        {items
          .filter((item) => item.shown)
          .map((item) => (
            <button key={item.act} type="button" onClick={() => pick(item.act)}>
              <span class="mt-label">{item.label}</span>
              <kbd>{keys.find((k) => k.act === item.act)?.key}</kbd>
            </button>
          ))}
      </div>
      <dialog ref={ask} class="mt-help mt-rename" aria-label="Rename file">
        <form onSubmit={submit}>
          <input
            value={draft}
            onInput={(e) => type(e.currentTarget.value)}
            aria-label="File name"
            aria-describedby="mt-rename-error"
            maxLength={200}
            autofocus
          />
          <p id="mt-rename-error" class="mt-error" role="status">
            {error}
          </p>
          <div class="mt-row-end">
            <button type="button" class="mt-chip" onClick={() => ask.current?.close()}>
              Cancel
            </button>
            <button type="submit" class="mt-chip" disabled={!draft.trim()}>
              Rename
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
