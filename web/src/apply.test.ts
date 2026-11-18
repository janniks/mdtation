import { test } from "node:test";
import assert from "node:assert/strict";
import { apply, blank, idle, LIMIT } from "./apply.ts";
import { record } from "./parse.ts";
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

/** Three files a.md, b.md, c.md, with c.md in front. */
function three(): Session {
  return run(blank, [
    ["", open("a.md"), ctx(1)],
    ["", open("b.md"), ctx(2)],
    ["", open("c.md"), ctx(3)],
  ]).all;
}

test("open keeps a path but drops parts that climb out or hide characters", () => {
  const { all } = run(blank, [["", open("../notes/\u0007api.md"), ctx(1)]]);
  assert.equal(all.docs[0]?.name, "notes/api.md");
});

test("rename to a name another file has is a 409 fault", () => {
  const all = three();
  const out = apply(all, all.front, { op: "rename", name: "a.md" }, ctx(4));
  assert.ok(out instanceof Fault);
  assert.equal(out.status, 409);
});

const renames: [string, string, number | string][] = [
  ["a free name", "notes/c.md", "notes/c.md"],
  ["its own name", "c.md", "c.md"],
  ["a name that climbs out", "../c.md", 400],
  ["a name with a control character", "c\u0007.md", 400],
  ["an empty name", " ", 400],
];

for (const [label, name, want] of renames) {
  test(`rename to ${label} gives ${want}`, () => {
    const all = three();
    const out = apply(all, all.front, { op: "rename", name }, ctx(4));
    if (typeof want === "number") {
      assert.ok(out instanceof Fault);
      assert.equal(out.status, want);
      return;
    }
    assert.ok(!(out instanceof Fault));
    assert.equal(out.all.docs.at(-1)?.name, want);
  });
}

test("close removes the file and its versions, keeps it as the spare, and its events keep the old name", () => {
  const before = three();
  const [a] = before.docs;
  const { all } = run(before, [
    [a?.id ?? "", { op: "put", text: "x\n" }, ctx(4, "agent")],
    [a?.id ?? "", { op: "close" }, ctx(5)],
  ]);
  assert.deepEqual(
    all.docs.map((d) => d.name),
    ["b.md", "c.md"],
  );
  assert.equal(all.spare?.name, "a.md");
  assert.deepEqual(
    all.spare?.versions.map((v) => v.text),
    ["a\n", "x\n"],
  );
  assert.deepEqual(
    all.events.map((e) => [e.file, e.gone, e.event]),
    [[a?.id, "a.md", "write"]],
  );
});

const closes: [string, number, string][] = [
  ["the front file in the middle", 1, "c.md"],
  ["the last file", 2, "b.md"],
  ["a file behind", 0, "c.md"],
];

for (const [label, at, want] of closes) {
  test(`closing ${label} leaves ${want} in front`, () => {
    const opened = three();
    const id = opened.docs[at]?.id ?? "";
    const fronted = run(opened, [[id, { op: "front" }, ctx(4)]]).all;
    const all = run(at === 0 ? opened : fronted, [[id, { op: "close" }, ctx(5)]]).all;
    assert.equal(all.docs.find((d) => d.id === all.front)?.name, want);
  });
}

test("closing the only file leaves an empty session", () => {
  const opened = run(blank, [["", open("a.md"), ctx(1)]]).all;
  const { all } = run(opened, [[opened.front, { op: "close" }, ctx(2)]]);
  assert.deepEqual([all.docs.length, all.front], [0, ""]);
});

test("back brings the closed file to the front with its versions and threads, once", () => {
  const before = three();
  const [a] = before.docs;
  const id = a?.id ?? "";
  const { all } = run(before, [
    [id, { op: "put", text: "x\n" }, ctx(4, "agent")],
    [id, { op: "add", text: "why?", line: 0 }, ctx(5)],
    [id, { op: "close" }, ctx(6)],
    ["", { op: "back" }, ctx(7)],
  ]);
  const doc = all.docs.at(-1);
  assert.equal(all.front, id);
  assert.equal(doc?.versions.length, 2);
  assert.equal(doc?.file.comments[0]?.text, "why?");
  assert.equal(all.spare, undefined);
  const again = apply(all, "", { op: "back" }, ctx(8));
  assert.ok(again instanceof Fault);
  assert.equal(again.status, 404);
});

