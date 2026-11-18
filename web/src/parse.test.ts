import { test } from "node:test";
import assert from "node:assert/strict";
import { apply, blank } from "./apply.ts";
import { record } from "./parse.ts";
import { Fault, type Ctx, type Doc, type Op, type Session } from "./wire.ts";

const doc: Doc = {
  id: "f1",
  name: "plan.md",
  text: "# Plan B",
  file: {
    comments: [
      {
        id: "c1",
        anchor: { kind: "heading", slug: ["plan"] },
        text: "name it",
        createdAt: 15,
        quote: "Plan",
      },
      {
        id: "c2",
        anchor: { kind: "heading", slug: ["plan"] },
        text: "Plan B, then",
        createdAt: 18,
        author: "agent",
        agent: true,
        re: "c1",
        archivedAt: 30,
      },
    ],
    marks: [],
  },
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
    {
      seq: 3,
      at: 22,
      by: "you",
      file: "f1",
      version: 3,
      event: "comment",
      what: "edit",
      id: "c1",
      line: 1,
      text: "name it",
      quote: "Plan",
      re: "c0",
    },
  ],
  seq: 3,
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
  [
    "a closed file in the spare and an event that keeps its name",
    {
      ...session,
      docs: [],
      front: "",
      spare: doc,
      events: session.events.map((e) => ({ ...e, gone: "plan.md" })),
    },
  ],
];

for (const [label, input] of good) {
  test(`${label} comes back as an equal session`, () => {
    assert.deepEqual(record(input), { all: input, lost: [] });
  });
}

test("unknown fields are dropped, also the file id a stored version row carries", () => {
  const rows = doc.versions.map((v) => ({ ...v, id: "f1" }));
  assert.deepEqual(record({ ...session, extra: 1, docs: [{ ...doc, versions: rows }] }), {
    all: session,
    lost: [],
  });
});

const swap = (patch: Record<string, unknown>) => ({ ...session, docs: [{ ...doc, ...patch }] });

const [top, reply] = doc.file.comments;

/** The fixture with its first comment changed by `patch`. */
const note = (patch: Record<string, unknown>) =>
  swap({ file: { comments: [{ ...top, ...patch }, reply], marks: [] } });

const comment = session.events[2];

// A file with no threads, to copy where comment ids would clash.
const bare = { ...doc, file: { comments: [], marks: [] }, spots: {} };

