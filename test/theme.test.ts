import { strict as assert } from "node:assert";
import { test } from "node:test";
import { ease, mix } from "../src/core/theme.ts";

test("mix walks from one color to the other", () => {
  assert.equal(mix("#000000", "#ffffff", 0), "#000000");
  assert.equal(mix("#000000", "#ffffff", 1), "#ffffff");
  assert.equal(mix("#102030", "#304050", 0.5), "#203040");
});

test("ease clamps to 0..1 and is slow at both ends", () => {
  assert.equal(ease(-1), 0);
  assert.equal(ease(0.5), 0.5);
  assert.equal(ease(2), 1);
  assert.ok(ease(0.1) < 0.1 && ease(0.9) > 0.9);
});
