export type Action = "down" | "up" | "open" | "edit" | "save" | "print" | "images" | "help";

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

export const keys: Key[] = [
  { key: "j", act: "down", label: "Scroll down" },
  { key: "k", act: "up", label: "Scroll up" },
  { key: "e", act: "edit", label: "Edit the page" },
  { key: "o", act: "open", label: "Open a file" },
  { key: "s", act: "save", label: "Download markdown" },
  { key: "p", act: "print", label: "Download PDF" },
  { key: "?", act: "help", label: "Show these keys" },
];

export function action(press: Press): Action | null {
  if (press.mod || press.typing) {
    return null;
  }
  return keys.find((k) => k.key === press.key)?.act ?? null;
}