test("back gives a number when the name was taken while the file was closed", () => {
  const before = three();
  const id = before.front;
  const { all } = run(before, [
    [id, { op: "close" }, ctx(4)],
    ["", open("c.md"), ctx(5)],
    ["", { op: "back" }, ctx(6)],
  ]);
  assert.deepEqual(
    all.docs.map((d) => d.name),
    ["a.md", "b.md", "c.md", "c-2.md"],
  );
});

test("an agent put on a background file raises its news by one, on the front file by none", () => {
  const before = three();
  const [a, , c] = before.docs.map((d) => d.id);
  const { all } = run(before, [
    [a ?? "", { op: "put", text: "x\n" }, ctx(4, "agent")],
    [c ?? "", { op: "put", text: "y\n" }, ctx(5, "agent")],
  ]);
  assert.deepEqual(
    all.docs.map((d) => d.news),
    [1, 0, 0],
  );
});

test("agent replies and versions add up, and the person's own work never counts", () => {
  const before = three();
  const a = before.docs[0]?.id ?? "";
  const opened = run(before, [
    [a, { op: "front" }, ctx(4)],
    [a, { op: "add", text: "why?", line: 0 }, ctx(5)],
  ]).all;
  const top = opened.docs[0]?.file.comments[0]?.id ?? "";
  const c = opened.docs[2]?.id ?? "";
  const { all } = run(opened, [
    [c, { op: "front" }, ctx(6)],
    [a, { op: "add", text: "because", re: top }, ctx(7, "agent")],
    [a, { op: "put", text: "x\n" }, ctx(8, "agent")],
    [a, { op: "put", text: "y\n" }, ctx(9, "agent")],
    [a, { op: "edit", text: "z\n" }, ctx(10)],
    [a, { op: "put", text: "z\n" }, ctx(11, "agent")],
  ]);
  assert.equal(all.docs[0]?.news, 3);
});

test("front sets news to 0", () => {
  const before = three();
  const a = before.docs[0]?.id ?? "";
  const { all } = run(before, [
    [a, { op: "put", text: "x\n" }, ctx(4, "agent")],
    [a, { op: "front" }, ctx(5)],
  ]);
  assert.equal(all.front, a);
  assert.equal(all.docs[0]?.news, 0);
});

test("a file the agent opens stays behind the one in front, marked", () => {
  const before = three();
  const { all } = run(before, [["", open("d.md"), ctx(4, "agent")]]);
  assert.equal(all.front, before.front);
  assert.equal(all.docs.at(-1)?.news, 1);
});

/** A seeded generator, so a failure repeats. */
function random(seed: number): (n: number) => number {
  const state = { seed };
  return (n) => {
    state.seed = (state.seed * 16_807) % 2_147_483_647;
    return state.seed % n;
  };
}

const LONG = `${"n".repeat(197)}.md`;

