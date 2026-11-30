/**
 * Counts in a real terminal (`.github/specs/counts.md`), on `sentences.md` (281 lines) at 80x24.
 * Rows: 0 is the menu bar, 1 the crumb, 2..22 the body, 23 the status bar.
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { usable } from "./pty.ts";
import { real } from "./real.ts";

const file = "test/fixtures/sentences.md";
const caret = (rows: string[]) => rows.findIndex((r) => r.startsWith("> "));

describe("G and g", () => {
  test("150G puts line 150 under the margin", { skip: !usable }, async () => {
    const rows = await real(file, 80, 24, ["keys:150G"]);
    assert.equal(rows[caret(rows)], "> Paragraph 21 sentence 0 is short.");
    assert.equal(caret(rows), 2 + 8);
  });

  test("281G leaves no empty row above the status bar", { skip: !usable }, async () => {
    const rows = await real(file, 80, 24, ["keys:281G"]);
    // Line 282 is the file's empty last line, so the window ends on it and holds no void.
    assert.match(rows[caret(rows)]!, /Paragraph 39 sentence 5/);
    assert.equal(caret(rows), 21, rows.slice(18).join(" / "));
  });

  test("the badge shows a pending count, Escape drops it", { skip: !usable }, async () => {
    assert.match((await real(file, 80, 24, ["keys:42"]))[23]!, /42$/);
    assert.match((await real(file, 80, 24, ["keys:42", "keys:\x1b"]))[23]!, /VIEW$/);
  });
});
