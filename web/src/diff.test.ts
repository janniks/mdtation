import { test } from "node:test";
import assert from "node:assert/strict";
import { diff, type Hunk } from "./diff.ts";

const cases: [string, string, string, Hunk[]][] = [
  ["an insert", "a\nc", "a\nb\nc", [{ at: 1, gone: [], came: ["b"] }]],
  ["a delete", "a\nb\nc", "a\nc", [{ at: 1, gone: ["b"], came: [] }]],
  ["a replace", "a\nb\nc", "a\nB\nc", [{ at: 1, gone: ["b"], came: ["B"] }]],
  ["equal texts", "a\nb", "a\nb", []],
  [
    "a moved block",
    "one\ntwo\nthree\nfour",
    "three\nfour\none\ntwo",
    [
      { at: 0, gone: ["one", "two"], came: [] },
      { at: 2, gone: [], came: ["one", "two"] },
    ],
  ],
  [
    "two edits far apart",
    "a\nb\nc\nd\ne",
    "A\nb\nc\nd\nE",
    [
      { at: 0, gone: ["a"], came: ["A"] },
      { at: 4, gone: ["e"], came: ["E"] },
    ],
  ],
  ["text added to an empty one", "", "a\nb", [{ at: 0, gone: [], came: ["a", "b"] }]],
  ["one line added to nothing", "", "a", [{ at: 0, gone: [], came: ["a"] }]],
  ["all text removed", "a\nb", "", [{ at: 0, gone: ["a", "b"], came: [] }]],
  [
    "a replace beside an insert",
    "a\nb\nc\nd",
    "a\nB\nX\nc\nd",
    [{ at: 1, gone: ["b"], came: ["B", "X"] }],
  ],
  [
    "two deletes with one line between",
    "a\nb\nc\nd\ne",
    "a\nc\ne",
    [
      { at: 1, gone: ["b"], came: [] },
      { at: 2, gone: ["d"], came: [] },
    ],
  ],
];

for (const [label, old, next, want] of cases) {
  test(`the diff of ${label} lists exactly the changed lines`, () => {
    assert.deepEqual(diff(old, next), want);
  });
}

test("a deleted sentence appears in gone", () => {
  const old = "# Plan\n\nWe ship in March.\nThe budget is fine.\n\nRisks: none.";
  const next = "# Plan\n\nWe ship in March.\n\nRisks: none.";
  assert.deepEqual(diff(old, next), [{ at: 3, gone: ["The budget is fine."], came: [] }]);
});

test("one edit at the top and one at the bottom of a 6,000-line file are two small hunks", () => {
  const old = Array.from({ length: 6000 }, (_, i) => `line ${i}`);
  const next = old.with(0, "top").with(5999, "bottom");
  assert.deepEqual(diff(old.join("\n"), next.join("\n")), [
    { at: 0, gone: ["line 0"], came: ["top"] },
    { at: 5999, gone: ["line 5999"], came: ["bottom"] },
  ]);
});

test("a change of more than a thousand lines is one hunk, so a pathological pair stays cheap", () => {
  const old = Array.from({ length: 3000 }, (_, i) => `a${i}`).join("\n");
  const next = Array.from({ length: 3000 }, (_, i) => `b${i}`).join("\n");
  const start = performance.now();
  const out = diff(old, next);
  assert.ok(performance.now() - start < 1000);
  assert.equal(out.length, 1);
  assert.equal(out[0]?.gone.length, 3000);
  assert.equal(out[0]?.came.length, 3000);
});

test("every hunk list rebuilds the new text from the old", () => {
  const seed = { at: 7 };
  const next = (n: number) => {
    seed.at = (seed.at * 16_807) % 2_147_483_647;
    return seed.at % n;
  };
  for (const _ of Array.from({ length: 300 })) {
    const a = Array.from({ length: next(12) }, () => "abc"[next(3)] ?? "a");
    const b = Array.from({ length: next(12) }, () => "abc"[next(3)] ?? "a");
    const hunks = diff(a.join("\n"), b.join("\n"));
    const walk = { built: [] as string[], from: 0, shift: 0 };
    for (const h of hunks) {
      const at = h.at - walk.shift;
      assert.deepEqual(a.slice(at, at + h.gone.length), h.gone);
      walk.built.push(...a.slice(walk.from, at), ...h.came);
      walk.from = at + h.gone.length;
      walk.shift += h.came.length - h.gone.length;
    }
    walk.built.push(...a.slice(walk.from));
    assert.deepEqual(walk.built, b);
    assert.ok(hunks.every((h) => h.gone.length + h.came.length > 0));
  }
});
