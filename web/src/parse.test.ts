import { test } from "node:test";
import assert from "node:assert/strict";
import { record } from "./parse.ts";
import { Fault } from "./wire.ts";

const good: [string, unknown][] = [
  ["a plain record", { v: 1, name: "plan", text: "# Plan" }],
  ["a record that allows images", { v: 1, name: "plan", text: "# Plan", images: true }],
];

for (const [label, input] of good) {
  test(`${label} comes back as an equal document`, () => {
    assert.deepEqual(record(input), input);
  });
}

test("unknown fields are dropped from the document", () => {
  assert.deepEqual(record({ v: 1, name: "a", text: "b", extra: 1 }), {
    v: 1,
    name: "a",
    text: "b",
  });
});

const bad: [string, unknown, string][] = [
  ["not an object", "text", "record"],
  ["null", null, "record"],
  ["a missing version", { name: "a", text: "b" }, "v"],
  ["an unknown version", { v: 2, name: "a", text: "b" }, "v"],
  ["a missing name", { v: 1, text: "b" }, "name"],
  ["a numeric name", { v: 1, name: 3, text: "b" }, "name"],
  ["a missing text", { v: 1, name: "a" }, "text"],
  ["a text that is not a string", { v: 1, name: "a", text: [] }, "text"],
  ["images set to false", { v: 1, name: "a", text: "b", images: false }, "images"],
];

for (const [label, input, field] of bad) {
  test(`a record with ${label} is a 400 fault naming ${field}`, () => {
    const out = record(input);
    assert.ok(out instanceof Fault);
    assert.equal(out.status, 400);
    assert.match(out.message, new RegExp(`\\b${field}\\b`));
  });
}
