import { useEffect, useRef, useState } from "preact/hooks";
import { blank } from "./apply.ts";
import { load, save } from "./db.ts";
import { hold, saver, type Saver } from "./saver.ts";
import { Fault, type Session } from "./wire.ts";

// `owner` is false in a tab that found the session open in another: it shows, and never writes.
type Boot = { tag: "loading" } | { tag: "ready"; all: Session; owner: boolean };

// A change is written at most this long after it is made.
const SAVE_MS = 400;

export const OTHER = "Already open in another tab.";

const timer = {
  set: (fn: () => void, ms: number) => window.setTimeout(fn, ms),
  clear: (key: number) => window.clearTimeout(key),
};

/**
 * The session: loaded once, written by the tab that holds the lock, and flushed when the page goes.
 * After a failed load nothing is written, so what is stored stays for the next reload.
 */
export function useSession(tell: (text: string | null) => void) {
  const [boot, set] = useState<Boot>({ tag: "loading" });
  // The newest session, ahead of the render, so two edits in one frame both land.
  const live = useRef<Session>(blank);
  const store = useRef<Saver<Session> | null>(null);

  useEffect(() => {
    Promise.all([load(), hold(navigator.locks)]).then(([out, mine]) => {
      const lost = out instanceof Fault || !out ? [] : out.lost;
      tell(
        [
          out instanceof Fault
            ? `Could not restore the last session, so nothing is saved until you reload. ${out.message}`
            : "",
          lost.length > 0
            ? `Could not restore ${lost.length === 1 ? "one file" : `${lost.length} files`}, so it is left out. ${lost[0]}`
            : "",
          mine ? "" : OTHER,
        ]
          .filter(Boolean)
          .join(" ") || null,
      );
      const base = out instanceof Fault ? null : (out?.all ?? null);
      // A paste can land while storage is still loading; it wins.
      const next = live.current !== blank ? live.current : (base ?? blank);
      live.current = next;
      store.current =
        mine && !(out instanceof Fault)
          ? saver(
              save,
              (err) => tell(`Shown but not saved, a reload will lose it. ${err.message}`),
              base,
              timer,
              SAVE_MS,
            )
          : null;
      if (next !== (base ?? blank)) {
        store.current?.change(next);
      }
      set({ tag: "ready", all: next, owner: mine });
    });
    const onhide = () => document.visibilityState === "hidden" && store.current?.flush();
    const ongo = () => store.current?.flush();
    const onleave = (e: BeforeUnloadEvent) => {
      if (store.current?.dirty()) {
        store.current.flush();
        e.preventDefault();
      }
    };
    document.addEventListener("visibilitychange", onhide);
    window.addEventListener("pagehide", ongo);
    window.addEventListener("beforeunload", onleave);
    return () => {
      document.removeEventListener("visibilitychange", onhide);
      window.removeEventListener("pagehide", ongo);
      window.removeEventListener("beforeunload", onleave);
    };
  }, []);

  const all = boot.tag === "ready" ? boot.all : blank;
  // Found open in another tab: this one shows the session and never writes.
  const other = boot.tag === "ready" && !boot.owner;

  function commit(next: Session) {
    live.current = next;
    set({ tag: "ready", all: next, owner: !other });
    store.current?.change(next);
  }

  return { ready: boot.tag === "ready", all, other, live, commit };
}
