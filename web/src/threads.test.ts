import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDocument } from "../../src/core/document.ts";
import { read as inline } from "../../src/core/read.ts";
import { track } from "../../src/core/track.ts";
import { apply, blank } from "./apply.ts";
import { fresh, place, placed, read, state, SURE } from "./threads.ts";
import { Fault, type Ctx, type Op, type Session } from "./wire.ts";

const S = 1000;

function ctx(now: number, by = "you"): Ctx {
  const count = { n: 0 };
  return { now, by, agent: by !== "you", id: () => `${by}${now}-${++count.n}` };
}

/** Applies the ops in order to the file in front, and fails on the first fault. */
function run(all: Session, ops: [Op, Ctx][]): Session {
  return ops.reduce((out, [op, at]) => {
    const next = apply(out, out.front, op, at);
    assert.ok(!(next instanceof Fault), `${op.op}: ${next instanceof Fault ? next.message : ""}`);
    return next.all;
  }, all);
}

function paste(text: string): Session {
  return run(blank, [[{ op: "open", name: "plan.md", text }, ctx(0)]]);
}

const front = (all: Session) => {
  const doc = all.docs.find((d) => d.id === all.front);
  assert.ok(doc);
  return doc;
};

const V1 = "# Plan\n\nWe ship in two weeks and then we rest.\n\n## Risks\n\nNone yet.\n";

/** V1 with a thread on its line 2 (0-based), the paragraph. */
const commented = () => run(paste(V1), [[{ op: "add", text: "too soft", line: 2 }, ctx(1 * S)]]);

const fail = (all: Session, op: Op, at = ctx(9 * S)) => {
  const out = apply(all, all.front, op, at);
  assert.ok(out instanceof Fault);
  return out;
};

test("add with a line stores one comment, a spot on the head version and that line, and one event with the line 1-based", () => {
  const all = commented();
  const doc = front(all);
  assert.deepEqual(doc.file.comments, [
    {
      id: "you1000-1",
      text: "too soft",
      createdAt: 1000,
      anchor: { kind: "line", n: 2, text: "We ship in two weeks and then we rest." },
    },
  ]);
  assert.deepEqual(doc.spots, { "you1000-1": { n: 1, line: 2 } });
  assert.deepEqual(all.events, [
    {
      seq: 1,
      file: doc.id,
      at: 1000,
      by: "you",
      version: 1,
      event: "comment",
      what: "new",
      id: "you1000-1",
      line: 3,
      text: "too soft",
    },
  ]);
});

test("add with a quote stores it and puts it in the event", () => {
  const all = run(paste(V1), [[{ op: "add", text: "date?", line: 2, quote: "two weeks" }, ctx(S)]]);
  assert.equal(front(all).file.comments[0]?.quote, "two weeks");
  assert.equal(all.events[0]?.event === "comment" && all.events[0].quote, "two weeks");
});

test("add with re stores no spot of its own and is placed with its parent", () => {
  const all = run(commented(), [
    [{ op: "add", text: "a date, then", re: "you1000-1" }, ctx(2 * S, "agent")],
  ]);
  const doc = front(all);
  assert.deepEqual(Object.keys(doc.spots), ["you1000-1"]);
  assert.deepEqual(doc.file.comments[1], {
    id: "agent2000-1",
    text: "a date, then",
    createdAt: 2000,
    author: "agent",
    agent: true,
    re: "you1000-1",
    anchor: { kind: "line", n: 2, text: "We ship in two weeks and then we rest." },
  });
  assert.deepEqual(place(doc)["agent2000-1"], { line: 2, sure: 1 });
});

test("a reply to a reply joins the thread of its parent", () => {
  const all = run(commented(), [
    [{ op: "add", text: "one", re: "you1000-1" }, ctx(2 * S)],
    [{ op: "add", text: "two", re: "you2000-1" }, ctx(3 * S)],
  ]);
  assert.equal(front(all).file.comments[2]?.re, "you1000-1");
});

