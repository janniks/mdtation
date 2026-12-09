/**
 * Tabs (`.github/specs/tabs-DRAFT.md`) in a real terminal at 80x24, on `tour.md` and `sentences.md`.
 * With one tab, row 0 is the menu bar, 1 the crumb, 23 the status bar; from two tabs on the strip is row 1.
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { cut, names, rows as opened, span, tilde } from "../src/core/tabs.ts";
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

describe("the fade of the new comment notice", () => {
  test("a comment in a back tab still waits there after the fade", { skip: !usable }, async () => {
    const rows = await real(two, 80, 24, [
      "keys::",
      "keys:Settings\r",
      "keys:notice\r",
      "keys:\x1b",
      "keys:t",
      'cli:["add","agent note","--line","40"]',
      "wait:4500",
      "keys:t",
    ]);
    assert.ok(
      rows.some((r) => r.includes("↓ 1 new comment below")),
      rows.join("\n"),
    );
  });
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
      assert.equal(rows[1], " tour.md  sentences.md   +");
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
    // The `+` takes the right end, after the count.
    assert.match(rows[1]!, /\d› +\+$/);
    assert.equal(rows[1]!.length, 79);
  });

  test(
    "a tab that changed in the back is marked, and nothing moves",
    { skip: !usable },
    async () => {
      const before = await real(two, 80, 24, ["keys:t"]);
      const after = await real(two, 80, 24, ["keys:t", "write:test/fixtures/tiny.md"]);
      assert.equal(after[1], " tour.md• sentences.md   +");
      assert.equal(after[1]!.indexOf("sentences"), before[1]!.indexOf("sentences"));
      const back = await real(two, 80, 24, ["keys:t", "write:test/fixtures/tiny.md", "keys:T"]);
      assert.equal(back[1], " tour.md  sentences.md   +");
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

  test(
    "a click on the + opens the opener; with a popup open, it only closes it",
    {
      skip: !usable,
    },
    async () => {
      // ` tour.md  sentences.md   +`: the `+` is column 26.
      const click = "keys:\x1b[<0;26;2M\x1b[<0;26;2m";
      const rows = await real(two, 80, 24, [click]);
      assert.ok(rows.some((r) => r.includes("─ Open ─")));
      const shut = await real(two, 80, 24, ["keys:o", click]);
      assert.ok(!shut.some((r) => r.includes("─ Open ─") || r.includes("─ Outline ─")));
      assert.equal(shut[2], " mdtation tour");
    },
  );
});

describe("cut", () => {
  test("a folder, then the query", () => {
    assert.deepEqual(cut("re"), { dir: "", rest: "re" });
    assert.deepEqual(cut("docs/re"), { dir: "docs/", rest: "re" });
    assert.deepEqual(cut("../"), { dir: "../", rest: "" });
    assert.deepEqual(cut("/abs/x"), { dir: "/abs/", rest: "x" });
  });
});

describe("the opener's rows", () => {
  const tabs = [
    { name: "tour.md", place: 1, used: 3 },
    { name: "counts.md", place: 3, used: 5 },
  ];
  const files = ["b.md", "sub/", "../", "a.md", "zed/"];
  const titles = (q: string, t = tabs) => opened(q, t, files).list.map((c) => c.title);

  test("tabs first, most recently used first; then ../, folders, files", () => {
    assert.deepEqual(titles(""), ["counts.md", "tour.md", "../", "sub/", "zed/", "a.md", "b.md"]);
    const list = opened("", tabs, files).list;
    assert.deepEqual(
      list.map((c) => c.group),
      ["Tabs", "Tabs", "Files", "Files", "Files", "Files", "Files"],
    );
    assert.deepEqual(list[0]!.keys, []);
    assert.equal(list[0]!.id, "tab:3");
    assert.equal(list.at(-1)!.id, "file:b.md");
  });

  test("an empty group has no rows; a folder query lists only files", () => {
    assert.deepEqual(titles("", []), ["../", "sub/", "zed/", "a.md", "b.md"]);
    assert.deepEqual(titles("sub/"), ["../", "sub/", "zed/", "a.md", "b.md"]);
    assert.equal(opened("sub/", tabs, files).list.at(-1)!.id, "file:sub/b.md");
  });

  test("the row to select", () => {
    assert.equal(opened("", tabs, files).sel, 0);
    assert.equal(opened("", [], files).sel, 3);
    assert.equal(opened("zed", tabs, files).sel, 0);
    assert.equal(opened("ou", tabs, files).sel, 0);
    // A tie goes to the tab.
    assert.equal(opened("b", [{ name: "b.md", place: 2, used: 1 }], files).sel, 0);
    assert.equal(opened("b.m", [], files).sel, 0);
  });

  test("a query filters, best first, with the matched letters", () => {
    const list = opened("cs", tabs, files).list;
    assert.deepEqual(
      list.map((c) => c.title),
      ["counts.md"],
    );
    assert.deepEqual(list[0]!.marks, [0, 5]);
  });

  test("files deeper down come last, by path, their folder muted", () => {
    const deep = ["b.md", "sub/", "a.md", "sub/z.md", "docs/specs/search.md"];
    const list = opened("", [], deep).list;
    assert.deepEqual(
      list.map((c) => c.title),
      ["sub/", "a.md", "b.md", "docs/specs/search.md", "sub/z.md"],
    );
    assert.deepEqual(
      list.map((c) => c.lead),
      [undefined, 0, 0, 11, 4],
    );
    const hit = opened("spsea", [], deep);
    assert.equal(hit.list[hit.sel]!.id, "file:docs/specs/search.md");
  });
});

/** A folder with `a.md`, `b.md`, `notes.md`, `sub/c.md` and `docs/specs/search.md`. */
function folder(): string {
  const dir = join(mkdtempSync(join(tmpdir(), "mdt-open-")), "home");
  mkdirSync(join(dir, "sub"), { recursive: true });
  mkdirSync(join(dir, "docs/specs"), { recursive: true });
  for (const f of ["a.md", "b.md", "notes.md", "sub/c.md", "docs/specs/search.md"]) {
    writeFileSync(join(dir, f), `# ${f}\n\nText.\n`);
  }
  writeFileSync(join(dir, ".hidden.md"), "x");
  writeFileSync(join(dir, "other.txt"), "x");
  return dir;
}