test("after any run of file, version and thread ops, by the person or the agent, the session stores and loads again as it was", () => {
  const pick = random(42);
  const pool = [
    "a.md",
    "b.md",
    "dir/a.md",
    "a-2.md",
    "../a.md",
    LONG,
    "x".repeat(260),
    " c\\d.md",
    "caf\u00e9.md",
  ];
  const kinds = ["open", "open", "close", "rename", "back", "front", "put", "add", "edit"] as const;
  Array.from({ length: 3000 }).reduce<Session>((all, _, i) => {
    const kind = kinds[pick(kinds.length)] ?? "open";
    const id = all.docs[pick(Math.max(all.docs.length, 1))]?.id ?? "";
    const name = pool[pick(pool.length)] ?? "a.md";
    const at = ctx(i, pick(2) === 0 ? "you" : "agent");
    const ops: Record<typeof kind, Op> = {
      open: open(name),
      rename: { op: "rename", name },
      close: { op: "close" },
      back: { op: "back" },
      front: { op: "front" },
      put: { op: "put", text: `v${i}\n` },
      add: { op: "add", text: `note ${i}`, line: 0 },
      edit: { op: "edit", text: `e${i}\n` },
    };
    const out = apply(all, id, ops[kind], at);
    const next = out instanceof Fault ? all : out.all;
    const names = next.docs.map((d) => d.name);
    const live = new Set(next.docs.map((d) => d.id));
    assert.equal(new Set(names).size, names.length, `step ${i}: ${names.join(", ")}`);
    assert.ok(
      next.docs.some((d) => d.id === next.front) || (next.front === "" && next.docs.length === 0),
      `step ${i}: front ${next.front}`,
    );
    assert.ok(next.docs.length <= 20);
    assert.ok(names.every((n) => Array.from(n).length <= 200));
    assert.equal(
      next.docs.find((d) => d.id === next.front)?.news ?? 0,
      0,
      `step ${i}: news in front`,
    );
    assert.ok(next.docs.every((d) => Number.isInteger(d.news) && d.news >= 0));
    assert.ok(
      next.events.every((e) => live.has(e.file) === (e.gone === undefined)),
      `step ${i}: gone`,
    );
    assert.ok(!next.spare || !live.has(next.spare.id), `step ${i}: spare is open`);
    const stored = record(JSON.parse(JSON.stringify(next)));
    assert.ok(
      !(stored instanceof Fault),
      `step ${i}: ${stored instanceof Fault ? stored.message : ""}`,
    );
    assert.deepEqual(stored.all, JSON.parse(JSON.stringify(next)), `step ${i}: loads as it was`);
    return next;
  }, blank);
});

test("back takes the closed mark off the file's events", () => {
  const before = three();
  const id = before.front;
  const { all } = run(before, [
    [id, { op: "check", name: "draft" }, ctx(4)],
    [id, { op: "close" }, ctx(5)],
    ["", { op: "back" }, ctx(6)],
    [id, { op: "rename", name: "new.md" }, ctx(7)],
  ]);
  assert.deepEqual(
    all.events.map((e) => e.gone),
    [undefined],
  );
});

const big = "x".repeat(LIMIT);

const limits: [string, (all: Session, id: string) => Op][] = [
  ["open", () => open("big.md", `${big}y`)],
  ["edit", () => ({ op: "edit", text: `${big}y` })],
  ["put", () => ({ op: "put", text: `${big}y` })],
];

for (const [label, make] of limits) {
  test(`${label} past ${LIMIT} characters is a 413 fault and changes nothing`, () => {
    const all = three();
    const out = apply(all, all.front, make(all, all.front), ctx(9));
    assert.ok(out instanceof Fault);
    assert.equal(out.status, 413);
  });
}

test("open and edit at exactly the limit are allowed", () => {
  const all = three();
  assert.ok(!(apply(all, "", open("big.md", big), ctx(9)) instanceof Fault));
  assert.ok(!(apply(all, all.front, { op: "edit", text: big }, ctx(9)) instanceof Fault));
});

test("closing a file keeps the names of its checkpoints apart from its own", () => {
  const before = three();
  const { all } = run(before, [
    [before.front, { op: "check", name: "draft" }, ctx(4)],
    [before.front, { op: "close" }, ctx(5)],
  ]);
  const [event] = all.events;
  assert.ok(event?.event === "check");
  assert.deepEqual([event.name, event.gone], ["draft", "c.md"]);
});

const untitled = open("untitled.md", "");

test("open takes an empty text as an untitled file in front, marked to follow its heading", () => {
  const { all } = run(blank, [["", untitled, ctx(1)]]);
  const doc = all.docs[0];
  assert.deepEqual(
    [doc?.name, doc?.text, doc?.auto, all.front],
    ["untitled.md", "", true, doc?.id],
  );
});

