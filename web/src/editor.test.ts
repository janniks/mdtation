import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { apply, blank, plain } from "./apply.ts";
import { create, fit, lines } from "./editor.ts";
import { Fault, type Ctx } from "./wire.ts";

const ctx: Ctx = { now: 0, by: "you", agent: false, id: () => "f" };

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

const trips: [string, string][] = [
  ["the live blocks fixture, fence info strings whole", read("../fixtures/blocks.md")],
  ["the tour", read("../../test/tour.md")],
  ["a text with a byte order mark", "﻿# A\n\n- b\n"],
  ["a text with no final line break", "# A\n\nb"],
];

for (const [label, text] of trips) {
  test(`${label} reads back byte-identical with nothing edited`, () => {
    assert.equal(create(text).doc.toString(), text);
  });
}

test("windows line breaks read as plain ones, the same as an opened file stores them", () => {
  const text = "# A\r\n\r\nold Mac\rline\r\n";
  assert.equal(create(text).doc.toString(), plain(text));
  assert.equal(plain(text), "# A\n\nold Mac\nline\n");
});

test("typing at the end of a line of a former windows document adds no carriage return", () => {
  const opened = apply(blank, "", { op: "open", name: "a.md", text: "# A\r\n\r\nb\r\n" }, ctx);
  assert.ok(!(opened instanceof Fault));
  const state = create(opened.all.docs[0]?.text ?? "");
  const tr = state.update({ changes: { from: state.doc.line(3).to, insert: "c" } });
  assert.equal(tr.state.doc.toString(), "# A\n\nbc\n");
  const pasted = tr.state.update({ changes: { from: 0, insert: "x\r\ny\r\n" } });
  assert.equal(pasted.state.doc.toString(), "x\ny\n# A\n\nbc\n");
});

test("the fence info string of a live block survives whole", () => {
  assert.match(
    create(read("../fixtures/blocks.md")).doc.toString(),
    /^```chart bar id=sales title="Sales by month"$/m,
  );
});

test("a one-word edit changes one line and reports one change on that line", () => {
  const text = read("../../test/tour.md");
  const state = create(text);
  const at = state.doc.line(19).to;
  const tr = state.update({ changes: { from: at, insert: " word" } });
  const after = tr.state.doc.toString().split("\n");
  const before = text.split("\n");
  assert.deepEqual(
    after.flatMap((l, i) => (l === before[i] ? [] : [i])),
    [18],
  );
  assert.deepEqual(lines(state.doc, tr.changes, tr.state.doc), [
    { from: 18, to: 19, lines: ["3. Third word"] },
  ]);
});

test("a rewrite from outside keeps the caret in its block", () => {
  const text = read("../../test/tour.md");
  const state = create(text).update({ selection: { anchor: create(text).doc.line(19).to } }).state;
  const next = text.replace("# mdtation tour", "# The mdtation tour, rewritten");
  const moved = state.update(fit(state, next)).state;
  assert.equal(moved.doc.toString(), next);
  const caret = moved.doc.lineAt(moved.selection.main.head);
  assert.equal(caret.text, "3. Third");
  assert.equal(moved.selection.main.head, caret.to);
});