/** The opener's list rows, inside the box. */
const box = (rows: string[]) =>
  rows
    .filter((r) => r.includes("│"))
    .map((r) => r.split("│")[1]!.trimEnd())
    .filter(Boolean);

/** The popup's height, borders included. */
const tall = (rows: string[]) =>
  rows.findIndex((r) => r.includes("└")) - rows.findIndex((r) => r.includes("┌")) + 1;

describe("the opener", () => {
  test("O lists the files next to the page", { skip: !usable }, async () => {
    const rows = await real(folder(), 80, 24, ["keys:O", "until:sub/c.md"], ["home/a.md"]);
    assert.ok(rows.some((r) => r.includes("─ Open ─")));
    const list = box(rows);
    assert.ok(list.some((r) => r.startsWith(" Files  ")));
    assert.ok(!list.includes(" Tabs"));
    assert.deepEqual(list.slice(-7), [
      "  ../",
      "  docs/",
      "  sub/",
      "  b.md",
      "  notes.md",
      "  docs/specs/search.md",
      "  sub/c.md",
    ]);
  });

  test("a query finds files deeper down", { skip: !usable }, async () => {
    const dir = folder();
    const rows = await real(dir, 80, 24, ["keys:O", "until:sub/c.md", "keys:spsea"], ["home/a.md"]);
    assert.match(box(rows)[2]!, /^ Files  /);
    assert.deepEqual(box(rows).slice(3), ["  docs/specs/search.md"]);
    const open = await real(
      dir,
      80,
      24,
      ["keys:O", "until:sub/c.md", "keys:spsea\r"],
      ["home/a.md"],
    );
    assert.equal(open[1], " a.md  search.md   +");
  });

  test("a query and Enter open a tab; O Enter goes back and forth", { skip: !usable }, async () => {
    const dir = folder();
    const open = await real(dir, 80, 24, ["keys:O", "keys:no\r"], ["home/a.md"]);
    assert.equal(open[1], " a.md  notes.md   +");
    assert.equal(open[2], " notes.md");
    const tabs = await real(dir, 80, 24, ["keys:O", "keys:no\r", "keys:O"], ["home/a.md"]);
    assert.deepEqual(box(tabs).slice(2, 4), [" Tabs", "  a.md"]);
    const back = await real(dir, 80, 24, ["keys:O", "keys:no\r", "keys:O\r"], ["home/a.md"]);
    assert.equal(back[2], " a.md");
    const forth = await real(
      dir,
      80,
      24,
      ["keys:O", "keys:no\r", "keys:O\r", "keys:O\r"],
      ["home/a.md"],
    );
    assert.equal(forth[2], " notes.md");
  });

  test("a folder in the query walks into it", { skip: !usable }, async () => {
    const dir = folder();
    const rows = await real(dir, 80, 24, ["keys:O", "keys:sub/"], ["home/a.md"]);
    assert.deepEqual(box(rows).slice(-2), ["  ../", "  c.md"]);
    const open = await real(dir, 80, 24, ["keys:O", "keys:sub/\r"], ["home/a.md"]);
    assert.equal(open[1], " a.md  c.md   +");
    const walk = await real(dir, 80, 24, ["keys:O", "keys:\x1b[A\r", "keys:\r"], ["home/a.md"]);
    assert.equal(walk[1], " a.md  c.md   +");
  });

  test("Escape changes nothing", { skip: !usable }, async () => {
    const dir = folder();
    const before = await real(dir, 80, 24, [], ["home/a.md"]);
    assert.deepEqual(await real(dir, 80, 24, ["keys:O", "keys:\x1b"], ["home/a.md"]), before);
  });

  test("started on a folder: the opener over an empty page", { skip: !usable }, async () => {
    const rows = await real(folder(), 80, 24, [], ["home"]);
    assert.ok(rows.some((r) => r.includes("─ Open ─")));
    assert.equal(rows[2], ">");
    const one = await real(folder(), 80, 24, ["keys:\r"], ["home"]);
    assert.equal(one[1], " a.md");
    assert.match(one[0]!, /a\.md$/);
  });

  test(
    "started on a folder: a popup opened while the file is read",
    { skip: !usable },
    async () => {
      const rows = await real(folder(), 80, 24, ["keys:\rO", "keys:\x1b"], ["home"]);
      assert.equal(rows[1], " a.md");
      assert.match(rows[0]!, /a\.md$/);
    },
  );

  test(
    "the box keeps one height, whatever the rows and the screen allows",
    { skip: !usable },
    async () => {
      const dir = folder();
      for (const keys of [["keys:O"], ["keys:O", "keys:no"], ["keys:O", "keys:zzz"], ["keys::"]]) {
        assert.equal(tall(await real(dir, 80, 24, keys, ["home/a.md"])), 16, keys.join(" "));
      }
      assert.equal(tall(await real(dir, 120, 40, ["keys:O"], ["home/a.md"])), 26);
      assert.equal(tall(await real(dir, 80, 12, ["keys:O"], ["home/a.md"])), 8);
    },
  );

  test("the command palette has no headings", { skip: !usable }, async () => {
    const list = box(await real("test/tour.md", 80, 24, ["keys::"]));
    assert.match(list[2]!, /^ {2}Save +\^s$/);
  });
});

