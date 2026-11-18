export type Action =
  | "down"
  | "up"
  | "open"
  | "new"
  | "edit"
  | "save"
  | "print"
  | "images"
  | "help"
  | "prev"
  | "next"
  | "rename"
  | "close"
  | "back"
  | "undo"
  | "redo";

export interface Press {
  key: string;
  mod: boolean;
  typing: boolean;
}

export interface Key {
  key: string;
  act: Action;
  label: string;
}

/** Whether the platform names its command key Cmd. */
export const mac = /Mac|iPhone|iPad/.test(navigator.userAgent);

export const keys: Key[] = [
  { key: "j", act: "down", label: "Scroll down" },
  { key: "k", act: "up", label: "Scroll up" },
  { key: "e", act: "edit", label: "Edit" },
  { key: "n", act: "new", label: "New file" },
  { key: "o", act: "open", label: "Open a file" },
  // Beside `j` and `k`, and typed without Alt on every Latin layout; `[` and `]` step through comments.
  { key: "h", act: "prev", label: "Previous file" },
  { key: "l", act: "next", label: "Next file" },
  { key: "s", act: "save", label: "Download markdown" },
  { key: "p", act: "print", label: "Download PDF" },
  { key: "?", act: "help", label: "Keys" },
];

export function action(press: Press): Action | null {
  if (press.mod || press.typing) {
    return null;
  }
  return keys.find((k) => k.key === press.key)?.act ?? null;
}

/** The 0-based file that `1` to `9` jump to, or null. */
export function jump(press: Press): number | null {
  if (press.mod || press.typing || !/^[1-9]$/.test(press.key)) {
    return null;
  }
  return Number(press.key) - 1;
}

/** Whether a key press lands in a field, where keys type rather than act. */
export function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}
