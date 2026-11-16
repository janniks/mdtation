import { test } from "node:test";
import assert from "node:assert/strict";
import { version } from "./versions.ts";
import { Fault, type Ctx, type Doc, type Fact, type Move } from "./wire.ts";

const S = 1000;

function ctx(now: number, by = "you"): Ctx {
  return { now, by, agent: by !== "you", id: () => "id" };
}

function paste(text: string): Doc {
  return {
    id: "f",
    name: "plan.md",
    text,
    file: { comments: [], marks: [] },
    spots: {},
    versions: [{ n: 1, at: 0, by: "you", began: 0, text }],
    head: 1,
    kept: 1,
    news: 0,
  };
}

/** Runs the ops in order and fails the test on the first fault. */
function run(doc: Doc, ops: [Move, Ctx][]): { doc: Doc; events: Fact[] } {
  return ops.reduce<{ doc: Doc; events: Fact[] }>(
    (out, [op, at]) => {
      const step = version(out.doc, op, at);
      assert.ok(!(step instanceof Fault), `${op.op}: ${step instanceof Fault ? step.message : ""}`);
      return { doc: step.doc, events: [...out.events, ...step.events] };
    },
    { doc, events: [] },
  );
}

const edit = (text: string): Move => ({ op: "edit", text });
const numbers = (doc: Doc) => doc.versions.map((v) => v.n);

/** The paste, then one edit at 1 s that opens a burst in version 2. */
const begun = () => run(paste("a\n"), [[edit("ab\n"), ctx(1 * S)]]).doc;

test("the first edit after the paste is appended, so the paste stays as pasted", () => {
  const doc = begun();
  assert.deepEqual(numbers(doc), [1, 2]);
  assert.equal(doc.versions[0]?.text, "a\n");
});

test("an edit at the tip by the same author 59 s later is amended and the count is unchanged", () => {
  const doc = run(begun(), [[edit("abc\n"), ctx(60 * S)]]).doc;
  assert.deepEqual(numbers(doc), [1, 2]);
  assert.equal(doc.versions[1]?.text, "abc\n");
  assert.equal(doc.text, "abc\n");
});

test("the same edit 61 s later is appended", () => {
  const doc = run(begun(), [[edit("abc\n"), ctx(62 * S)]]).doc;
  assert.deepEqual(numbers(doc), [1, 2, 3]);
  assert.equal(doc.head, 3);
});

test("an edit 301 s after the burst began is appended, though the last touch was 10 s ago", () => {
  const touches = Array.from({ length: 29 }, (_, i): [Move, Ctx] => [
    edit(`a${"b".repeat(i + 2)}\n`),
    ctx((12 + i * 10) * S),
  ]);
  const amended = run(begun(), touches).doc;
  assert.deepEqual(numbers(amended), [1, 2]);
  const doc = run(amended, [[edit("done\n"), ctx(302 * S)]]).doc;
  assert.deepEqual(numbers(doc), [1, 2, 3]);
});

test("an edit that makes the tip differ from the version before it by 2,001 characters closes the burst", () => {
  const long = `a${"x".repeat(2001)}\n`;
  const grown = run(begun(), [[edit(long), ctx(2 * S)]]).doc;
  assert.deepEqual(numbers(grown), [1, 2], "the edit that crosses the line still amends");
  const doc = run(grown, [[edit(`${long}y`), ctx(3 * S)]]).doc;
  assert.deepEqual(numbers(doc), [1, 2, 3]);
});

test("an edit by another author inside 60 s is appended", () => {
  const doc = run(begun(), [[edit("abc\n"), ctx(2 * S, "other")]]).doc;
  assert.deepEqual(numbers(doc), [1, 2, 3]);
});

test("an edit on a named tip is appended", () => {
  const doc = run(begun(), [
    [{ op: "check", name: "draft" }, ctx(2 * S)],
    [edit("abc\n"), ctx(3 * S)],
  ]).doc;
  assert.deepEqual(numbers(doc), [1, 2, 3]);
  assert.equal(doc.versions[1]?.name, "draft");
});

test("an edit that changes nothing makes no version", () => {
  const doc = run(begun(), [[edit("ab\n"), ctx(100 * S)]]).doc;
  assert.deepEqual(numbers(doc), [1, 2]);
});

test("put is always appended, also inside a burst by the same author", () => {
  const doc = run(begun(), [[{ op: "put", text: "abc\n" }, ctx(2 * S)]]).doc;
  assert.deepEqual(numbers(doc), [1, 2, 3]);
  assert.equal(doc.head, 3);
});