describe("gt and the : names", () => {
  test("gt and gT keep the caret where it was", { skip: !usable }, async () => {
    const rows = await real(two, 80, 24, ["keys:10G", "keys:gt", "keys:gT"]);
    assert.match(rows[23]!, /^ Ln 10\/53/);
  });

  test("2gt is the second tab, and the first keeps its line", { skip: !usable }, async () => {
    const there = await real(two, 80, 24, ["keys:10G", "keys:2gt"]);
    assert.equal(there[2], " Sentences");
    const back = await real(two, 80, 24, ["keys:10G", "keys:2gt", "keys:T"]);
    assert.match(back[23]!, /^ Ln 10\/53/);
  });

  test("a g with a key between stands", { skip: !usable }, async () => {
    const rows = await real(two, 80, 24, ["keys:10G", "keys:g", "keys:j", "keys:t", "keys:T"]);
    assert.match(rows[23]!, /^ Ln 7\/53/);
  });

  test("3gg still goes to line 3", { skip: !usable }, async () => {
    const rows = await real("test/fixtures/sentences.md", 80, 24, ["keys:3gg"]);
    assert.match(rows[23]!, /^ Ln 3\/282/);
  });

  test(":n, :d and :e name", { skip: !usable }, async () => {
    assert.equal((await real(two, 80, 24, ["keys::n\r"]))[2], " Sentences");
    const shut = await real(two, 80, 24, ["keys::d\r"]);
    assert.equal(shut[1], " Sentences");
    const rows = await real(folder(), 80, 24, ["keys::e no\r"], ["home/a.md"]);
    assert.ok(rows.some((r) => r.includes("─ Open ─")));
    assert.deepEqual(box(rows).slice(0, 1), ["no"]);
    assert.ok(box(rows).includes("  notes.md"));
  });
});

