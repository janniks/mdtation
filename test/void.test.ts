/**
 * Empty screen: no blank rows while text is off screen. Each block guards one cause.
 * A: `hold` kept blank rows under the last line while text was hidden above (resize, reload, toggles).
 * B: `hold` kept blank rows above the first line (the page got shorter above the cursor).
 * C: `fit` never refilled once the caret had a row (rows that went away: notes, toggles).
 * D: `render` stopped reading 2 x height lines below the top, so hidden lines starved the frame;
 *    and the caret mark was drawn by a line count.
 * E: `print` gave the frame one row per source line, so wrapped rows pushed the end off.
 * F: the caret could rest on hidden front matter (cursor up, or a toggle that hid its line).
 * G: page keys stepped source lines, not screen rows, so wrapped text skipped unseen rows.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { end, fit, gap, hold, pin, type Caret } from "../src/core/caret.ts";
import { parseDocument } from "../src/core/document.ts";
import { render, span } from "../src/core/renderer.ts";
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

describe("D: the frame", () => {
  const files = [
    "test/fixtures/front-short.md",
    "test/fixtures/issue2-wrap.md",
    "test/fixtures/issue9-lists.md",
    "test/fixtures/issue9-merge.md",
    "test/fixtures/sentences.md",
    "test/tour.md",
  ];
  const sizes = [
    [80, 21],
    [120, 37],
    [200, 57],
    [60, 27],
    [90, 47],
  ] as const;
  for (const file of files) {
    for (const flow of [false, true]) {
      test(`fills the window at every top line: ${file}${flow ? ", flow on" : ""}`, () => {
        const doc = parseDocument(readFileSync(file, "utf-8"));
        for (const [width, height] of sizes) {
          for (let offset = 0; offset < doc.lines.length; offset++) {
            const v = createViewport(offset, offset, width, height);
            let left = 0;
            for (let l = offset; l < doc.lines.length; l++) left += span(doc, l, v, { flow });
            assert.equal(
              render(doc, v, { flow }).length,
              Math.min(height, left),
              `${width}x${height}, top line ${offset + 1}`,
            );
          }
        }
      });
    }
  }

  test("the caret mark shows on a cursor line further down than the window has rows", () => {
    // Flow on: 7 source lines make 2 rows, so line 122 is on screen in a 57-row window from the top.
    const doc = parseDocument(readFileSync("test/fixtures/sentences.md", "utf-8"));
    const frame = render(doc, createViewport(0, 121, 200, 57), { flow: true });
    assert.ok(
      frame.some((r) => r.startsWith(">")),
      "no row carries the caret",
    );
  });

  test("real terminal: flow on fills the window", { skip: !usable }, async () => {
    const rows = await real("test/fixtures/sentences.md", 200, 30, [
      "keys:/",
      "keys:flow paragraphs",
      "keys:\r",
    ]);
    // 27 body rows: the heading, then a paragraph and a blank row each, 12 paragraphs deep.
    const n = rows.filter((r) => r.includes("Paragraph")).length;
    assert.ok(n >= 12, `${n} paragraphs on screen`);
  });
});

describe("E: print", () => {
  for (const file of ["test/fixtures/issue2-wrap.md", "test/fixtures/front-short.md"]) {
    test(`prints the last line of ${file} at 80 columns`, { skip: !usable }, () => {
      const out = spawnSync("bun", ["src/bin.ts", file, "print"], { encoding: "utf-8" }).stdout;
      const last = readFileSync(file, "utf-8").trimEnd().split("\n").at(-1)!.slice(0, 20);
      assert.ok(out.includes(last), `"${last}" is missing; ${out.split("\n").length - 1} rows out`);
    });
  }
});

describe("F: hidden front matter", () => {
  test("real terminal: cursor up at the top stays out of it", { skip: !usable }, async () => {
    const rows = await real("test/fixtures/front-short.md", 100, 20, ["keys:kk"]);
    assert.ok(!rows.some((r) => r.includes("human-reviewable")), rows.slice(1, 5).join(" / "));
  });

  test(
    "real terminal: hiding the fence under the caret keeps it out",
    { skip: !usable },
    async () => {
      // Settings: cycle Code fences twice, ticks to lines to hidden, with the caret on the opener.
      const rows = await real("test/fixtures/front-fence.md", 80, 16, [
        "keys:/",
        "keys:settings",
        "keys:\r",
        "keys:fences",
        "keys:\r",
        "keys:\r",
        "keys:\x1b",
      ]);
      assert.ok(rows[2]!.startsWith("> echo one"), rows.slice(1, 5).join(" / "));
    },
  );
});

/** Screen rows between the crumb and the footer, without the caret column. */
const body = (rows: string[]) => rows.slice(2, -1).map((r) => r.slice(2));

describe("G: page keys on wrapped text", () => {
  // 60 paragraphs of 3 rows at 80 columns, every word distinct.
  const file = join(mkdtempSync(join(tmpdir(), "mdt-page-")), "pages.md");
  const text = Array.from({ length: 60 }, (_, i) =>
    Array.from({ length: 40 }, (__, j) => `w${i}.${j}`).join(" "),
  );
  writeFileSync(file, `# Pages\n\n${text.join("\n\n")}\n`);

  test(
    "real terminal: ctrl+d turns the last row into the first, ctrl+u comes back",
    { skip: !usable },
    async () => {
      const start = body(await real(file, 80, 24, []));
      const down = body(await real(file, 80, 24, ["keys:\x04"]));
      assert.equal(down[0], start.at(-1));
      assert.deepEqual(body(await real(file, 80, 24, ["keys:\x04", "keys:\x15"])), start);
    },
  );
});