const faults: [string, Op, number][] = [
  ["an unknown re", { op: "add", text: "x", re: "nope" }, 404],
  ["a line past the end", { op: "add", text: "x", line: 8 }, 400],
  ["a negative line", { op: "add", text: "x", line: -1 }, 400],
  ["a fractional line", { op: "add", text: "x", line: 1.5 }, 400],
  ["neither line nor re", { op: "add", text: "x" }, 400],
  ["blank text", { op: "add", text: "  \n", line: 0 }, 400],
  ["text over the limit", { op: "add", text: "x".repeat(10_001), line: 0 }, 400],
  ["a quote over the limit", { op: "add", text: "x", line: 0, quote: "q".repeat(10_001) }, 400],
  ["amend of an unknown id", { op: "amend", id: "nope", text: "x" }, 404],
  ["amend to blank text", { op: "amend", id: "you1000-1", text: " " }, 400],
  ["archive of an unknown id", { op: "archive", id: "nope" }, 404],
  ["an ack below zero", { op: "ack", seq: -1 }, 400],
  ["a reply to an archived thread", { op: "add", text: "x", re: "you1000-1" }, 409],
  ["a reply to a reply in an archived thread", { op: "add", text: "x", re: "you1500-1" }, 409],
];

for (const [label, op, status] of faults) {
  test(`${op.op} with ${label} is a ${status} fault and changes nothing`, () => {
    const all = commented();
    // The archived rows need the thread archived first, with a reply in it.
    const shelved = status === 409;
    const base = shelved
      ? run(all, [
          [{ op: "add", text: "ok", re: "you1000-1" }, ctx(1.5 * S)],
          [{ op: "archive", id: "you1000-1" }, ctx(2 * S)],
        ])
      : all;
    const before = structuredClone(base);
    assert.equal(fail(base, op).status, status);
    assert.deepEqual(base, before);
  });
}

test("the person cannot amend the agent's comment, nor the agent the person's", () => {
  const all = run(commented(), [[{ op: "add", text: "a", re: "you1000-1" }, ctx(2 * S, "agent")]]);
  assert.equal(fail(all, { op: "amend", id: "agent2000-1", text: "b" }).status, 403);
  assert.equal(
    fail(all, { op: "amend", id: "you1000-1", text: "b" }, ctx(3 * S, "agent")).status,
    403,
  );
});

test("amend, archive and revive give edit, archive and restore", () => {
  const all = run({ ...commented(), sent: 1 }, [
    [{ op: "amend", id: "you1000-1", text: "far too soft" }, ctx(2 * S)],
    [{ op: "archive", id: "you1000-1" }, ctx(3 * S)],
    [{ op: "revive", id: "you1000-1" }, ctx(4 * S)],
  ]);
  const whats = all.events.map((e) => (e.event === "comment" ? [e.what, e.text, e.line] : []));
  assert.deepEqual(whats, [
    ["new", "too soft", 3],
    ["edit", "far too soft", 3],
    ["archive", "far too soft", 3],
    ["restore", "far too soft", 3],
  ]);
});

test("only a new event carries the quote", () => {
  const all = run(paste(V1), [
    [{ op: "add", text: "date?", line: 2, quote: "two weeks" }, ctx(S)],
    [{ op: "add", text: "ok", re: "you1000-1" }, ctx(2 * S, "agent")],
  ]);
  const later = run({ ...all, sent: all.seq }, [
    [{ op: "amend", id: "you1000-1", text: "a date?" }, ctx(3 * S)],
    [{ op: "archive", id: "you1000-1" }, ctx(4 * S)],
  ]);
  const quotes = later.events.map((e) => (e.event === "comment" ? [e.what, e.quote] : []));
  assert.deepEqual(quotes, [
    ["new", "two weeks"],
    ["new", undefined],
    ["edit", undefined],
    ["archive", undefined],
  ]);
});

// Each row: what the agent has been sent or has acked before the edits, and the events left after two edits.
const folds: [string, Partial<Session>, [number, string, string, string | undefined][]][] = [
  ["nothing sent", {}, [[1, "new", "three", "two weeks"]]],
  [
    "the new event sent",
    { sent: 1 },
    [
      [1, "new", "one", "two weeks"],
      [2, "edit", "three", undefined],
    ],
  ],
  ["the new event acked", { seen: 1, events: [] }, [[2, "edit", "three", undefined]]],
];

for (const [label, cursor, want] of folds) {
  test(`with ${label}, edits before the agent sees them fold into one event`, () => {
    const all = run(paste(V1), [[{ op: "add", text: "one", line: 2, quote: "two weeks" }, ctx(S)]]);
    const out = run({ ...all, ...cursor }, [
      [{ op: "amend", id: "you1000-1", text: "two" }, ctx(2 * S)],
      [{ op: "amend", id: "you1000-1", text: "three" }, ctx(3 * S)],
    ]);
    assert.deepEqual(
      out.events.map((e) => (e.event === "comment" ? [e.seq, e.what, e.text, e.quote] : [])),
      want,
    );
    assert.equal(out.seq, want.at(-1)?.[0]);
  });
}