test("put with a text equal to the tip makes no version", () => {
  const doc = run(begun(), [[{ op: "put", text: "ab\n" }, ctx(2 * S, "agent")]]).doc;
  assert.deepEqual(numbers(doc), [1, 2]);
});

const plan = "# Plan\n\nWe ship within two weeks.\n\nThe budget is fine.\n\nRisks: none.\n";

const merges: [string, string, string, string][] = [
  [
    "edits on far apart lines give both in the tip",
    plan.replace("budget is fine", "budget is tight"),
    plan.replace("two weeks", "by 1 March"),
    "# Plan\n\nWe ship within by 1 March.\n\nThe budget is tight.\n\nRisks: none.\n",
  ],
  [
    "the person appending while the agent edits the top gives both in the tip",
    `${plan}\nNew section.\n`,
    plan.replace("# Plan", "# The plan"),
    "# The plan\n\nWe ship within two weeks.\n\nThe budget is fine.\n\nRisks: none.\n\nNew section.\n",
  ],
];

for (const [label, person, agent, want] of merges) {
  test(`put with a base: ${label}`, () => {
    const doc = run(paste(plan), [
      [edit(person), ctx(1 * S)],
      [{ op: "put", text: agent, base: plan }, ctx(2 * S, "agent")],
    ]).doc;
    assert.equal(doc.text, want);
    assert.deepEqual(numbers(doc), [1, 2, 3]);
  });
}

test("put with a base: edits on the same line return a 409 fault and change nothing", () => {
  const doc = run(paste(plan), [[edit(plan.replace("two weeks", "three weeks")), ctx(1 * S)]]).doc;
  const out = version(
    doc,
    { op: "put", text: plan.replace("two weeks", "by 1 March"), base: plan },
    ctx(2 * S, "agent"),
  );
  assert.ok(out instanceof Fault);
  assert.equal(out.status, 409);
});

test("put with a base after a burst amended the tip still merges, because the base is a text", () => {
  const served = plan.replace("Risks: none.", "Risks: few.");
  const doc = run(paste(plan), [
    [edit(served), ctx(1 * S)],
    [edit(served.replace("# Plan", "# Plan A")), ctx(5 * S)],
    [
      { op: "put", text: served.replace("budget is fine", "budget is tight"), base: served },
      ctx(6 * S, "agent"),
    ],
  ]).doc;
  assert.equal(
    doc.text,
    "# Plan A\n\nWe ship within two weeks.\n\nThe budget is tight.\n\nRisks: few.\n",
  );
});

test("a put gives a write event with the changed lines of the new version", () => {
  const { events } = run(paste("a\nb\nc\nd\n"), [
    [{ op: "put", text: "a\nB\nc\nD\nE\n" }, ctx(1 * S, "agent")],
  ]);
  assert.deepEqual(events, [
    {
      at: 1 * S,
      by: "agent",
      version: 2,
      event: "write",
      ranges: [
        [2, 2],
        [4, 5],
      ],
    },
  ]);
});

test("a burst gives no event while it is open, and one write event for all of it when the next version closes it", () => {
  const open = run(paste("a\nb\nc\n"), [
    [edit("a\nB\nc\n"), ctx(1 * S)],
    [edit("a\nB\nC\n"), ctx(2 * S)],
  ]);
  assert.deepEqual(open.events, []);
  const { events } = run(open.doc, [[edit("x\nB\nC\n"), ctx(100 * S)]]);
  assert.deepEqual(events, [
    { at: 2 * S, by: "you", version: 2, event: "write", ranges: [[2, 3]] },
  ]);
});

test("an agent put closes the person's burst: its event comes first, then the put's own", () => {
  const { events } = run(paste("a\nb\n"), [
    [edit("a\nB\n"), ctx(1 * S)],
    [{ op: "put", text: "A\nB\n" }, ctx(2 * S, "agent")],
  ]);
  assert.deepEqual(
    events.map((e) => [e.by, e.version]),
    [
      ["you", 2],
      ["agent", 3],
    ],
  );
});

test("an edit after an agent put announces nothing, the put was announced when it was made", () => {
  const { events } = run(paste("a\n"), [
    [{ op: "put", text: "b\n" }, ctx(1 * S, "agent")],
    [edit("c\n"), ctx(2 * S)],
  ]);
  assert.deepEqual(
    events.map((e) => e.version),
    [2],
  );
});

