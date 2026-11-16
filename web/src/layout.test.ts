import { test } from "node:test";
import assert from "node:assert/strict";
import { cycle, group, next, owner } from "./layout.ts";

// Blocks starting on lines 1, 3 and 7 (1-based), as `data-line` gives them.
const starts = [1, 3, 7];

const owners: [number, number | undefined][] = [
  [0, 1],
  [1, 1],
  [2, 3],
  [5, 3],
  [6, 7],
  [40, 7],
];

for (const [line, want] of owners) {
  test(`0-based line ${line} belongs to the block starting on line ${want}`, () => {
    assert.equal(owner(starts, line), want);
  });
}

test("a line above the first block belongs to the first block, and no blocks own nothing", () => {
  assert.equal(owner([4, 9], 0), 4);
  assert.equal(owner([], 3), undefined);
});

test("group keeps the given order within a block and leaves out threads with no block", () => {
  const blocks: Record<string, number> = { a: 3, b: 1, c: 3, d: 7 };
  const out = group(["a", "b", "c", "d", "e"], (id) => blocks[id]);
  assert.deepEqual(Array.from(out), [
    [3, ["a", "c"]],
    [1, ["b"]],
    [7, ["d"]],
  ]);
});

const steps: [string, string | undefined, 1 | -1, string | undefined][] = [
  ["nothing open, forward", undefined, 1, "a"],
  ["nothing open, back", undefined, -1, "c"],
  ["the middle, forward", "b", 1, "c"],
  ["the middle, back", "b", -1, "a"],
  ["the last, forward", "c", 1, undefined],
  ["the first, back", "a", -1, undefined],
  ["a thread no longer listed, forward", "gone", 1, "a"],
];

for (const [label, now, by, want] of steps) {
  test(`next from ${label} is ${want ?? "none"}`, () => {
    assert.equal(next(["a", "b", "c"], now, by), want);
  });
}

const cycles: [string | undefined, string | undefined][] = [
  [undefined, "a"],
  ["a", "b"],
  ["b", "c"],
  ["c", "a"],
  ["elsewhere", "a"],
];

for (const [now, want] of cycles) {
  test(`a click on a block with ${now ?? "nothing"} open opens ${want}`, () => {
    assert.equal(cycle(["a", "b", "c"], now), want);
  });
}

test("a click on a block with no threads opens nothing", () => {
  assert.equal(cycle([], undefined), undefined);
});
