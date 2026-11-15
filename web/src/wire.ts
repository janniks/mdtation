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
  v: 1;
  name: string;
  text: string; // equals the text of version `head`
  file: File; // comments as made, never rebased: CommentStore.toJSON()
  spots: Record<string, { n: number; line: number }>; // origin of each top comment: version and 0-based line
  versions: Version[]; // oldest first
  head: number; // n of the version on screen
  kept: number; // n of the last agent version the person kept or reverted
  events: Event[];
  seq: number; // last event seq
  seen: number; // the one cursor: last acked seq, events at or below it are trimmed
  sent: number; // last seq delivered in a wait answer
  saved?: number; // seq at the last download or bundle
  images?: true; // remote images allowed for this document
  secret?: string; // set once Connect was pressed, never exported
}

/** The part of a Doc that phase 1 stores; phase 2 grows the record into a full Doc. */
export type Sheet = Pick<Doc, "v" | "name" | "text" | "images">;

export type Event = { seq: number; at: number; by: string; version: number } & (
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

export type Op =
  | { op: "edit"; text: string }
  | { op: "put"; text: string; base?: number }
  | { op: "check"; name: string }
  | { op: "undo" }
  | { op: "redo" }
  | { op: "restore"; n: number }
  | { op: "add"; text: string; line?: number; re?: string; quote?: string }
  | { op: "amend"; id: string; text: string }
  | { op: "archive"; id: string }
  | { op: "revive"; id: string }
  | { op: "keep"; n: number }
  | { op: "allow" }
  | { op: "ack"; seq: number };

export interface Ctx {
  now: number;
  by: string;
  agent: boolean;
  id: () => string;
}

export interface Out {
  doc: Doc;
  events: Event[];
  reply?: unknown;
}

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
