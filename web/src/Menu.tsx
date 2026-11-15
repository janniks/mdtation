import { useRef } from "preact/hooks";
import { keys, type Action } from "./keys.ts";

interface Item {
  act: Action;
  label: string;
  shown: boolean;
}

export function Menu({
  open,
  pictures,
  run,
}: {
  open: boolean;
  pictures: boolean;
  run: (act: Action) => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const items: Item[] = [
    { act: "open", label: "Open file", shown: true },
    { act: "save", label: "Download markdown", shown: open },
    { act: "print", label: "Download PDF", shown: open },
    { act: "images", label: "Load images", shown: open && pictures },
    { act: "help", label: "Keyboard shortcuts", shown: true },
  ];

  function pick(act: Action) {
    menu.current?.hidePopover();
    run(act);
  }

  return (
    <nav class="mt-actions" aria-label="Document">
      {open && (
        <button type="button" class="mt-chip" onClick={() => run("print")} aria-keyshortcuts="p">
          PDF
        </button>
      )}
      <button type="button" class="mt-chip" popovertarget="mt-menu" aria-label="More actions">
        More
      </button>
      <div ref={menu} id="mt-menu" class="mt-menu" popover="auto">
        {items
          .filter((item) => item.shown)
          .map((item) => (
            <button key={item.act} type="button" onClick={() => pick(item.act)}>
              {item.label}
              <kbd>{keys.find((k) => k.act === item.act)?.key}</kbd>
            </button>
          ))}
      </div>
    </nav>
  );
}
