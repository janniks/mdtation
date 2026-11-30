/**
 * Empty screen: no blank rows while text is off screen. Each block guards one cause.
 * A: `hold` kept blank rows under the last line while text was hidden above (resize, reload, toggles).
 * B: `hold` kept blank rows above the first line (the page got shorter above the cursor).
 * C: `fit` never refilled once the caret had a row (rows that went away: notes, toggles).
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { end, fit, gap, hold, pin, type Caret } from "../src/core/caret.ts";
import { createViewport, type Viewport } from "../src/core/viewport.ts";
import { usable } from "./pty.ts";
import { real } from "./real.ts";

const one = () => 1;
const vp = (height: number, more: Partial<Viewport> = {}): Viewport => ({
  ...createViewport(0, 0, 80, height),
  ...more,
});

/** Blank rows the window starting at `top` shows while text is off screen above it. */
function wasted(v: Viewport, top: Caret, total: number, rows: (l: number) => number): number {
  const above = gap(pin({ line: v.first ?? 0, seg: 0 }, total, rows), top, rows);
  const left = gap(top, end(total, rows), rows) + 1;
  return Math.max(0, -top.seg) + (above > 0 ? Math.max(0, v.height - left) : 0);
}

describe("A: a taller window", () => {
  test("refills from above when the cursor sat at the end (53 lines, 21 rows to 57)", () => {
    // tour.md, 80x24, G: cursor line 52 on row 20. Then the terminal grows to 80x60.
    const top = hold(vp(57), { line: 52, seg: 0 }, 20, 53, one);
    assert.equal(wasted(vp(57), top, 53, one), 0, `top ${JSON.stringify(top)}`);
  });

  test("real terminal: tour.md, G, then 80x24 grows to 80x60", { skip: !usable }, async () => {
    const rows = await real("test/tour.md", 80, 24, ["keys:G", "size:80x60"]);
    // All 53 lines fit in the 57 body rows, so the page starts at its first line.
    assert.ok(rows[2]!.includes("# mdtation tour"), `first row: "${rows[2]}"`);
  });
});

describe("B: a page that got shorter", () => {
  test("starts at its first line (cursor row 30, 12 lines left)", () => {
    assert.deepEqual(hold(vp(37), { line: 11, seg: 0 }, 30, 12, one), { line: 0, seg: 0 });
  });

  test("real terminal: a 3-line file rewritten to a longer one", { skip: !usable }, async () => {
    const rows = await real("test/fixtures/tiny.md", 120, 40, [
      "write:test/fixtures/front-short.md",
    ]);
    assert.ok(
      rows.some((r) => r.includes("Aim for few lines")),
      `only ${rows.slice(2, -1).filter((r) => r.trim()).length} of 37 body rows hold text`,
    );
  });
});

describe("C: rows that went away under the window", () => {
  test("fit refills after a cursor move too (the caret has a screen row)", () => {
    // 53 one-row lines, window top on line 32 of a 57-row window: 36 blank rows; then `k`.
    const v = vp(57, { offset: 32, cursor: 51 });
    const top = fit(v, { line: 51, seg: 0 }, 53, one, 19);
    assert.equal(wasted(v, top, 53, one), 0, `top ${JSON.stringify(top)}`);
  });
});
