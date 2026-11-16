import { useEffect, useRef, useState } from "preact/hooks";
import { diff } from "./diff.ts";
import type { Doc, Op, Version } from "./wire.ts";
import "./versions.css";

function when(at: number): string {
  const day = new Date(at).toDateString() === new Date().toDateString();
  return new Date(at).toLocaleString(
    [],
    day ? { timeStyle: "short" } : { dateStyle: "medium", timeStyle: "short" },
  );
}

export function label(v: Version): string {
  return v.name ?? (v.from === undefined ? `Version ${v.n}` : `Version ${v.n} from ${v.from}`);
}

interface Props {
  doc: Doc;
  act: (op: Op) => void;
  peek: (n: number) => void;
}

/** The picker, top right: undo and redo, every version newest first, and a name for the one on screen. */
export function Versions({ doc, act, peek }: Props) {
  const pop = useRef<HTMLDivElement>(null);
  const [name, type] = useState("");
  const at = doc.versions.findIndex((v) => v.n === doc.head);

  function pick(n: number) {
    pop.current?.hidePopover();
    peek(n);
  }

  function check(e: Event) {
    e.preventDefault();
    act({ op: "check", name });
    type("");
  }

  return (
    <>
      <button type="button" class="mt-chip" popovertarget="mt-versions" aria-label="Versions">
        Versions
      </button>
      <div ref={pop} id="mt-versions" class="mt-versions" popover="auto">
        <div class="mt-walk">
          <button
            type="button"
            class="mt-chip"
            disabled={at <= 0}
            onClick={() => act({ op: "undo" })}
          >
            Undo
          </button>
          <button
            type="button"
            class="mt-chip"
            disabled={at === doc.versions.length - 1}
            onClick={() => act({ op: "redo" })}
          >
            Redo
          </button>
        </div>
        <ol class="mt-list">
          {doc.versions.toReversed().map((v) => (
            <li key={v.n}>
              <button
                type="button"
                class={v.name === undefined ? "mt-row" : "mt-row mt-named"}
                aria-current={v.n === doc.head ? "true" : undefined}
                onClick={() => pick(v.n)}
              >
                <span>{label(v)}</span>
                <span class="mt-when">
                  {v.by}, {when(v.at)}
                </span>
              </button>
            </li>
          ))}
        </ol>
        <form class="mt-check" onSubmit={check}>
          <input
            value={name}
            onInput={(e) => type(e.currentTarget.value)}
            placeholder="Name this version"
            aria-label="Checkpoint name"
            maxLength={80}
          />
          <button type="submit" class="mt-chip" disabled={!name.trim()}>
            Save
          </button>
        </form>
      </div>
    </>
  );
}

/** One version against the text on screen, deletions included; it changes nothing. Escape leaves it. */
export function Peek({
  doc,
  n,
  act,
  close,
}: {
  doc: Doc;
  n: number;
  act: (op: Op) => void;
  close: () => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), [n]);
  const v = doc.versions.find((x) => x.n === n);
  if (!v) {
    return null;
  }
  const hunks = diff(v.text, doc.text);
  return (
    <main class="mt-doc mt-peek">
      <header class="mt-peek-bar">
        <h1 ref={title} tabIndex={-1}>
          Since {label(v)}
        </h1>
        <button
          type="button"
          class="mt-chip"
          onClick={() => {
            act({ op: "restore", n });
            close();
          }}
        >
          Restore
        </button>
      </header>
      {hunks.length === 0 && <p class="mt-same">Same as the text on screen.</p>}
      {hunks.map((h) => (
        <section key={h.at} class="mt-hunk" aria-label={`Line ${h.at + 1}`}>
          <span class="mt-at">Line {h.at + 1}</span>
          {h.gone.map((line, i) => (
            <del key={`g${i}`}>{line || " "}</del>
          ))}
          {h.came.map((line, i) => (
            <ins key={`c${i}`}>{line || " "}</ins>
          ))}
        </section>
      ))}
    </main>
  );
}
