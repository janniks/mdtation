import type { Ref } from "preact";
import type { Comment } from "../../src/core/comment.ts";
import { mac } from "./keys.ts";
import { NOTE } from "./threads.ts";

/** What the card is for: a new comment, a reply in a thread, or a change to one comment. */
export type Use = "new" | "thread" | "edit";

interface Props {
  card: Ref<HTMLElement>;
  field: Ref<HTMLTextAreaElement>;
  use: Use;
  // 0-based.
  line: number;
  changed: boolean;
  status: string | null;
  quote: string | undefined;
  entries: Comment[];
  // Agent replies that have not glowed yet.
  fresh: Set<string>;
  draft: string;
  // Null in a tab that only shows the document; the card then has no form.
  write: ((text: string) => void) | null;
  send: () => void;
  edit: (id: string) => void;
  archive: (() => void) | null;
  glowed: (id: string) => void;
  press: (e: KeyboardEvent) => void;
  at: { top: number; left: number; width: number };
}

const verbs = { new: "Comment", thread: "Reply", edit: "Save" };

/** One thread or one new comment, under its block. Holds no state. */
export function Card(p: Props) {
  return (
    <section
      ref={p.card}
      class="mt-card"
      style={{ top: `${p.at.top}px`, left: `${p.at.left}px`, width: `${p.at.width}px` }}
      role="dialog"
      aria-label={`comment, Ln ${p.line + 1}`}
      tabIndex={-1}
      onKeyDown={p.press}
    >
      <header class="mt-head">
        <span class={p.changed ? "mt-changed" : undefined}>
          comment, Ln {p.line + 1}
          {p.changed ? ", line changed" : ""}
        </span>
        {p.status && <span>{p.status}</span>}
      </header>
      {p.changed && p.quote && <blockquote class="mt-quote">{p.quote}</blockquote>}
      {p.entries.length > 0 && (
        <ol class="mt-entries">
          {p.entries.map((c) => (
            <Entry
              key={c.id}
              c={c}
              glow={p.fresh.has(c.id)}
              edit={p.write && c.author === undefined && p.use === "thread" ? p.edit : null}
              glowed={p.glowed}
            />
          ))}
        </ol>
      )}
      <Form {...p} />
    </section>
  );
}

interface Line {
  c: Comment;
  glow: boolean;
  edit: ((id: string) => void) | null;
  glowed: (id: string) => void;
}

function Entry({ c, glow, edit, glowed }: Line) {
  const tone = c.agent ? "mt-agent" : undefined;
  return (
    <li class={glow ? "mt-agent mt-fresh" : tone} onAnimationEnd={() => glowed(c.id)}>
      <span class="mt-who">
        {c.author ?? "you"}
        {edit && (
          <button type="button" class="mt-link" onClick={() => edit(c.id)}>
            Edit
          </button>
        )}
      </span>
      <p>{c.text}</p>
    </li>
  );
}

function Form({ field, use, draft, write, send, archive }: Props) {
  if (!write) {
    return (
      <footer class="mt-foot">
        <span class="mt-hint">
          Read only in this tab, <kbd>Esc</kbd> close
        </span>
      </footer>
    );
  }
  return (
    <form
      class="mt-reply"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <textarea
        ref={field}
        value={draft}
        onInput={(e) => write(e.currentTarget.value)}
        rows={3}
        maxLength={NOTE}
        aria-label={verbs[use]}
        placeholder={verbs[use]}
      />
      <footer class="mt-foot">
        <span class="mt-hint">
          <kbd>{mac ? "Cmd+Enter" : "Ctrl+Enter"}</kbd> send, <kbd>Esc</kbd> close
        </span>
        {archive && (
          <button type="button" class="mt-link" onClick={archive}>
            Archive
          </button>
        )}
        <button type="submit" class="mt-chip" disabled={!draft.trim()}>
          {verbs[use]}
        </button>
      </footer>
    </form>
  );
}
