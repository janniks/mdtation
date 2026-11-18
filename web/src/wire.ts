import type { File } from "../../src/core/comment.ts";

export interface Version {
  n: number; // never reused
  at: number;
  by: string;
  name?: string; // set = checkpoint
  from?: number; // restored from this n
  began: number; // when its burst began
  text: string;
}

export interface Doc {
  id: string; // never changes, keys storage and events
  name: string; // a path with its extension, unique in the session
  text: string; // equals the text of version `head`
  file: File; // comments as made, never rebased: CommentStore.toJSON()
  spots: Record<string, { n: number; line: number }>; // origin of each top comment: version and 0-based line
  versions: Version[]; // oldest first
  head: number; // n of the version on screen
  kept: number; // n of the last agent version the person kept or reverted
  served?: string; // the text last served to the agent or copied for chat: the base of the next merge
  saved?: number; // seq at the last download or bundle
  images?: true; // remote images allowed for this document
  news: number; // agent versions and replies since this file was last in front
  auto?: true; // opened untitled and never renamed by hand: its name follows its first heading
}

export interface Session {
  v: 2;
  docs: Doc[]; // in the order added
  front: string; // id of the file on screen, "" when empty
  events: Event[];
  seq: number; // last event seq, one sequence for the session
  seen: number; // the one cursor: last acked seq, events at or below it are trimmed
  sent: number; // last seq delivered in a wait answer
  secret?: string; // set once Connect was pressed, never exported
  spare?: Doc; // the last closed file, with its versions, for "Bring back"
}

/** An event as one file's step makes it; `apply` stamps `seq` and `file` on it. */
export type Fact = { at: number; by: string; version: number } & (
  | {
      event: "comment";
      what: "new" | "edit" | "archive" | "restore";
      id: string;
      line: number;
      quote?: string;
      text: string;
      re?: string;
    }
  | { event: "write"; ranges: [number, number][] }
  | { event: "check"; name: string }
);

// file = the Doc's id, sent to the agent as its name; gone = the name it had when it was closed
export type Event = { seq: number; file: string; gone?: string } & Fact;

export type Op =
  | { op: "edit"; text: string } // a person typing
  | { op: "put"; text: string; base?: string } // a rewrite; with a base it is merged against the tip
  | { op: "serve" } // remember the head text as the base of the next merge
  | { op: "check"; name: string }
  | { op: "undo" }
  | { op: "redo" }
  | { op: "restore"; n: number }
  | { op: "add"; text: string; line?: number; re?: string; quote?: string }
  | { op: "amend"; id: string; text: string }
  | { op: "archive"; id: string }
  | { op: "revive"; id: string }
  | { op: "keep"; n: number } // the banner's Keep
  | { op: "allow" } // load remote images
  | { op: "ack"; seq: number }
  | { op: "open"; name: string; text: string } // adds a file, Fault(409) past 20
  | { op: "close" }
  | { op: "rename"; name: string }
  | { op: "front" }
  | { op: "back" }; // brings the last closed file back

/** The ops that only move through a file's versions. */
export type Move = Extract<
  Op,
  { op: "edit" | "put" | "check" | "undo" | "redo" | "restore" | "keep" }
>;

export interface Ctx {
  now: number;
  by: string;
  agent: boolean;
  id: () => string;
}

export interface Out {
  all: Session;
  events: Event[];
  reply?: unknown;
}

/** What a per-file function returns. */
export interface Step {
  doc: Doc;
  events: Fact[];
  reply?: unknown;
}

// Said in a tab that found the session open in another.
export const OTHER = "Already open in another tab.";

// No parameter property: erasableSyntaxOnly.
export class Fault extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function never(x: never): never {
  throw new Error(`unexpected: ${JSON.stringify(x)}`);
}
