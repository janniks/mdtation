/** One open file: everything the shell shows for it, kept while another tab is in front. */
import type { CommentStore } from "../core/comment.ts";
import type { Document } from "../core/document.ts";
import { createViewport, type Viewport } from "../core/viewport.ts";

export interface Tab {
  /** Absolute path as typed (`resolve`), the key of the comment store; "" for a page without a file. */
  readonly file: string;
  doc: Document;
  store: CommentStore;
  view: Viewport;
  /** Caret row inside the cursor line's block (wrap rows, then inline note rows). */
  seg: number;
  /** Screen row the caret was drawn on; unset after a jump, so the next draw fits strictly. */
  row?: number;
  dirty: boolean;
  /** The markdown changed on disk while an overlay was open or edits were unsaved; applied on close or `File > Reload`. */
  stale: boolean;
  /** Changed on disk while in the back; the strip's mark. */
  news: boolean;
  /** The file was gone at the last look; said once. */
  gone: boolean;
  /** When it was last in front, as a rising number; the opener's order. */
  used: number;
  /** The highlight: its query, and the current hit once a jump landed on one. */
  find?: { query: string; line?: number; at?: number };
  /** What just changed on disk (lines, comment ids) and when; it glows, then fades. */
  glow?: { lines: ReadonlySet<number>; ids: ReadonlySet<string>; at: number };
  /** Comments from elsewhere the reader has not had on screen yet; the toasts count them. */
  unseen: Set<string>;
  /** Stops for the disk watchers (comments json, markdown). */
  stops: (() => void)[];
  /** Comment id per rendered inline note row, keyed by line; refreshed by `lay()`. */
  ids: Map<number, string[]>;
  /** Where and when the body was last clicked, for `again()`. */
  tap: { at: number; line: number; seg: number };
  /** Plain rendered text per line for `hits`, and what it was rendered for. */
  plain?: { doc: Document; key: string; text: string[] };
}

/** A tab for `file` with nothing drawn yet; the shell fits its view when it comes to the front. */
export function make(file: string, doc: Document, store: CommentStore): Tab {
  return {
    file,
    doc,
    store: store.rebase(doc),
    view: createViewport(0, 0, 0, 0),
    seg: 0,
    dirty: false,
    stale: false,
    news: false,
    gone: false,
    used: 0,
    unseen: new Set(),
    stops: [],
    ids: new Map(),
    tap: { at: 0, line: -1, seg: -1 },
  };
}