test("an amend after an archive and a revive is its own edit, so no later event keeps the old text", () => {
  const all = run(commented(), [
    [{ op: "archive", id: "you1000-1" }, ctx(2 * S)],
    [{ op: "revive", id: "you1000-1" }, ctx(3 * S)],
    [{ op: "amend", id: "you1000-1", text: "far too soft" }, ctx(4 * S)],
  ]);
  const whats = all.events.map((e) => (e.event === "comment" ? [e.what, e.text] : []));
  assert.deepEqual(whats, [
    ["new", "too soft"],
    ["archive", "too soft"],
    ["restore", "too soft"],
    ["edit", "far too soft"],
  ]);
});

test("a fold changes nothing for an agent that already holds the earlier seq in its batch", () => {
  const all = run(paste(V1), [[{ op: "add", text: "one", line: 2 }, ctx(S)]]);
  const batch = fresh(all, "agent").map((e) => e.seq);
  const out = run(all, [[{ op: "amend", id: "you1000-1", text: "two" }, ctx(2 * S)]]);
  // The batch was never sent, so the agent reads the folded event at the same seq.
  assert.deepEqual(batch, [1]);
  const after = fresh(out, "agent");
  assert.deepEqual(
    after.map((e) => (e.event === "comment" ? [e.seq, e.text] : [])),
    [[1, "two"]],
  );
  assert.deepEqual(fresh(run(out, [[{ op: "ack", seq: 1 }, ctx(3 * S)]]), "agent"), []);
});

test("archive takes the replies along, revive brings them back, and a repeat changes nothing", () => {
  const replied = run(commented(), [[{ op: "add", text: "ok", re: "you1000-1" }, ctx(2 * S)]]);
  const shelved = run(replied, [
    [{ op: "archive", id: "you1000-1" }, ctx(3 * S)],
    [{ op: "archive", id: "you1000-1" }, ctx(4 * S)],
  ]);
  assert.deepEqual(
    front(shelved).file.comments.map((c) => c.archivedAt),
    [3000, 3000],
  );
  assert.equal(shelved.seq, replied.seq + 1);
  const back = run(shelved, [[{ op: "revive", id: "you1000-1" }, ctx(5 * S)]]);
  assert.deepEqual(
    front(back).file.comments.map((c) => c.archivedAt),
    [undefined, undefined],
  );
});

test("an amend to the same text makes no event", () => {
  const all = commented();
  assert.equal(run(all, [[{ op: "amend", id: "you1000-1", text: "too soft" }, ctx(2 * S)]]).seq, 1);
});

test("seq grows by one per event and the session's seq matches the last", () => {
  const all = run(commented(), [
    [{ op: "add", text: "b", line: 0 }, ctx(2 * S)],
    [{ op: "edit", text: V1 + "more\n" }, ctx(3 * S)],
    [{ op: "add", text: "c", line: 4 }, ctx(4 * S)],
    [{ op: "put", text: V1 }, ctx(5 * S, "agent")],
  ]);
  const seqs = all.events.map((e) => e.seq);
  assert.deepEqual(
    seqs,
    seqs.map((_, i) => i + 1),
  );
  assert.equal(all.seq, seqs.at(-1));
});

test("fresh leaves out the agent's own events and everything at or below the cursor", () => {
  const all = run(commented(), [
    [{ op: "add", text: "reply", re: "you1000-1" }, ctx(2 * S, "agent")],
    [{ op: "add", text: "b", line: 0 }, ctx(3 * S)],
    [{ op: "add", text: "c", line: 4 }, ctx(4 * S)],
  ]);
  assert.deepEqual(
    fresh(all, "agent").map((e) => e.seq),
    [1, 3, 4],
  );
  const acked = run(all, [[{ op: "ack", seq: 3 }, ctx(5 * S)]]);
  assert.deepEqual(
    fresh(acked, "agent").map((e) => e.seq),
    [4],
  );
});

test("ack moves the cursor forward only, never past the last event, and the passed events are gone", () => {
  const all = run(commented(), [
    [{ op: "add", text: "b", line: 0 }, ctx(2 * S)],
    [{ op: "add", text: "c", line: 4 }, ctx(3 * S)],
  ]);
  const two = run(all, [[{ op: "ack", seq: 2 }, ctx(4 * S)]]);
  assert.equal(two.seen, 2);
  assert.deepEqual(
    two.events.map((e) => e.seq),
    [3],
  );
  assert.equal(run(two, [[{ op: "ack", seq: 1 }, ctx(5 * S)]]).seen, 2);
  const past = run(two, [[{ op: "ack", seq: 99 }, ctx(5 * S)]]);
  assert.equal(past.seen, 3);
  assert.deepEqual(past.events, []);
});

