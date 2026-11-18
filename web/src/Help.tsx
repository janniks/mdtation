import type { Ref } from "preact";
import { keys, mac } from "./keys.ts";

// Every key the page knows: the actions in `keys`, the comment keys `Margin` handles, and the rest.
const rows: [string, string][] = [
  ...keys.map((k): [string, string] => [k.key, k.label]),
  ["c", "Comment on the selection or the line"],
  ["[", "Previous comment"],
  ["]", "Next comment"],
  ["1 to 9", "Go to that file"],
  ["Esc", "Close a comment, or back to reading"],
  [mac ? "Cmd+V" : "Ctrl+V", "Paste markdown"],
];

/** The keyboard shortcuts, in a dialog. */
export function Help({ dialog }: { dialog: Ref<HTMLDialogElement> }) {
  return (
    <dialog ref={dialog} class="mt-help" aria-label="Keyboard shortcuts">
      <dl>
        {rows.map(([key, label]) => (
          <div key={key}>
            <dt>
              <kbd>{key}</kbd>
            </dt>
            <dd>{label}</dd>
          </div>
        ))}
      </dl>
      <button
        type="button"
        class="mt-chip"
        onClick={(e) => e.currentTarget.closest("dialog")?.close()}
        autofocus
      >
        Close
      </button>
    </dialog>
  );
}