/** `a.md` with a task box on its first line, and `b.md`; both in a fresh folder. */
function tasks(): string[] {
  const dir = mkdtempSync(join(tmpdir(), "mdt-race-"));
  writeFileSync(join(dir, "a.md"), "- [ ] alpha task\n\nText A.\n");
  writeFileSync(join(dir, "b.md"), "- [ ] beta task\n\nB text.\n");
  return [join(dir, "a.md"), join(dir, "b.md")];
}

/** A click on the task box of `a.md`, with the strip showing. */
const tick = "keys:\x1b[<0;6;4M\x1b[<0;6;4m";

describe("a key that switches tabs while a read or write is under way", () => {
  test(
    "ctrl+s then t: the saved tab is clean, the other untouched",
    { skip: !usable },
    async () => {
      const rows = await real(tasks(), 80, 24, [tick, "keys:\x13t"]);
      assert.equal(rows[1], " a.md  b.md   +");
      assert.ok(!rows[0]!.includes("unsaved"), rows[0]);
    },
  );

  test(
    "Reload then t: the back tab takes the text, the front one says nothing",
    { skip: !usable },
    async () => {
      const [a, b] = tasks();
      const next = join(dirname(a!), "next.md");
      writeFileSync(next, "- [ ] alpha task\n\nText A, reworded.\n");
      const rows = await real([a!, b!], 80, 24, [tick, `write:${next}`, "keys::Reload\rt"]);
      assert.equal(rows[1], " a.md• b.md   +");
      assert.ok(!rows[23]!.includes("RELOADED"), rows[23]);
      const back = await real([a!, b!], 80, 24, [
        tick,
        `write:${next}`,
        "keys::Reload\rt",
        "keys:T",
      ]);
      assert.equal(back[5], "  Text A, reworded.");
    },
  );

  test("a file opened twice in a row is one tab", { skip: !usable }, async () => {
    const rows = await real(folder(), 80, 24, ["keys:O", "keys:no\rOno\r"], ["home/a.md"]);
    assert.equal(rows[1], " a.md  notes.md   +");
    assert.equal(rows[2], " notes.md");
  });
});

/** A click on the strip at column `x`. */
const at = (x: number) => `keys:\x1b[<0;${x};2M\x1b[<0;${x};2m`;

describe("a click on the strip starts the next tab fresh", () => {
  test("x on unsaved edits, a click to another, x asks again", { skip: !usable }, async () => {
    const rows = await real(tasks(), 80, 24, [
      tick,
      "keys:t",
      tick,
      "keys:T",
      "keys:x",
      at(9),
      "keys:x",
    ]);
    assert.equal(rows[1], " a.md• b.md•  +");
    assert.match(rows[23]!, /UNSAVED/);
  });

  test("g, a click to another, t is a plain t", { skip: !usable }, async () => {
    const rows = await real(two, 80, 24, ["keys:10G", "keys:g", at(14), "keys:t", "keys:T"]);
    assert.equal(rows[2], " Sentences");
    assert.match(rows[23]!, /^ Ln 1\/282/);
  });

  test("a count, a click to another, j moves one line", { skip: !usable }, async () => {
    const rows = await real(two, 80, 24, ["keys:3", at(14), "keys:j"]);
    assert.match(rows[23]!, /^ Ln 2\/282/);
  });
});

describe("a click on the strip with the outline open", () => {
  const down = "keys:\x1b[B\x1b[B\x1b[B\x1b[B\x1b[B";

  test("on empty space closes it, the page back where it was", { skip: !usable }, async () => {
    const rows = await real(two, 80, 24, ["keys:o", down, at(70)]);
    assert.ok(!rows.some((r) => r.includes("─ Outline ─")));
    assert.match(rows[23]!, /^ Ln 6\/53 /);
  });

  test("on a tab closes it as escape does", { skip: !usable }, async () => {
    const rows = await real(two, 80, 24, ["keys:o", down, at(3)]);
    assert.ok(!rows.some((r) => r.includes("─ Outline ─")));
    // Where the page was when the outline opened, as escape leaves it.
    assert.match(rows[23]!, /^ Ln 6\/53 /);
  });

  test("the status bar and the menu close it as escape does too", { skip: !usable }, async () => {
    const bar = await real(two, 80, 24, ["keys:o", down, "keys:\x1b[<0;40;24M\x1b[<0;40;24m"]);
    assert.ok(!bar.some((r) => r.includes("─ Outline ─")));
    assert.match(bar[23]!, /^ Ln 6\/53 /);
    const menu = await real(two, 80, 24, ["keys:o", down, "keys:\x1b[<0;3;1M\x1b[<0;3;1m"]);
    assert.ok(!menu.some((r) => r.includes("─ Outline ─")));
    assert.match(menu[23]!, /^ Ln 6\/53 /);
  });
});