const closed: [string, Doc][] = [
  ["a restored copy", run(begun(), [[{ op: "restore", n: 1 }, ctx(2 * S)]]).doc],
  ["a version a thread was made on", { ...begun(), spots: { c1: { n: 2, line: 0 } } }],
];

for (const [label, doc] of closed) {
  test(`an edit 1 s after ${label} at the tip is appended, never amended into it`, () => {
    const out = run(doc, [[edit("changed\n"), ctx(3 * S)]]).doc;
    assert.equal(out.versions.length, doc.versions.length + 1);
    assert.deepEqual(out.versions.slice(0, -1), doc.versions);
  });
}

test("check names the head version and gives a check event", () => {
  const { doc, events } = run(begun(), [
    [{ op: "undo" }, ctx(2 * S)],
    [{ op: "check", name: "sent to Anna" }, ctx(3 * S)],
  ]);
  assert.equal(doc.versions[0]?.name, "sent to Anna");
  assert.equal(doc.versions[1]?.name, undefined);
  assert.deepEqual(events, [
    { at: 3 * S, by: "you", version: 1, event: "check", name: "sent to Anna" },
  ]);
});

test("check with a blank name is a 400 fault", () => {
  const out = version(begun(), { op: "check", name: "  " }, ctx(2 * S));
  assert.ok(out instanceof Fault);
  assert.equal(out.status, 400);
});

test("undo then redo moves head and leaves the list equal", () => {
  const doc = begun();
  const undone = run(doc, [[{ op: "undo" }, ctx(2 * S)]]).doc;
  assert.equal(undone.head, 1);
  assert.equal(undone.text, "a\n");
  const redone = run(undone, [[{ op: "redo" }, ctx(3 * S)]]).doc;
  assert.equal(redone.head, 2);
  assert.equal(redone.text, "ab\n");
  assert.deepEqual(redone.versions, doc.versions);
});

test("undo at the first version and redo at the tip return 400 faults", () => {
  const first = version(paste("a\n"), { op: "undo" }, ctx(1 * S));
  const tip = version(begun(), { op: "redo" }, ctx(2 * S));
  assert.ok(first instanceof Fault && first.status === 400);
  assert.ok(tip instanceof Fault && tip.status === 400);
});

test("an edit after undo is appended at the tip, the undone versions still there", () => {
  const doc = run(begun(), [
    [{ op: "undo" }, ctx(2 * S)],
    [edit("ax\n"), ctx(3 * S)],
  ]).doc;
  assert.deepEqual(numbers(doc), [1, 2, 3]);
  assert.equal(doc.versions[1]?.text, "ab\n");
  assert.equal(doc.text, "ax\n");
});

test("edge case 1, pinned: undo, edit, undo lands on the version the person undid away from", () => {
  const doc = run(begun(), [
    [{ op: "undo" }, ctx(2 * S)],
    [edit("ax\n"), ctx(3 * S)],
    [{ op: "undo" }, ctx(4 * S)],
  ]).doc;
  assert.equal(doc.head, 2);
  assert.equal(doc.text, "ab\n");
});

test("edge case 2, pinned: an agent put after an undo merges against the tip, so the undo is cancelled", () => {
  const top = "a\nb\nc\n";
  const tip = "a\nB\nc\n";
  const doc = run(paste(top), [
    [edit(tip), ctx(1 * S)],
    [{ op: "undo" }, ctx(2 * S)],
    [{ op: "put", text: "A\nB\nc\n", base: tip }, ctx(3 * S, "agent")],
  ]).doc;
  assert.equal(doc.text, "A\nB\nc\n");
  assert.equal(doc.head, 3);
});

test("restore 1 gives a copy at the tip with from 1", () => {
  const doc = run(begun(), [[{ op: "restore", n: 1 }, ctx(2 * S)]]).doc;
  assert.deepEqual(numbers(doc), [1, 2, 3]);
  assert.equal(doc.versions[2]?.from, 1);
  assert.equal(doc.text, "a\n");
  assert.equal(doc.head, 3);
});

test("restore of a version that does not exist is a 404 fault", () => {
  const out = version(begun(), { op: "restore", n: 9 }, ctx(2 * S));
  assert.ok(out instanceof Fault && out.status === 404);
});

test("keep records the version the person kept", () => {
  const doc = run(begun(), [[{ op: "keep", n: 2 }, ctx(2 * S)]]).doc;
  assert.equal(doc.kept, 2);
});

