import { test } from "node:test";
import assert from "node:assert/strict";
import { merge, patch } from "./patch.ts";
import { Fault } from "./wire.ts";

const cases: [string, string, string, { from: number; to: number; insert: string }][] = [
  ["an insert", "ac", "abc", { from: 1, to: 1, insert: "b" }],
  ["a delete", "abc", "ac", { from: 1, to: 2, insert: "" }],
  ["a replace", "one two three", "one 2 three", { from: 4, to: 7, insert: "2" }],
  ["equal texts", "same", "same", { from: 4, to: 4, insert: "" }],
  ["a repeated letter", "aaa", "aaaa", { from: 3, to: 3, insert: "a" }],
  ["an empty old text", "", "new", { from: 0, to: 0, insert: "new" }],
];

for (const [label, old, next, want] of cases) {
  test(`the patch for ${label} spans only what changed`, () => {
    assert.deepEqual(patch(old, next), want);
  });
}

// A seeded generator, so a failure repeats.
function random(seed: number): () => number {
  const state = { seed };
  return () => {
    state.seed = (state.seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state.seed / 2_147_483_648;
  };
}

test("applying the patch to the old text gives the new one for 200 random pairs", () => {
  const next = random(7);
  const word = () => "ab\nc".slice(0, Math.floor(next() * 5)).repeat(Math.floor(next() * 4));
  for (const _ of Array.from({ length: 200 })) {
    const old = word() + word() + word();
    const fresh = word() + old.slice(Math.floor(next() * old.length)) + word();
    const { from, to, insert } = patch(old, fresh);
    assert.equal(old.slice(0, from) + insert + old.slice(to), fresh);
  }
});

const base = "# Plan\n\nWe ship within two weeks.\n\nThe budget is fine.\n\nRisks: none.\n";

const merges: [string, string, string, string][] = [
  [
    "edits on far apart lines",
    base.replace("two weeks", "by 1 March"),
    base.replace("budget is fine", "budget is tight"),
    "# Plan\n\nWe ship within by 1 March.\n\nThe budget is tight.\n\nRisks: none.\n",
  ],
  [
    "the person appending while the agent edits the top",
    base.replace("# Plan", "# The plan"),
    `${base}\nNew section.\n`,
    "# The plan\n\nWe ship within two weeks.\n\nThe budget is fine.\n\nRisks: none.\n\nNew section.\n",
  ],
  ["no change on the tip", base.replace("none", "some"), base, base.replace("none", "some")],
  ["no change by the writer", base, base.replace("none", "some"), base.replace("none", "some")],
];

for (const [label, mine, theirs, want] of merges) {
  test(`a merge of ${label} keeps both`, () => {
    assert.equal(merge(base, mine, theirs), want);
  });
}

test("a merge of two edits on the same line is a 409 fault", () => {
  const out = merge(
    base,
    base.replace("two weeks", "by 1 March"),
    base.replace("two weeks", "three weeks"),
  );
  assert.ok(out instanceof Fault);
  assert.equal(out.status, 409);
});

test("a merge of two different words on the same line is a 409 fault", () => {
  const out = merge(base, base.replace("ship", "launch"), base.replace("weeks", "days"));
  assert.ok(out instanceof Fault);
});

const edges: [string, string, string, string, string | 409][] = [
  ["an empty base, only the writer adds", "", "a\n", "", "a\n"],
  ["an empty base, both add", "", "a\n", "b\n", 409],
  ["no final newline, far apart lines", "a\nb\nc", "A\nb\nc", "a\nb\nC", "A\nb\nC"],
  ["no final newline, a line added at the end", "a\nb\nc", "A\nb\nc", "a\nb\nc\nd", "A\nb\nc\nd"],
  ["a final newline added and the top edited", "a\nb\nc", "a\nb\nc\n", "A\nb\nc", "A\nb\nc\n"],
];

for (const [label, old, mine, theirs, want] of edges) {
  test(`a merge with ${label} gives ${want === 409 ? "a 409 fault" : "both"}`, () => {
    const out = merge(old, mine, theirs);
    if (want === 409) {
      assert.ok(out instanceof Fault && out.status === 409);
      return;
    }
    assert.equal(out, want);
  });
}