describe("unsaved edits and a file gone", () => {
  test("x asks first, a second x closes", { skip: !usable }, async () => {
    const once = await real(tasks(), 80, 24, [tick, "keys:x"]);
    assert.match(once[23]!, /UNSAVED {2}x again to close/);
    assert.match(once[1]!, /a\.md•/);
    const twice = await real(tasks(), 80, 24, [tick, "keys:x", "keys:x"]);
    assert.ok(!twice.some((r) => r.includes("a.md")), twice.slice(0, 3).join("\n"));
  });

  test("q counts the tabs with unsaved edits", { skip: !usable }, async () => {
    const both = await real(tasks(), 80, 24, [tick, "keys:t", tick, "keys:q"]);
    assert.match(both[23]!, /again to exit with unsaved changes in 2 tabs/);
    const back = await real(tasks(), 80, 24, [tick, "keys:t", "keys:q"]);
    assert.match(back[23]!, /again to exit with unsaved changes in 1 tab {2}/);
  });

  test("a deleted file keeps its tab and says so", { skip: !usable }, async () => {
    const front = await real(tasks(), 80, 24, ["rm:"]);
    assert.match(front[23]!, /FILE DELETED/);
    assert.match(front[3]!, /alpha task/);
    const back = await real(tasks(), 80, 24, ["keys:t", "rm:", "keys:t"]);
    assert.match(back[23]!, /FILE DELETED/);
    assert.match(back[3]!, /alpha task/);
  });
});

describe(":d on unsaved edits", () => {
  test("names x, and a second :d closes", { skip: !usable }, async () => {
    const once = await real(tasks(), 80, 24, [tick, "keys::d\r"]);
    assert.match(once[23]!, /UNSAVED {2}x again to close/);
    const twice = await real(tasks(), 80, 24, [tick, "keys::d\r", "keys::d\r"]);
    assert.ok(!twice.some((r) => r.includes("a.md")), twice.slice(0, 3).join("\n"));
  });
});

describe("a strip narrower than a tab", () => {
  test("the front tab still shows, its name cut", { skip: !usable }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "mdt-narrow-"));
    const files = ["a-rather-long-file-name-one.md", "a-rather-long-file-name-two.md"].map((f) => {
      writeFileSync(join(dir, f), `# ${f}\n`);
      return join(dir, f);
    });
    for (const cols of [34, 35]) {
      const rows = await real(files, cols, 24, ["keys:t"]);
      assert.match(rows[1]!, /^ ‹1 {2}a-rather-long-file-n\S*…/, `${cols}: ${rows[1]}`);
      assert.match(rows[1]!, / \+$/);
    }
  });
});

describe("tilde", () => {
  test("only the home folder itself and what is under it", () => {
    assert.equal(tilde("/home/me", "/home/me"), "~");
    assert.equal(tilde("/home/me/docs", "/home/me"), "~/docs");
    assert.equal(tilde("/home/me2/docs", "/home/me"), "/home/me2/docs");
    assert.equal(tilde("/srv/home/me", "/home/me"), "/srv/home/me");
  });
});

describe("a link and its file", () => {
  test("are one tab", { skip: !usable }, async () => {
    // The copy `real` makes keeps the link to the absolute path, so the target lives outside.
    const target = join(folder(), "a.md");
    const dir = join(mkdtempSync(join(tmpdir(), "mdt-link-")), "home");
    mkdirSync(dir);
    symlinkSync(target, join(dir, "link.md"));
    const rows = await real(dir, 80, 24, ["keys:O", `keys:${target}\r`], ["home/link.md"]);
    // No strip: the crumb is on the second row, and the bar names the path it was opened by.
    assert.equal(rows[1], " a.md");
    assert.match(rows[0]!, /link\.md$/);
  });
});
