import type { Ref } from "preact";
import { keys, mac } from "./keys.ts";

// Every key the page knows: the actions in `keys`, the comment keys `Margin` handles, and the rest.
const rows: [string, string][] = [
  ...keys.map((k): [string, string] => [k.key, k.label]),
  ["c", "Comment"],
  ["[", "Previous comment"],
  ["]", "Next comment"],
  ["1 to 9", "Go to that file"],
  ["Esc", "Close"],
  [mac ? "Cmd+V" : "Ctrl+V", "Paste markdown"],
];

/** The keyboard shortcuts, in a dialog that closes on Esc or a click outside. */
export function Help({ dialog }: { dialog: Ref<HTMLDialogElement> }) {
  return (
    <dialog ref={dialog} class="mt-help mt-keys" aria-labelledby="mt-keys" closedby="any">
      <h2 id="mt-keys">Keys</h2>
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
    </dialog>
  );
}
