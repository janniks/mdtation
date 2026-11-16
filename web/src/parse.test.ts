import { test } from "node:test";
import assert from "node:assert/strict";
import { record } from "./parse.ts";
import { Fault, type Doc, type Session } from "./wire.ts";

const doc: Doc = {
  id: "f1",
  name: "plan.md",
  text: "# Plan B",
  file: { comments: [], marks: [] },
  spots: { c1: { n: 1, line: 0 } },
  versions: [
    { n: 1, at: 10, by: "you", began: 10, text: "# Plan", name: "pasted" },
    { n: 3, at: 20, by: "agent", began: 20, text: "# Plan B", from: 1 },
  ],
  head: 3,
  kept: 1,
  news: 0,
};

const session: Session = {
  v: 2,
  docs: [doc],
  front: "f1",
  events: [
    { seq: 1, at: 20, by: "agent", file: "f1", version: 3, event: "write", ranges: [[1, 1]] },
    { seq: 2, at: 21, by: "you", file: "f1", version: 3, event: "check", name: "ok" },
  ],
  seq: 2,
  seen: 0,
  sent: 0,
};

const good: [string, unknown][] = [
  ["a full session", session],
  ["an empty session", { v: 2, docs: [], front: "", events: [], seq: 0, seen: 0, sent: 0 }],
  [
    "a file that allows images and was served",
    { ...session, docs: [{ ...doc, images: true, served: "x", saved: 2 }] },
  ],
];

for (const [label, input] of good) {
  test(`${label} comes back as an equal session`, () => {
    assert.deepEqual(record(input), input);
  });
}

test("unknown fields are dropped, also the file id a stored version row carries", () => {
  const rows = doc.versions.map((v) => ({ ...v, id: "f1" }));
  assert.deepEqual(record({ ...session, extra: 1, docs: [{ ...doc, versions: rows }] }), session);
});

const swap = (patch: Record<string, unknown>) => ({ ...session, docs: [{ ...doc, ...patch }] });

const bad: [string, unknown, string][] = [
  ["not an object", "text", "record"],
  ["null", null, "record"],
  ["an unknown version", { ...session, v: 1 }, "v"],
  ["a missing seq", { ...session, seq: undefined }, "seq"],
  ["docs that are not a list", { ...session, docs: {} }, "docs"],
  ["a file with a numeric name", swap({ name: 3 }), "name"],
  ["a head that names a missing version", swap({ head: 2 }), "head"],
  ["a text that is not the head's", swap({ text: "other" }), "text"],
  ["versions out of order", swap({ versions: doc.versions.toReversed(), head: 3 }), "versions"],
  ["a version without text", swap({ versions: [{ n: 3, at: 1, by: "a", began: 1 }] }), "text"],
  ["images set to false", swap({ images: false }), "images"],
  ["a spot without a line", swap({ spots: { c1: { n: 1 } } }), "line"],
  ["a fractional head", swap({ head: 2.5 }), "head"],
  ["a version numbered 0", swap({ versions: [{ ...doc.versions[0], n: 0 }], head: 0 }), "n"],
  ["a text over the size limit", swap({ text: "x".repeat(1_000_001) }), "text"],
  ["two files with one id", { ...session, docs: [doc, { ...doc, name: "b.md" }] }, "ids"],
  ["two files with one name", { ...session, docs: [doc, { ...doc, id: "f2" }] }, "names"],
  [
    "more than twenty files",
    {
      ...session,
      docs: Array.from({ length: 21 }, (_, i) => ({ ...doc, id: `f${i}`, name: `${i}.md` })),
    },
    "docs",
  ],
  ["a front that names no file", { ...session, front: "f9" }, "front"],
  ["a seq below an event's", { ...session, seq: 1 }, "seq"],
  [
    "an event of an unknown kind",
    { ...session, events: [{ ...session.events[0], event: "x" }] },
    "event",
  ],
  [
    "a write event with bad ranges",
    { ...session, events: [{ ...session.events[0], ranges: [[1]] }] },
    "ranges",
  ],
];

for (const [label, input, field] of bad) {
  test(`a record with ${label} is a 400 fault naming ${field}`, () => {
    const out = record(input);
    assert.ok(out instanceof Fault);
    assert.equal(out.status, 400);
    assert.match(out.message, new RegExp(`\\b${field}\\b`));
  });
}