test("a second untitled file gets a number", () => {
  const { all } = run(three(), [
    ["", untitled, ctx(4)],
    ["", untitled, ctx(5)],
  ]);
  assert.deepEqual(
    all.docs.slice(-2).map((d) => d.name),
    ["untitled.md", "untitled-2.md"],
  );
});

test("an untitled file past the 20th is a 409 fault", () => {
  const full = run(
    blank,
    Array.from({ length: 20 }, (_, i): [string, Op, Ctx] => ["", open(`f${i}.md`), ctx(i)]),
  ).all;
  const out = apply(full, "", untitled, ctx(21));
  assert.ok(out instanceof Fault);
  assert.equal(out.status, 409);
});

test("an untitled file takes its first heading as its name while it has one, with a number on a clash", () => {
  const opened = run(three(), [["", untitled, ctx(4)]]).all;
  const id = opened.front;
  const named = run(opened, [[id, { op: "edit", text: "# Plan\n" }, ctx(5)]]).all;
  assert.equal(named.docs.at(-1)?.name, "Plan.md");
  const typed = run(named, [[id, { op: "edit", text: "# Plan B\n" }, ctx(6)]]).all;
  assert.equal(typed.docs.at(-1)?.name, "Plan B.md");
  const clash = run(typed, [[id, { op: "edit", text: "# a\n" }, ctx(7)]]).all;
  assert.equal(clash.docs.at(-1)?.name, "a-2.md");
});

test("a file named by hand keeps its name when its heading changes", () => {
  const opened = run(blank, [["", untitled, ctx(1)]]).all;
  const id = opened.front;
  const { all } = run(opened, [
    [id, { op: "rename", name: "mine.md" }, ctx(2)],
    [id, { op: "edit", text: "# Plan\n" }, ctx(3)],
  ]);
  assert.deepEqual([all.docs[0]?.name, all.docs[0]?.auto], ["mine.md", undefined]);
});

test("a file opened under its own name never follows its heading", () => {
  const opened = run(blank, [["", open("plan.md"), ctx(1)]]).all;
  const { all } = run(opened, [[opened.front, { op: "edit", text: "# Other\n" }, ctx(2)]]);
  assert.equal(all.docs[0]?.name, "plan.md");
});

test("a file opened over a lone empty untitled file takes its place", () => {
  const opened = run(blank, [["", untitled, ctx(1)]]).all;
  const { all } = run(opened, [["", open("plan.md"), ctx(2)]]);
  assert.deepEqual(
    all.docs.map((d) => d.name),
    ["plan.md"],
  );
  assert.equal(all.front, all.docs[0]?.id);
});

test("a typed untitled file stays when another opens", () => {
  const opened = run(blank, [["", untitled, ctx(1)]]).all;
  const { all } = run(opened, [
    [opened.front, { op: "edit", text: "words\n" }, ctx(2)],
    ["", open("plan.md"), ctx(3)],
  ]);
  assert.deepEqual(
    all.docs.map((d) => d.name),
    ["untitled.md", "plan.md"],
  );
});

test("closing an empty untitled file leaves the spare as it was", () => {
  const before = run(three(), [[three().front, { op: "close" }, ctx(4)]]).all;
  const opened = run(before, [["", untitled, ctx(5)]]).all;
  const { all } = run(opened, [[opened.front, { op: "close" }, ctx(6)]]);
  assert.equal(all.spare?.name, "c.md");
  assert.equal(all.docs.length, 2);
});

test("idle is an empty untitled file nobody typed into", () => {
  const opened = run(blank, [["", untitled, ctx(1)]]).all;
  const typed = run(opened, [[opened.front, { op: "edit", text: "x" }, ctx(2)]]).all;
  const plan = run(blank, [["", open("plan.md", ""), ctx(1)]]).all;
  assert.deepEqual(
    [opened, typed, plan].map((s) => s.docs[0] !== undefined && idle(s.docs[0])),
    [true, false, false],
  );
});