test("read with comments equals core's read over the placed comments, and without them is the text", () => {
  const all = run(commented(), [
    [{ op: "add", text: "a date", re: "you1000-1" }, ctx(2 * S, "agent")],
    [{ op: "put", text: "# Plan\n\nIntro.\n\n" + V1.slice(8) }, ctx(3 * S, "agent")],
  ]);
  const doc = front(all);
  const store = placed(doc);
  assert.equal(
    read(doc, true),
    inline(store.live(), store, parseDocument(doc.text), "you").slice(0, -1),
  );
  assert.match(read(doc, true), /We ship in two weeks and then we rest\.\n<c id=you1000-1 by=you /);
  assert.equal(read(doc, false), doc.text);
});

test("read leaves out archived threads", () => {
  const all = run(commented(), [[{ op: "archive", id: "you1000-1" }, ctx(2 * S)]]);
  assert.equal(read(front(all), true), V1);
});

test("read adds no line break at the end that the text did not have", () => {
  for (const text of [V1, V1.trimEnd(), V1 + "\n"]) {
    const all = run(paste(text), [[{ op: "add", text: "x", line: 0 }, ctx(S)]]);
    const doc = front(all);
    const out = read(doc, true);
    assert.equal(
      out.slice(out.lastIndexOf("</c>") + 5),
      doc.text.slice(doc.text.indexOf("\n") + 1),
    );
  }
});

test("state scans 200,000 events without overflowing the stack", () => {
  const all = commented();
  const [one] = all.events;
  assert.ok(one);
  const events = Array.from({ length: 200_000 }, (_, i) => ({ ...one, seq: i + 1 }));
  assert.equal(state({ ...all, events, seq: 200_000, sent: 199_999 }, "you1000-1"), "new");
});

test("state goes new, sent, received, replied as sent, the cursor and an agent reply arrive", () => {
  const all = commented();
  const id = "you1000-1";
  assert.equal(state(all, id), "new");
  const sent = { ...all, sent: 1 };
  assert.equal(state(sent, id), "sent");
  const received = run(sent, [[{ op: "ack", seq: 1 }, ctx(2 * S)]]);
  assert.equal(state(received, id), "received");
  const replied = run(received, [[{ op: "add", text: "done", re: id }, ctx(3 * S, "agent")]]);
  assert.equal(state(replied, id), "replied");
  const again = run(replied, [[{ op: "add", text: "thanks", re: id }, ctx(4 * S)]]);
  assert.equal(state(again, id), "new");
});

// The round trip: each row is the edits after the thread on V1's paragraph, and where the thread must be.
const SPLIT = "# Plan\n\nWe ship on 1 June.\n\nThen we rest for a week.\n\n## Risks\n\nNone yet.\n";
const rows: [string, [Op, Ctx][], { line: number; changed: boolean }][] = [
  [
    "a rewrite that turns the paragraph into two, then undo",
    [
      [{ op: "put", text: SPLIT }, ctx(2 * S, "agent")],
      [{ op: "undo" }, ctx(3 * S)],
    ],
    { line: 2, changed: false },
  ],
  [
    "the same, then redo",
    [
      [{ op: "put", text: SPLIT }, ctx(2 * S, "agent")],
      [{ op: "undo" }, ctx(3 * S)],
      [{ op: "redo" }, ctx(4 * S)],
    ],
    { line: 2, changed: true },
  ],
  [
    "a rewrite that edits one word of the line",
    [[{ op: "put", text: V1.replace("two", "three") }, ctx(2 * S, "agent")]],
    { line: 2, changed: false },
  ],
  [
    "a rewrite that inserts ten lines above",
    [[{ op: "put", text: V1.replace("\n\n", "\n\n" + "intro\n".repeat(10)) }, ctx(2 * S, "agent")]],
    { line: 12, changed: false },
  ],
  [
    "a rewrite that deletes the commented block",
    [[{ op: "put", text: "# Plan\n\n## Risks\n\nNone yet.\n" }, ctx(2 * S, "agent")]],
    { line: 2, changed: true },
  ],
  [
    "a restore of version 1 after three rewrites",
    [
      [{ op: "put", text: SPLIT }, ctx(2 * S, "agent")],
      [{ op: "put", text: "# Other\n\nAll new.\n" }, ctx(3 * S, "agent")],
      [{ op: "put", text: V1.replace("two", "three") }, ctx(4 * S, "agent")],
      [{ op: "restore", n: 1 }, ctx(5 * S)],
    ],
    { line: 2, changed: false },
  ],
];

