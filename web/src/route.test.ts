import { test } from "node:test";
import assert from "node:assert/strict";
import { hash, mode, type Mode } from "./route.ts";

const modes: [string, Mode][] = [
  ["", { tag: "read" }],
  ["#edit", { tag: "edit" }],
  ["#v12", { tag: "peek", n: 12 }],
  ["#v", { tag: "read" }],
  ["#other", { tag: "read" }],
];

for (const [text, want] of modes) {
  test(`the hash "${text}" shows ${want.tag}, and that view writes its own hash back`, () => {
    assert.deepEqual(mode(text), want);
    assert.deepEqual(mode(`#${hash(want)}`), want);
  });
}
