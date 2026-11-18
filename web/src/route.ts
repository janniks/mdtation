import { useState } from "preact/hooks";
import { useListen } from "./listen.ts";

/** What the page shows, kept in the URL hash. */
export type Mode = { tag: "read" } | { tag: "edit" } | { tag: "peek"; n: number };

export function mode(hash: string): Mode {
  if (hash === "#edit") {
    return { tag: "edit" };
  }
  const peek = /^#v(\d+)$/.exec(hash);
  return peek ? { tag: "peek", n: Number(peek[1]) } : { tag: "read" };
}

/** The hash for `next`, without its `#`; empty for reading. */
export function hash(next: Mode): string {
  return next.tag === "read" ? "" : next.tag === "edit" ? "edit" : `v${next.n}`;
}

export function go(next: Mode) {
  location.hash = hash(next);
}

/** The page's address showing `next`, for a history entry put in place without a hashchange. */
function url(next: Mode): string {
  const tail = hash(next);
  return `${location.pathname}${location.search}${tail ? `#${tail}` : ""}`;
}

/**
 * The view in the URL hash.
 * Leaving the read view waits on `held`, whether a key, a click or the browser's Back and Forward asks.
 */
export function useRoute(held: () => boolean) {
  const [view, route] = useState<Mode>(mode(location.hash));

  useListen("hashchange", () => {
    const next = mode(location.hash);
    if (next.tag !== "read" && held()) {
      history.replaceState(null, "", url(view));
      return;
    }
    route(next);
  });

  /** Changes the view, unless a typed comment holds the read view. */
  function to(next: Mode) {
    if (next.tag !== "read" && held()) {
      return;
    }
    go(next);
  }

  /** Back to reading in place of a peek, so the browser's Back does not peek at another file's version. */
  function unpeek() {
    if (view.tag === "peek") {
      history.replaceState(null, "", url({ tag: "read" }));
      route({ tag: "read" });
    }
  }

  return { view, to, unpeek };
}
