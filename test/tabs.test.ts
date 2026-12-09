/**
 * Tabs (`.github/specs/tabs-DRAFT.md`) in a real terminal at 80x24, on `tour.md` and `sentences.md`.
 * With one tab, row 0 is the menu bar, 1 the crumb, 23 the status bar.
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { usable } from "./pty.ts";
import { real } from "./real.ts";

const two = ["test/tour.md", "test/fixtures/sentences.md"];
const caret = (rows: string[]) => rows.find((r) => r.startsWith("> "));
const name = (rows: string[]) => rows[0]!.trim().split(/\s+/).at(-1);

describe("t, T and x", () => {
  test("t steps to the next file and round", { skip: !usable }, async () => {
    assert.equal(name(await real(two, 80, 24, [])), "tour.md");
    const next = await real(two, 80, 24, ["keys:t"]);
    assert.equal(name(next), "sentences.md");
    assert.equal(caret(next), "> # Sentences");
    assert.equal(name(await real(two, 80, 24, ["keys:t", "keys:t"])), "tour.md");
    assert.equal(name(await real(two, 80, 24, ["keys:T"])), "sentences.md");
  });

  test("each tab keeps its place", { skip: !usable }, async () => {
    const rows = await real(two, 80, 24, ["keys:10G", "keys:t", "keys:t"]);
    assert.match(rows[23]!, /^ Ln 10\/53/);
  });

  test("a count on t is a place", { skip: !usable }, async () => {
    assert.equal(name(await real(two, 80, 24, ["keys:2t"])), "sentences.md");
    const none = await real(two, 80, 24, ["keys:7t"]);
    assert.equal(name(none), "tour.md");
    assert.match(none[23]!, /NO TAB 7$/);
  });

  test("the search query is one for all tabs", { skip: !usable }, async () => {
    const rows = await real(two, 80, 24, ["keys:/sentence 3\r", "keys:t", "keys:n"]);
    assert.equal(caret(rows), "> Paragraph 0 sentence 3 is short.");
    assert.match(rows[23]!, /1 OF 40$/);
  });

  test("the same file twice is one tab", { skip: !usable }, async () => {
    const rows = await real(["test/tour.md", "test/tour.md"], 80, 24, ["keys:t"]);
    assert.match(rows[23]!, /ONE TAB$/);
  });

  test("x closes the front tab, not the last one", { skip: !usable }, async () => {
    assert.equal(name(await real(two, 80, 24, ["keys:x"])), "sentences.md");
    const last = await real(two, 80, 24, ["keys:x", "keys:x"]);
    assert.match(last[23]!, /LAST TAB {2}q to quit$/);
  });
});

describe("tabs in the back", () => {
  test(
    "an agent's comment lands in its tab while another is in front",
    { skip: !usable },
    async () => {
      const rows = await real(two, 80, 24, [
        "keys:t",
        'cli:["add","agent note","--line","10"]',
        "keys:t",
        "keys:]",
      ]);
      assert.match(rows[23]!, /^ Ln 10\/53 {2}1 comment/);
    },
  );
});
