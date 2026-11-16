import { test } from "node:test";
import assert from "node:assert/strict";
import { apply, blank } from "./apply.ts";
import { Fault, type Ctx, type Op, type Out, type Session } from "./wire.ts";

function ctx(now: number, by = "you"): Ctx {
  const count = { n: 0 };
  return { now, by, agent: by !== "you", id: () => `id${now}-${++count.n}` };
}

/** Applies the ops in order, each to the file `id` names, and fails on the first fault. */
function run(all: Session, ops: [string, Op, Ctx][]): Out {
  return ops.reduce<Out>(
    (out, [id, op, at]) => {
      const next = apply(out.all, id, op, at);
      assert.ok(!(next instanceof Fault), `${op.op}: ${next instanceof Fault ? next.message : ""}`);
      return { all: next.all, events: [...out.events, ...next.events] };
    },
    { all, events: [] },
  );
}

const open = (name: string, text = "a\n"): Op => ({ op: "open", name, text });

test("blank then open then put gives one more version, head on it, text equal", () => {
  const opened = run(blank, [["", open("plan.md"), ctx(0)]]).all;
  const id = opened.front;
  const { all } = run(opened, [[id, { op: "put", text: "b\n" }, ctx(1000, "agent")]]);
  const doc = all.docs[0];
  assert.equal(doc?.versions.length, 2);
  assert.equal(doc?.head, 2);
  assert.equal(doc?.text, "b\n");
  assert.equal(doc?.name, "plan.md");
});

test("open adds a file in front with the paste as version 1", () => {
  const { all } = run(blank, [["", open("plan.md"), ctx(5)]]);
  assert.deepEqual(all.docs, [
    {
      id: "id5-1",
      name: "plan.md",
      text: "a\n",
      file: { comments: [], marks: [] },
      spots: {},
      versions: [{ n: 1, at: 5, by: "you", began: 5, text: "a\n" }],
      head: 1,
      kept: 1,
      news: 0,
    },
  ]);
  assert.equal(all.front, "id5-1");
});

test("open and put store windows line breaks as plain ones", () => {
  const opened = run(blank, [["", open("plan.md", "a\r\nb\r\n"), ctx(0)]]).all;
  assert.equal(opened.docs[0]?.text, "a\nb\n");
  assert.equal(opened.docs[0]?.versions[0]?.text, "a\nb\n");
  const { all } = run(opened, [
    [opened.front, { op: "put", text: "a\r\nB\r\n", base: "a\r\nb\r\n" }, ctx(1, "agent")],
  ]);
  assert.equal(all.docs[0]?.text, "a\nB\n");
});

test("an op for an unknown file id is a 404 fault and changes nothing", () => {
  const { all } = run(blank, [["", open("plan.md"), ctx(0)]]);
  const out = apply(all, "nope", { op: "edit", text: "x" }, ctx(1));
  assert.ok(out instanceof Fault);
  assert.equal(out.status, 404);
  assert.equal(all.docs[0]?.text, "a\n");
});

test("events from ops on two files share one rising seq, and each names its file", () => {
  const two = run(blank, [
    ["", open("a.md"), ctx(1)],
    ["", open("b.md"), ctx(2)],
  ]).all;
  const [a, b] = two.docs.map((d) => d.id);
  const { all, events } = run(two, [
    [a ?? "", { op: "put", text: "x\n" }, ctx(3, "agent")],
    [b ?? "", { op: "put", text: "y\n" }, ctx(4, "agent")],
    [a ?? "", { op: "check", name: "done" }, ctx(5)],
  ]);
  assert.deepEqual(
    events.map((e) => [e.seq, e.file, e.event]),
    [
      [1, a, "write"],
      [2, b, "write"],
      [3, a, "check"],
    ],
  );
  assert.equal(all.seq, 3);
  assert.deepEqual(all.events, events);
});

const names: [string, string[], string][] = [
  ["a free name", [], "plan.md"],
  ["a taken name", ["plan.md"], "plan-2.md"],
  ["a name taken twice", ["plan.md", "plan-2.md"], "plan-3.md"],
  ["a path", ["notes/api.md"], "notes/api-2.md"],
];

for (const [label, taken, want] of names) {
  test(`opening a file under ${label} names it ${want}`, () => {
    const before = run(
      blank,
      taken.map((name, i) => ["", open(name), ctx(i)]),
    ).all;
    const { all } = run(before, [["", open(taken[0] ?? "plan.md"), ctx(99)]]);
    assert.equal(all.docs.at(-1)?.name, want);
  });
}

test("a 21st file is a 409 fault", () => {
  const full = run(
    blank,
    Array.from({ length: 20 }, (_, i): [string, Op, Ctx] => ["", open(`f${i}.md`), ctx(i)]),
  ).all;
  const out = apply(full, "", open("one-more.md"), ctx(21));
  assert.ok(out instanceof Fault);
  assert.equal(out.status, 409);
});

test("allow lets a file load remote images", () => {
  const opened = run(blank, [["", open("plan.md"), ctx(0)]]).all;
  const { all } = run(opened, [[opened.front, { op: "allow" }, ctx(1)]]);
  assert.equal(all.docs[0]?.images, true);
});