for (const [label, ops, want] of rows) {
  test(`after ${label}, the thread is on line ${want.line}${want.changed ? " and says line changed" : " with no label"}`, () => {
    const at = place(front(run(commented(), ops)))["you1000-1"];
    assert.ok(at);
    assert.equal(at.line, want.line);
    assert.equal(at.sure < SURE, want.changed);
  });
}

test("a thread made on version 2, then undo to version 1, is placed by track from version 2 to version 1", () => {
  const all = run(paste(V1), [
    [{ op: "put", text: SPLIT }, ctx(2 * S, "agent")],
    [{ op: "add", text: "rest longer", line: 4 }, ctx(3 * S)],
    [{ op: "undo" }, ctx(4 * S)],
  ]);
  const spot = track(SPLIT.split("\n"), V1.split("\n"))[4];
  assert.ok(spot);
  assert.deepEqual(front(all).spots["you3000-1"], { n: 2, line: 4 });
  assert.deepEqual(place(front(all))["you3000-1"], { line: spot.to, sure: spot.sure });
});

test("a comment made while head is below the tip is spotted on the head version and placed on it", () => {
  const all = run(paste(V1), [
    [{ op: "put", text: SPLIT }, ctx(2 * S, "agent")],
    [{ op: "undo" }, ctx(3 * S)],
    [{ op: "add", text: "rest?", line: 2 }, ctx(4 * S)],
  ]);
  const doc = front(all);
  assert.equal(doc.head, 1);
  assert.deepEqual(doc.spots["you4000-1"], { n: 1, line: 2 });
  assert.deepEqual(place(doc)["you4000-1"], { line: 2, sure: 1 });
  const ev = all.events.at(-1);
  assert.ok(ev?.event === "comment");
  assert.deepEqual([ev.version, ev.line], [1, 3]);
});

// The reviewer's case: a fence line repeats, and track would pin the comment on a new fence with full confidence.
const FENCES = [
  "Intro A.",
  "",
  "```js",
  "one()",
  "```",
  "",
  "Intro B.",
  "",
  "```js",
  "two()",
  "```",
  "",
];
const NEWER = [
  "Intro B.",
  "",
  "```js",
  "two()",
  "```",
  "",
  "New para.",
  "",
  "```js",
  "brandnew()",
  "```",
  "",
];

test("a thread on a line whose text repeats is not placed with full confidence on a line no neighbour agrees with", () => {
  const all = run(paste(FENCES.join("\n")), [
    [{ op: "add", text: "fence", line: 2 }, ctx(S)],
    [{ op: "put", text: NEWER.join("\n") }, ctx(2 * S, "agent")],
  ]);
  const at = place(front(all))["you1000-1"];
  assert.ok(at);
  assert.ok(at.sure < SURE, `on ${at.line} at ${at.sure}`);
});

test("a thread on a repeated line whose neighbour moved with it stays sure", () => {
  const text = FENCES.join("\n");
  const all = run(paste(text), [
    [{ op: "add", text: "fence", line: 8 }, ctx(S)],
    [{ op: "put", text: "Top.\n\n" + text }, ctx(2 * S, "agent")],
  ]);
  assert.deepEqual(place(front(all))["you1000-1"], { line: 10, sure: 1 });
});

test("placing never writes into the stored comments or spots", () => {
  const all = run(commented(), [[{ op: "put", text: SPLIT }, ctx(2 * S, "agent")]]);
  const doc = front(all);
  const before = JSON.stringify(doc);
  placed(doc);
  read(doc, true);
  assert.equal(JSON.stringify(doc), before);
});

/** A seeded generator, so a failure repeats. */
function random(seed: number): (n: number) => number {
  const state = { seed };
  return (n) => {
    state.seed = (state.seed * 16_807) % 2_147_483_647;
    return state.seed % n;
  };
}

const words = [
  "plan",
  "ship",
  "date",
  "risk",
  "rest",
  "",
  "# Head",
  "- item",
  "a longer line of prose",
];

function text(pick: (n: number) => number): string {
  return Array.from({ length: 1 + pick(12) }, () => words[pick(words.length)]).join("\n");
}

