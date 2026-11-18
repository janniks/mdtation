import { test } from "node:test";
import assert from "node:assert/strict";
import { badge, roam } from "./tabs.ts";

const moves: [string, string, number, number, number | null][] = [
  ["the right arrow goes to the next tab", "ArrowRight", 1, 3, 2],
  ["the right arrow on the last tab goes round to the first", "ArrowRight", 2, 3, 0],
  ["the left arrow goes to the previous tab", "ArrowLeft", 1, 3, 0],
  ["the left arrow on the first tab goes round to the last", "ArrowLeft", 0, 3, 2],
  ["Home goes to the first tab", "Home", 2, 3, 0],
  ["End goes to the last tab", "End", 0, 3, 2],
  ["another key moves nothing", "ArrowDown", 1, 3, null],
  ["no tabs move nowhere", "ArrowRight", 0, 0, null],
];

for (const [label, key, at, count, want] of moves) {
  test(label, () => {
    assert.equal(roam(key, at, count), want);
  });
}

const counts: [number, string][] = [
  [1, "1"],
  [9, "9"],
  [10, "9+"],
  [140, "9+"],
];

for (const [news, want] of counts) {
  test(`a count of ${news} reads ${want}`, () => {
    assert.equal(badge(news), want);
  });
}
