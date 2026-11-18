import { useLayoutEffect, useRef } from "preact/hooks";
import { apply, FILES, LIMIT } from "./apply.ts";
import { admit, choose, fresh, texts, type Found, type Picked } from "./drop.ts";
import { named } from "./render.ts";
import { go } from "./route.ts";
import { Fault, OTHER, type Ctx, type Op, type Session } from "./wire.ts";

interface Deps {
  live: { current: Session };
  other: boolean;
  ctx: () => Ctx;
  commit: (next: Session) => void;
  act: (op: Op) => Fault | null;
  held: () => boolean;
  tell: (text: string | null) => void;
  // Back to reading in place of a peek.
  unpeek: () => void;
}

export const DRAFT = "Finish your comment first.";

/** Scrolls the page to the heading with this slug; false when there is none. */
function seek(hash: string): boolean {
  const el = hash ? document.querySelector(`.mt-doc [data-slug="${CSS.escape(hash)}"]`) : null;
  el?.scrollIntoView({ block: "start" });
  return el !== null;
}

/** The files of the session: which is in front, where each was scrolled to, and files coming in. */
export function useFiles({ live, other, ctx, commit, act, held, tell, unpeek }: Deps) {
  // Where each file was scrolled to, while this tab is open; not stored.
  const places = useRef(new Map<string, number>());
  // A file just brought to the front, and the heading to show in it.
  const aim = useRef<{ id: string; hash: string } | null>(null);
  const front = live.current.front;

  useLayoutEffect(() => {
    const to = aim.current;
    if (!to || to.id !== front) {
      return;
    }
    aim.current = null;
    if (!seek(to.hash)) {
      window.scrollTo(0, places.current.get(to.id) ?? 0);
    }
  }, [front]);

  /** Brings file `id` to the front, at heading `hash` or where it was left. */
  function show(id: string, hash = "") {
    if (id === live.current.front) {
      seek(hash);
      return;
    }
    if (held()) {
      return;
    }
    // Only the front moves, so a tab that only shows the session may switch too; it never stores it.
    const out = apply(live.current, id, { op: "front" }, ctx());
    if (out instanceof Fault) {
      tell(out.message);
      return;
    }
    places.current.set(live.current.front, window.scrollY);
    aim.current = { id, hash };
    unpeek();
    commit(out.all);
  }

  /** A file op that moves the front (close, back): the new front opens where it was left. */
  function shift(op: Op): Fault | null {
    if (held()) {
      return new Fault(409, DRAFT);
    }
    const from = live.current.front;
    const err = act(op);
    if (err) {
      return err;
    }
    places.current.set(from, window.scrollY);
    aim.current = { id: live.current.front, hash: "" };
    unpeek();
    return null;
  }

  function rename(name: string): Fault | null {
    const out = apply(live.current, live.current.front, { op: "rename", name }, ctx());
    if (out instanceof Fault) {
      return out;
    }
    commit(out.all);
    return null;
  }

  /** Opens files, each through `apply`; the first one comes to the front. */
  function land(found: Found[], notes: string[]) {
    const before = live.current;
    const out = admit(before, found, ctx());
    tell([...notes, ...out.notes].join(" ") || null);
    if (out.all === before) {
      return;
    }
    places.current.set(before.front, window.scrollY);
    aim.current = { id: out.all.front, hash: "" };
    go({ tag: "read" });
    commit(out.all);
    navigator.storage?.persist().catch(() => tell("Your browser may clear this document later."));
  }

  /** A new empty file in front, open in the editor. */
  function start() {
    if (held()) {
      return;
    }
    const before = live.current;
    const out = fresh(before, ctx(), other);
    if (out instanceof Fault) {
      tell(out.message);
      return;
    }
    places.current.set(before.front, window.scrollY);
    aim.current = { id: out.all.front, hash: "" };
    commit(out.all);
    go({ tag: "edit" });
  }

  async function take(list: Picked[]) {
    if (other) {
      tell(OTHER);
      return;
    }
    if (held()) {
      return;
    }
    const picked = choose(list, FILES - live.current.docs.length);
    const found = await texts(picked.take);
    land(found.found, [...picked.notes, ...found.notes]);
  }

  function paste(text: string) {
    if (!text.trim()) {
      tell("Nothing to paste.");
      return;
    }
    if (text.length > LIMIT) {
      tell(`That is ${Math.ceil(text.length / 1000)} kB. The limit is ${LIMIT / 1000} kB.`);
      return;
    }
    if (other) {
      tell(OTHER);
      return;
    }
    if (held()) {
      return;
    }
    land([{ name: named(text), text }], []);
  }

  return { show, shift, rename, take, paste, start };
}