test("any order of adds, acks and fresh calls never loses and never repeats an event", () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    const pick = random(seed);
    const state = { all: paste(V1), got: [] as number[], batch: [] as number[] };
    for (const step of Array.from({ length: 200 }, (_, i) => i)) {
      const roll = pick(5);
      const at = ctx(step * S, roll === 1 ? "agent" : "you");
      if (roll <= 1) {
        const tops = front(state.all).file.comments.filter((c) => !c.re);
        const top = tops[pick(tops.length + 1)];
        const op: Op = top
          ? { op: "add", text: `r${step}`, re: top.id }
          : { op: "add", text: `c${step}`, line: pick(8) };
        state.all = run(state.all, [[op, at]]);
      }
      if (roll === 2) {
        state.batch = fresh(state.all, "agent").map((e) => e.seq);
      }
      if (roll === 3 && state.batch.length > 0) {
        state.all = run(state.all, [[{ op: "ack", seq: Math.max(...state.batch) }, at]]);
        state.got = [...state.got, ...state.batch];
        state.batch = [];
      }
    }
    const last = fresh(state.all, "agent").map((e) => e.seq);
    const got = [...state.got, ...last];
    assert.equal(new Set(got).size, got.length, `seed ${seed} repeats`);
    assert.deepEqual(
      got,
      got.toSorted((a, b) => a - b),
      `seed ${seed} out of order`,
    );
    const made = state.all.seq;
    // Every event the person made, none the agent made.
    const people = front(state.all).file.comments.filter((c) => !c.agent).length;
    assert.equal(got.length, people, `seed ${seed} lost some, of ${made}`);
  }
});

test("for any chain of rewrites that ends on the origin text, every thread is back on its origin line", () => {
  for (const seed of Array.from({ length: 300 }, (_, i) => i + 1)) {
    const pick = random(seed);
    const origin = text(pick);
    const lines = origin.split("\n").length;
    const start = run(paste(origin), [
      [{ op: "add", text: "a", line: pick(lines) }, ctx(S)],
      [{ op: "add", text: "b", line: pick(lines) }, ctx(S)],
    ]);
    const chain = Array.from({ length: 1 + pick(5) }, (_, i): [Op, Ctx] => [
      { op: "put", text: text(pick) },
      ctx((2 + i) * S, "agent"),
    ]);
    const end: [Op, Ctx] =
      pick(2) === 0
        ? [{ op: "put", text: origin }, ctx(99 * S, "agent")]
        : [{ op: "restore", n: 1 }, ctx(99 * S)];
    const doc = front(run(start, [...chain, end]));
    for (const [id, spot] of Object.entries(doc.spots)) {
      assert.deepEqual(place(doc)[id], { line: spot.line, sure: 1 }, `seed ${seed}`);
    }
  }
});

test("after a long random run of edits, undos, restores and comments, every thread sits on a real line and nothing throws", () => {
  for (const seed of [11, 12, 13, 14, 15]) {
    const pick = random(seed);
    const state = { all: paste(text(pick)) };
    for (const step of Array.from({ length: 300 }, (_, i) => i)) {
      const doc = front(state.all);
      const lines = doc.text.split("\n").length;
      const tops = doc.file.comments.filter((c) => !c.re);
      const top = tops[pick(Math.max(tops.length, 1))];
      const ops: Op[] = [
        { op: "edit", text: text(pick) },
        { op: "put", text: text(pick) },
        { op: "undo" },
        { op: "redo" },
        { op: "restore", n: doc.versions[pick(doc.versions.length)]?.n ?? 1 },
        { op: "add", text: "c", line: pick(lines) },
        { op: "add", text: "r", re: top?.id ?? "none" },
        { op: "archive", id: top?.id ?? "none" },
      ];
      const op = ops[pick(ops.length)];
      assert.ok(op);
      const out = apply(
        state.all,
        state.all.front,
        op,
        ctx(step * 30 * S, pick(2) ? "you" : "agent"),
      );
      state.all = out instanceof Fault ? state.all : out.all;
      const now = front(state.all);
      const count = now.text.split("\n").length;
      for (const [id, at] of Object.entries(place(now))) {
        assert.ok(
          Number.isInteger(at.line) && at.line >= 0 && at.line < count,
          `seed ${seed} ${id}`,
        );
        assert.ok(at.sure >= 0 && at.sure <= 1);
      }
      for (const spot of Object.values(now.spots)) {
        assert.ok(
          now.versions.some((v) => v.n === spot.n),
          `seed ${seed} dropped an origin`,
        );
      }
    }
  }
});
