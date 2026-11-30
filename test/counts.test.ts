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
const body = (rows: string[]) => rows.slice(2, 23).map((r) => r.slice(2));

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

describe("page and scroll keys", () => {
  test(
    "5 ctrl+d moves the window five rows; the caret keeps its row",
    { skip: !usable },
    async () => {
      const [before, after] = await Promise.all([
        real(file, 80, 24, ["keys:12j"]),
        real(file, 80, 24, ["keys:12j", "keys:5\x04"]),
      ]);
      assert.deepEqual(body(after).slice(0, -5), body(before).slice(5));
      assert.equal(caret(after), caret(before));
    },
  );

  test("5 ctrl+d then 5 ctrl+u gives the first screen again", { skip: !usable }, async () => {
    const [before, after] = await Promise.all([
      real(file, 80, 24, []),
      real(file, 80, 24, ["keys:5\x04", "keys:5\x15"]),
    ]);
    assert.deepEqual(after, before);
  });

  test("3 ctrl+e equals ctrl+e three times", { skip: !usable }, async () => {
    const [one, three] = await Promise.all([
      real(file, 80, 24, ["keys:3\x05"]),
      real(file, 80, 24, ["keys:\x05\x05\x05"]),
    ]);
    assert.deepEqual(one, three);
  });

  test("9999 ctrl+d ends on the last line, as fast as one page", { skip: !usable }, async () => {
    let t = Date.now();
    await real(file, 80, 24, ["keys:\x04"]);
    const page = Date.now() - t;
    t = Date.now();
    const rows = await real(file, 80, 24, ["keys:9999\x04"]);
    const all = Date.now() - t;
    assert.match(rows[23]!, /Ln 282\/282/);
    assert.match(rows[21]!, /Paragraph 39 sentence 5/);
    assert.ok(all - page < 2000, `${all} ms against ${page} ms for one page`);
  });
});
