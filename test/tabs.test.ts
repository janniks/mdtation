/**
 * Tabs (`.github/specs/tabs-DRAFT.md`) in a real terminal at 80x24, on `tour.md` and `sentences.md`.
 * With one tab, row 0 is the menu bar, 1 the crumb, 23 the status bar; from two tabs on the strip is row 1.
 */
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { names, span } from "../src/core/tabs.ts";
import { usable } from "./pty.ts";
import { real } from "./real.ts";

const two = ["test/tour.md", "test/fixtures/sentences.md"];
const caret = (rows: string[]) => rows.find((r) => r.startsWith("> "));
/** The front file, by its caret line: each file here starts on its title. */
const name = (rows: string[]) => caret(rows)?.slice(4);

describe("t, T and x", () => {
  test("t steps to the next file and round", { skip: !usable }, async () => {
    assert.equal(name(await real(two, 80, 24, [])), "mdtation tour");
    const next = await real(two, 80, 24, ["keys:t"]);
    assert.equal(name(next), "Sentences");
    assert.equal(caret(next), "> # Sentences");
    assert.equal(name(await real(two, 80, 24, ["keys:t", "keys:t"])), "mdtation tour");
    assert.equal(name(await real(two, 80, 24, ["keys:T"])), "Sentences");
  });

  test("each tab keeps its place", { skip: !usable }, async () => {
    const rows = await real(two, 80, 24, ["keys:10G", "keys:t", "keys:t"]);
    assert.match(rows[23]!, /^ Ln 10\/53/);
  });

  test("a count on t is a place", { skip: !usable }, async () => {
    assert.equal(name(await real(two, 80, 24, ["keys:2t"])), "Sentences");
    const none = await real(two, 80, 24, ["keys:7t"]);
    assert.equal(name(none), "mdtation tour");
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
    assert.equal(name(await real(two, 80, 24, ["keys:x"])), "Sentences");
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

describe("names", () => {
  test("the shortest that tell the files apart", () => {
    assert.deepEqual(names(["/a/tour.md", "/b/notes.md"]), ["tour.md", "notes.md"]);
    assert.deepEqual(names(["/x/docs/README.md", "/x/site/README.md", "/x/a.md"]), [
      "docs/README.md",
      "site/README.md",
      "a.md",
    ]);
  });

  test("a long name is cut", () => {
    const [n] = names([`/a/${"long".repeat(10)}.md`]);
    assert.equal(n!.length, 24);
    assert.ok(n!.endsWith("…"));
  });
});

describe("span", () => {
  test("all fit from the start", () => {
    assert.equal(span([10, 10, 10], 2, 1, 40), 0);
  });

  test("the window moves just far enough to show the front tab", () => {
    assert.equal(span([10, 10, 10, 10], 3, 0, 25), 2);
    assert.equal(span([10, 10, 10, 10], 0, 2, 25), 0);
    assert.equal(span([10, 10, 10, 10, 10], 2, 1, 25), 1);
  });
});

/** Twelve files with names of different lengths, in a fresh folder. */
function twelve(): string[] {
  const dir = mkdtempSync(join(tmpdir(), "mdt-tabs-"));
  return Array.from({ length: 12 }, (_, i) => {
    const file = join(dir, `${String(i + 1).padStart(2, "0")}-${"n".repeat(3 + (i % 5))}.md`);
    writeFileSync(file, `# Page ${i + 1}\n\nText.\n`);
    return file;
  });
}

describe("the strip", () => {
  test("one file keeps today's screen", { skip: !usable }, async () => {
    const rows = await real("test/tour.md", 80, 24, []);
    assert.equal(rows[1], " mdtation tour");
  });

  test(
    "two files: names under the menu bar, the bar's end is free",
    { skip: !usable },
    async () => {
      const rows = await real(two, 80, 24, []);
      assert.equal(rows[1], " tour.md  sentences.md");
      assert.equal(rows[2], " mdtation tour");
      assert.equal(rows[0]!.trimEnd(), " File  View  Comments  Help");
      const one = await real(two, 80, 24, ["keys:x"]);
      assert.equal(one[1], " Sentences");
    },
  );

  test("many tabs: a window with a count at each end", { skip: !usable }, async () => {
    const files = twelve();
    const rows = await real(files, 80, 24, ["keys:7t"]);
    assert.ok(rows[1]!.startsWith(" ‹"), rows[1]);
    assert.match(rows[1]!, / 07-nnnn\.md /);
    assert.match(rows[1]!, /\d›$/);
    assert.ok(rows[1]!.length <= 80);
  });

  test(
    "a tab that changed in the back is marked, and nothing moves",
    { skip: !usable },
    async () => {
      const before = await real(two, 80, 24, ["keys:t"]);
      const after = await real(two, 80, 24, ["keys:t", "write:test/fixtures/tiny.md"]);
      assert.equal(after[1], " tour.md• sentences.md");
      assert.equal(after[1]!.indexOf("sentences"), before[1]!.indexOf("sentences"));
      const back = await real(two, 80, 24, ["keys:t", "write:test/fixtures/tiny.md", "keys:T"]);
      assert.equal(back[1], " tour.md  sentences.md");
      assert.equal(back[2], " Short");
    },
  );

  test("narrow: the front name stays whole", { skip: !usable }, async () => {
    const rows = await real(twelve(), 80, 24, ["keys:7t", "size:40x24"]);
    assert.match(rows[1]!, / 07-nnnn\.md /);
    assert.ok(rows[1]!.startsWith(" ‹"), rows[1]);
  });

  test("a click on a name brings it to the front", { skip: !usable }, async () => {
    const rows = await real(two, 80, 24, ["keys:\x1b[<0;14;2M\x1b[<0;14;2m"]);
    assert.equal(rows[2], " Sentences");
  });
});