/** Sixty edits a minute apart, each one its own version. */
function appends(doc: Doc, by = "you", from = 10): Doc {
  const ops = Array.from({ length: 60 }, (_, i): [Move, Ctx] => [
    by === "you" ? edit(`v${i}\n`) : { op: "put", text: `v${i}\n` },
    ctx((from + i * 61) * S, by),
  ]);
  return run(doc, ops).doc;
}

test("60 unnamed appends leave 50 unnamed, every named one, and the head", () => {
  const named = run(begun(), [
    [{ op: "check", name: "first draft" }, ctx(2 * S)],
    [edit("abc\n"), ctx(3 * S)],
  ]).doc;
  const doc = appends(named);
  assert.equal(doc.versions.filter((v) => v.name === undefined).length, 50);
  assert.ok(doc.versions.some((v) => v.name === "first draft"));
  assert.equal(doc.versions.at(-1)?.n, doc.head);
});

test("60 agent puts after the paste leave version 1", () => {
  const doc = appends(paste("a\n"), "agent");
  assert.equal(doc.versions[0]?.n, 1);
  assert.equal(doc.versions.length, 50);
});

test("the last human version before an agent version survives 60 more appends", () => {
  const mixed = run(begun(), [[{ op: "put", text: "agent\n" }, ctx(2 * S, "agent")]]).doc;
  const doc = appends(mixed);
  assert.ok(numbers(doc).includes(2));
});

test("a version a thread was made on survives 60 more appends", () => {
  const doc = appends({ ...begun(), spots: { c1: { n: 2, line: 0 } } });
  assert.ok(numbers(doc).includes(2));
});

test("after every op of a long random run, the version invariants hold", () => {
  const seed = { at: 11 };
  const next = (n: number) => {
    seed.at = (seed.at * 16_807) % 2_147_483_647;
    return seed.at % n;
  };
  const kinds = ["edit", "edit", "edit", "put", "undo", "redo", "restore", "check"] as const;
  const start = run(paste("start\n"), [
    [edit("one\n"), ctx(1 * S)],
    [edit("two\n"), ctx(100 * S)],
  ]).doc;
  const state: { doc: Doc; now: number; top: number; drops: number } = {
    doc: { ...start, spots: { c1: { n: 2, line: 0 } } },
    now: 200 * S,
    top: 3,
    drops: 0,
  };
  // Every n that was ever named, or ever stood next to a version by another author.
  const pinned = new Set([2]);
  for (const i of Array.from({ length: 600 }).keys()) {
    const kind = kinds[next(kinds.length)] ?? "edit";
    const by = next(4) === 0 ? "agent" : "you";
    const op: Move =
      kind === "edit" || kind === "put"
        ? { op: kind, text: `t${next(30)}\n` }
        : kind === "restore"
          ? { op: "restore", n: state.doc.versions[next(state.doc.versions.length)]?.n ?? 1 }
          : kind === "check"
            ? { op: "check", name: `c${i}` }
            : { op: kind };
    state.now += next(90) * S;
    const out = version(state.doc, op, ctx(state.now, by));
    if (out instanceof Fault) {
      continue;
    }
    const before = state.doc;
    const after = out.doc;
    state.doc = after;
    const list = numbers(after);
    const head = after.versions.find((v) => v.n === after.head);
    assert.equal(after.text, head?.text);
    assert.equal(new Set(list).size, list.length);
    assert.deepEqual(
      list,
      list.toSorted((a, b) => a - b),
    );
    assert.equal(list[0], 1);
    const last = list.at(-1) ?? 0;
    assert.ok(last >= state.top, "the tip's n never falls below a past n");
    const grew = last > state.top;
    state.top = last;
    const lost = numbers(before).filter((n) => !list.includes(n));
    assert.ok(lost.length === 0 || grew, "versions are dropped only on append");
    state.drops += lost.length;
    for (const v of before.versions.slice(0, -1)) {
      const now = after.versions.find((x) => x.n === v.n);
      assert.ok(!now || now.text === v.text, `version ${v.n} kept its text`);
      assert.deepEqual(now && { ...now, name: undefined }, now && { ...v, name: undefined });
    }
    for (const n of pinned) {
      assert.ok(list.includes(n), `version ${n} was dropped`);
    }
    for (const [j, v] of after.versions.entries()) {
      const near = [after.versions[j - 1], after.versions[j + 1]];
      if (v.name !== undefined || near.some((x) => x && x.by !== v.by)) {
        pinned.add(v.n);
      }
    }
  }
  assert.ok(pinned.size > 10, "the run made pinned versions to check");
  assert.ok(state.drops > 0, "the run reached the keep rule");
});
