import { test } from "node:test";
import assert from "node:assert/strict";
import { action, jump } from "./keys.ts";

const cases: [string, string, boolean, boolean, string | null][] = [
  ["j scrolls down", "j", false, false, "down"],
  ["k scrolls up", "k", false, false, "up"],
  ["e edits the page", "e", false, false, "edit"],
  ["o opens a file", "o", false, false, "open"],
  ["n starts a new file", "n", false, false, "new"],
  ["s downloads markdown", "s", false, false, "save"],
  ["p prints", "p", false, false, "print"],
  ["? shows the keys", "?", false, false, "help"],
  ["h goes to the previous file", "h", false, false, "prev"],
  ["l goes to the next file", "l", false, false, "next"],
  ["{ is no key, since some layouts type it only with Alt", "{", false, false, null],
  ["[ is left to the comments", "[", false, false, null],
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

const jumps: [string, string, boolean, boolean, number | null][] = [
  ["1 goes to the first file", "1", false, false, 0],
  ["9 goes to the ninth file", "9", false, false, 8],
  ["0 is not a file", "0", false, false, null],
  ["a digit with a modifier is the browser's", "1", true, false, null],
  ["a digit typed in a field is text", "1", false, true, null],
];

for (const [label, key, mod, typing, want] of jumps) {
  test(label, () => {
    assert.equal(jump({ key, mod, typing }), want);
  });
}
