import { useEffect } from "preact/hooks";
import { sentence } from "./links.ts";

/** A quiet line at the foot of the page, with one way to take back what it reports. */
export interface Note {
  text: string;
  undo?: () => void;
}

// How long a note with an undo stays.
const UNDO_MS = 6000;

interface Props {
  note: Note | null;
  say: (next: Note | null | ((now: Note | null) => Note | null)) => void;
}

export function Bar({ note, say }: Props) {
  useEffect(() => {
    if (!note?.undo) {
      return;
    }
    const key = window.setTimeout(() => say((now) => (now === note ? null : now)), UNDO_MS);
    return () => window.clearTimeout(key);
  }, [note]);

  if (!note) {
    return null;
  }
  return (
    <div class="mt-note" role="alert">
      <span>{sentence(note.text)}</span>
      <button
        type="button"
        class="mt-chip"
        onClick={() => {
          // Cleared first, so a fault the undo meets stays in view.
          say(null);
          note.undo?.();
        }}
      >
        {note.undo ? "Undo" : "Close"}
      </button>
    </div>
  );
}
