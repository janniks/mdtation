import { test } from "node:test";
import assert from "node:assert/strict";
import { action } from "./keys.ts";

const cases: [string, string, boolean, boolean, string | null][] = [
  ["j scrolls down", "j", false, false, "down"],
  ["k scrolls up", "k", false, false, "up"],
  ["e edits the page", "e", false, false, "edit"],
  ["o opens a file", "o", false, false, "open"],
  ["s downloads markdown", "s", false, false, "save"],
  ["p prints", "p", false, false, "print"],
  ["? shows the keys", "?", false, false, "help"],
  ["an unbound key does nothing", "x", false, false, null],
  ["a capital letter is not the shortcut", "J", false, false, null],
  ["a modifier leaves the browser's own shortcut alone", "p", true, false, null],
  ["typing in a field is never a shortcut", "j", false, true, null],
];

for (const [label, key, mod, typing, want] of cases) {
  test(label, () => {
    assert.equal(action({ key, mod, typing }), want);
  });
}