const bad: [string, unknown, string][] = [
  ["not an object", "text", "record"],
  ["null", null, "record"],
  ["an unknown version", { ...session, v: 1 }, "v"],
  ["a missing seq", { ...session, seq: undefined }, "seq"],
  ["docs that are not a list", { ...session, docs: {} }, "docs"],
  ["a file with a numeric name", swap({ name: 3 }), "name"],
  ["a spare that is not a file", { ...session, spare: { id: "f9" } }, "spare"],
  [
    "a closed file name that is a number",
    { ...session, events: [{ ...comment, gone: 3 }] },
    "gone",
  ],
  ["a head that names a missing version", swap({ head: 2 }), "head"],
  ["a text that is not the head's", swap({ text: "other" }), "text"],
  ["versions out of order", swap({ versions: doc.versions.toReversed(), head: 3 }), "versions"],
  ["a version without text", swap({ versions: [{ n: 3, at: 1, by: "a", began: 1 }] }), "text"],
  ["images set to false", swap({ images: false }), "images"],
  ["a spot without a line", swap({ spots: { c1: { n: 1 } } }), "line"],
  ["a spot on a fractional line", swap({ spots: { c1: { n: 1, line: 0.5 } } }), "line"],
  ["a spot on a line past its version", swap({ spots: { c1: { n: 1, line: 1 } } }), "line"],
  ["a spot on a missing version", swap({ spots: { c1: { n: 2, line: 0 } } }), "n"],
  [
    "a spot for no comment",
    swap({ spots: { c1: { n: 1, line: 0 }, c9: { n: 1, line: 0 } } }),
    "c9",
  ],
  ["a top comment with no spot", swap({ spots: {} }), "spots"],
  ["comments that are not a list", swap({ file: { comments: {}, marks: [] } }), "comments"],
  ["a mark", swap({ file: { comments: doc.file.comments, marks: [{ at: 1 }] } }), "marks"],
  ["a base text", swap({ file: { ...doc.file, base: "x" } }), "base"],
  ["a comment with an empty id", note({ id: "" }), "id"],
  ["a comment with blank text", note({ text: " " }), "text"],
  ["a comment with numeric text", note({ text: 3 }), "text"],
  ["a comment over the size limit", note({ text: "x".repeat(10_001) }), "text"],
  ["a quote over the size limit", note({ quote: "x".repeat(10_001) }), "quote"],
  ["a comment without a time", note({ createdAt: undefined }), "createdAt"],
  ["an anchor of an unknown kind", note({ anchor: { kind: "word" } }), "kind"],
  ["a line anchor on a negative line", note({ anchor: { kind: "line", n: -1 } }), "n"],
  [
    "a heading anchor with a numeric slug",
    note({ anchor: { kind: "heading", slug: [1] } }),
    "slug",
  ],
  ["agent set to false", note({ agent: false }), "agent"],
  ["lost set to 1", note({ lost: 1 }), "lost"],
  ["an archive time that is text", note({ archivedAt: "now" }), "archivedAt"],
  [
    "a reply to no comment",
    swap({ file: { comments: [top, { ...reply, re: "c9" }], marks: [] } }),
    "re",
  ],
  [
    "a reply to a reply",
    swap({
      file: { comments: [top, reply, { ...reply, id: "c3", re: "c2" }], marks: [] },
    }),
    "re",
  ],
  [
    "two comments with one id across files",
    {
      ...session,
      docs: [doc, { ...doc, id: "f2", name: "b.md" }],
    },
    "comments",
  ],
  [
    "a comment event of an unknown kind",
    { ...session, events: [{ ...comment, what: "move" }] },
    "what",
  ],
  ["a comment event on line 0", { ...session, events: [{ ...comment, line: 0 }] }, "line"],
  ["a comment event without text", { ...session, events: [{ ...comment, text: 1 }] }, "text"],
  ["a fractional head", swap({ head: 2.5 }), "head"],
  ["a version numbered 0", swap({ versions: [{ ...doc.versions[0], n: 0 }], head: 0 }), "n"],
  ["a text over the size limit", swap({ text: "x".repeat(1_000_001) }), "text"],
  ["two files with one id", { ...session, docs: [doc, { ...doc, name: "b.md" }] }, "ids"],
  [
    "more than twenty files",
    {
      ...session,
      docs: Array.from({ length: 21 }, (_, i) => ({ ...bare, id: `f${i}`, name: `${i}.md` })),
    },
    "docs",
  ],
  ["a front that names no file", { ...session, front: "f9" }, "front"],
  ["a seq below an event's", { ...session, seq: 2 }, "seq"],
  ["a seen above seq", { ...session, seen: 4, events: [] }, "seen"],
  ["a sent above seq", { ...session, sent: 4 }, "sent"],
  ["an event seq of zero", { ...session, events: [{ ...session.events[0], seq: 0 }] }, "events"],
  [
    "event seqs that do not rise",
    { ...session, events: [session.events[1], session.events[0]] },
    "events",
  ],
  [
    "two events with one seq",
    { ...session, events: [session.events[0], { ...session.events[1], seq: 1 }] },
    "events",
  ],
  ["an event at or below seen", { ...session, seen: 1 }, "events"],
  ["an agent comment with no author", note({ agent: true }), "agent"],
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

// A bad file is left out on its own; anything else refuses the whole record.
for (const [label, input, field] of bad) {
  test(`a record with ${label} is refused, or that file left out, naming ${field}`, () => {
    const out = record(input);
    const why = out instanceof Fault ? out.message : out.lost.join(" ");
    assert.ok(out instanceof Fault ? out.status === 400 : out.lost.length > 0);
    assert.match(why, new RegExp(`\\b${field}\\b`));
  });
}

test("one bad file is left out, the rest load, and the front moves to a file that is left", () => {
  const out = record({
    ...session,
    docs: [
      { ...doc, text: 3 },
      { ...bare, id: "f2", name: "b.md" },
    ],
  });
  assert.ok(!(out instanceof Fault));
  assert.deepEqual(
    out.all.docs.map((d) => d.id),
    ["f2"],
  );
  assert.equal(out.all.front, "f2");
  assert.match(out.lost.join(" "), /docs\[0\]\.text/);
});

test("a bad spare is left out and the files load", () => {
  const out = record({ ...session, spare: { id: "f9" } });
  assert.ok(!(out instanceof Fault));
  assert.deepEqual([out.all.docs.length, out.all.spare, out.lost.length], [1, undefined, 1]);
});

const repairs: [string, unknown[], string[]][] = [
  ["a name that climbs out", [{ ...doc, name: "../plan.md" }], ["plan.md"]],
  ["a name from the root", [{ ...doc, name: "/plan.md" }], ["plan.md"]],
  ["a control character", [{ ...doc, name: "pl\u0007an.md" }], ["plan.md"]],
  [
    "a backslash an older build kept",
    [{ ...doc, name: "Notes on C:\\temp and regex \\d+.md" }],
    ["Notes on C:/temp and regex/d+.md"],
  ],
  [
    "a name over 200 characters",
    [{ ...doc, name: `${"a".repeat(205)}.md` }],
    [`${"a".repeat(197)}.md`],
  ],
  ["two files with one name", [doc, { ...bare, id: "f2" }], ["plan.md", "plan-2.md"]],
  [
    "two names that tidy to one",
    [doc, { ...bare, id: "f2", name: " plan.md" }],
    ["plan.md", "plan-2.md"],
  ],
];

for (const [label, docs, want] of repairs) {
  test(`a stored name with ${label} is tidied, not refused`, () => {
    const out = record({ ...session, docs });
    assert.ok(!(out instanceof Fault), out instanceof Fault ? out.message : "");
    assert.deepEqual(
      out.all.docs.map((d) => d.name),
      want,
    );
    assert.deepEqual(out.lost, []);
  });
}

test("a session built by apply passes record unchanged", () => {
  const ctx = (now: number, by = "you"): Ctx => ({
    now,
    by,
    agent: by !== "you",
    id: () => `${by}${now}`,
  });
  const ops: [Op, Ctx][] = [
    [{ op: "open", name: "plan.md", text: "# Plan\n\nShip it.\n" }, ctx(1)],
    [{ op: "add", text: "when?", line: 2, quote: "Ship" }, ctx(2)],
    [{ op: "add", text: "June", re: "you2" }, ctx(3, "agent")],
    [{ op: "put", text: "# Plan\n\nShip it in June.\n" }, ctx(4, "agent")],
    [{ op: "amend", id: "you2", text: "when, then?" }, ctx(5)],
    [{ op: "ack", seq: 2 }, ctx(6)],
    [{ op: "archive", id: "you2" }, ctx(7)],
    [{ op: "undo" }, ctx(8)],
    [{ op: "add", text: "here", line: 0 }, ctx(9)],
  ];
  const all = ops.reduce((out, [op, at]) => {
    const next = apply(out, out.front, op, at);
    assert.ok(!(next instanceof Fault), next instanceof Fault ? next.message : "");
    return next.all;
  }, blank);
  assert.deepEqual(record(JSON.parse(JSON.stringify(all))), { all, lost: [] });
});
