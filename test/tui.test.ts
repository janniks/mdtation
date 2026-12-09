import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import { stripVTControlCharacters } from "node:util";
import { CommentStore } from "../src/core/comment.ts";
import { parseDocument } from "../src/core/document.ts";
import { log, path } from "../src/core/store.ts";
import { tui, usable, type Key } from "./pty.ts";

test("count three source lines, comment, quit", { skip: !usable }, () => {
  const file = join(mkdtempSync(join(tmpdir(), "mdt-tui-")), "doc.md");
  writeFileSync(file, "First\nSecond\nThird\nDistinct fourth line\nLast");
  const { home } = tui(file, [
    [1500, "3j"],
    [400, "c"],
    [400, "line four\\r"],
    [1000, "q"],
  ]);
  const store = CommentStore.fromJSON(
    JSON.parse(readFileSync(join(home, "comments", basename(path(file))), "utf-8")),
  );
  assert.equal(store.live().length, 1);
  assert.equal(store.live()[0]!.text, "line four");
  assert.equal(
    store.resolve(store.live()[0]!.anchor, parseDocument(readFileSync(file, "utf-8")))?.startLine,
    3,
  );
});

test(
  "counts cross wraps and notes; arrows, zero, cancellation, and input digits",
  { skip: !usable },
  () => {
    const file = join(mkdtempSync(join(tmpdir(), "mdt-tui-")), "doc.md");
    writeFileSync(file, `${"Wrapped words ".repeat(12)}\nSecond\nThird\nFourth\nLast`);
    const { home } = tui(
      file,
      [
        [1500, "c"],
        [300, "seed\\r"],
        [400, "j2\\033[Bc"],
        [300, "down 123\\r"],
        [400, "1\\033[Ac"],
        [300, "up\\r"],
        [400, "01kc"],
        [300, "leading zero\\r"],
        [400, "j0jc"],
        [300, "zero on wrap\\r"],
        [400, "2xjc"],
        [300, "unbound clears\\r"],
        [400, "G2\\033"],
        [300, "kc"],
        [300, "escape clears\\r"],
        [400, "2gc"],
        [300, "top\\r"],
        [400, "2Gc"],
        [300, "bottom\\r"],
        [400, "99999kc"],
        [300, "clamped\\r"],
        [600, "q"],
      ],
      24,
      50,
    );
    const store = CommentStore.fromJSON(
      JSON.parse(readFileSync(join(home, "comments", basename(path(file))), "utf-8")),
    );
    const doc = parseDocument(readFileSync(file, "utf-8"));
    assert.deepEqual(
      store.live().map((c) => [c.text, store.resolve(c.anchor, doc)?.startLine]),
      [
        ["seed", 0],
        ["down 123", 2],
        ["up", 1],
        ["leading zero", 0],
        ["zero on wrap", 0],
        ["unbound clears", 0],
        ["escape clears", 3],
        ["top", 1],
        ["bottom", 1],
        ["clamped", 0],
      ],
    );
    assert.ok(store.live().find((c) => c.text === "zero on wrap")?.quote);
  },
);

for (const [mode, index] of [
  ["off", 0],
  ["absolute", 1],
  ["relative", 2],
] as const) {
  test(`selection and checkbox/table clicks with ${mode} numbers`, { skip: !usable }, () => {
    const file = join(mkdtempSync(join(tmpdir(), "mdt-tui-")), "doc.md");
    writeFileSync(
      file,
      "# Header\nAlpha beta\nGamma delta\n- [ ] task\n| A | B |\n| - | - |\n| a | b |",
    );
    const keys: Key[] = [
      [1500, ":"],
      [300, `show ${mode === "off" ? "relative" : mode} line numbers\\r`],
    ];
    // Set a visible mode before hiding, so off also exercises persistence.
    if (!index) {
      keys.push([300, ":"], [300, "hide line numbers\\r"]);
    }
    const width = index ? 4 : 2;
    // Column clicks need the pipes on screen; inline notes would shift the rows below.
    keys.push([300, ":"], [300, "show table pipes\\r"]);
    keys.push([300, ":"], [300, "hide own comments inline\\r"]);
    keys.push(
      [400, "\\033[<0;2;4M"],
      [200, `\\033[<32;${width + 6};5M`],
      [200, `\\033[<0;${width + 6};5m`],
      [400, "selected 123\\r"],
      [400, `\\033[<0;${width + 11};4M`],
      [200, `\\033[<32;${width + 7};4M`],
      [200, `\\033[<0;${width + 7};4m`],
      [400, "reverse\\r"],
      [400, `\\033[<0;${width + 4};6M\\033[<0;${width + 4};6m`],
      [400, `\\033[<0;${width + 3};8M\\033[<0;${width + 3};8m`],
      [400, "\\023"],
      [600, "q"],
    );
    const { home } = tui(file, keys);
    const store = CommentStore.fromJSON(
      JSON.parse(readFileSync(join(home, "comments", basename(path(file))), "utf-8")),
    );
    assert.equal(store.live().length, 2);
    assert.equal(store.live()[0]!.text, "selected 123");
    assert.equal(store.live()[0]!.quote, "Alpha beta\nGamma");
    // The cursor slab pads the row, so a drag past the line end stops inside the padding.
    assert.equal(store.live()[1]!.quote, "beta");
    assert.match(readFileSync(file, "utf-8"), /- \[x\] task/);
    assert.notEqual(readFileSync(file, "utf-8").split("\n")[5], "| - | - |");
    assert.equal(
      JSON.parse(readFileSync(join(home, "settings.json"), "utf-8")).picks.viewNumbers,
      index,
    );
  });
}

test(
  "counted hidden tail lands on the first wrapped row of the preceding line",
  { skip: !usable },
  () => {
    const file = join(mkdtempSync(join(tmpdir(), "mdt-tui-")), "doc.md");
    writeFileSync(file, `First row ${"word ".repeat(25)}\nHidden tail`);
    const { home } = tui(
      file,
      [
        [1500, ":"],
        [300, "flow paragraphs\\r"],
        [400, "1jc"],
        [300, "first segment\\r"],
        [600, "q"],
      ],
      24,
      50,
    );
    const store = CommentStore.fromJSON(
      JSON.parse(readFileSync(join(home, "comments", basename(path(file))), "utf-8")),
    );
    assert.equal(store.live().length, 1);
    assert.match(store.live()[0]!.quote!, /^First row /);
    assert.equal(
      store.resolve(store.live()[0]!.anchor, parseDocument(readFileSync(file, "utf-8")))?.startLine,
      0,
    );
  },
);

test(
  "a count before G or g goes to that line; d, q and Escape only drop it",
  { skip: !usable },
  () => {
    const file = join(mkdtempSync(join(tmpdir(), "mdt-tui-")), "doc.md");
    const words = [
      "Alpha",
      "Bravo",
      "Charlie",
      "Delta",
      "Echo",
      "Foxtrot",
      "Golf",
      "Hotel",
      "India",
    ];
    writeFileSync(file, [...words, "Juliett"].map((w) => `${w} line`).join("\n"));
    const { home } = tui(file, [
      [1500, "7Gc"],
      [300, "seven\\r"],
      [400, "3ggc"],
      [300, "three\\r"],
      [400, "3gjgc"],
      [300, "pardon ends\\r"],
      [400, "999Gc"],
      [300, "last\\r"],
      [400, "5G0Gc"],
      [300, "zero\\r"],
      [400, ":7\\r"],
      [400, "c"],
      [300, "colon\\r"],
      [400, "3G3d"],
      [400, "999Gd"],
      [400, "2G4\\033"],
      [300, "jc"],
      [300, "escape\\r"],
      [400, "3q"],
      [400, "c"],
      [300, "not quit\\r"],
      [600, "q"],
    ]);
    const store = CommentStore.fromJSON(
      JSON.parse(readFileSync(join(home, "comments", basename(path(file))), "utf-8")),
    );
    const doc = parseDocument(readFileSync(file, "utf-8"));
    assert.deepEqual(
      store.all().map((c) => [c.text, store.resolve(c.anchor, doc)?.startLine, !c.archivedAt]),
      [
        ["seven", 6, true],
        ["three", 2, true],
        ["pardon ends", 0, true],
        ["last", 9, false],
        ["zero", 4, true],
        ["colon", 6, true],
        ["escape", 2, true],
        ["not quit", 2, true],
      ],
    );
  },
);

test(
  "a count before G counts hidden front matter and clamps to the first line",
  { skip: !usable },
  () => {
    const file = join(mkdtempSync(join(tmpdir(), "mdt-tui-")), "doc.md");
    const body = Array.from({ length: 12397 }, (_, i) => `Row ${i + 4}`);
    writeFileSync(file, ["---", "title: x", "---", ...body].join("\n"));
    const { home } = tui(file, [
      [2000, "5Gc"],
      [300, "five\\r"],
      [400, "2Gc"],
      [300, "two\\r"],
      [400, "12345Gc"],
      [300, "far\\r"],
      [600, "q"],
    ]);
    const store = CommentStore.fromJSON(
      JSON.parse(readFileSync(join(home, "comments", basename(path(file))), "utf-8")),
    );
    const doc = parseDocument(readFileSync(file, "utf-8"));
    assert.deepEqual(
      store.live().map((c) => [c.text, store.resolve(c.anchor, doc)?.startLine]),
      [
        ["five", 4],
        ["two", 3],
        ["far", 12344],
      ],
    );
  },
);

test("a count before [ ] { } walks that many comments", { skip: !usable }, () => {
  const file = join(mkdtempSync(join(tmpdir(), "mdt-tui-")), "doc.md");
  const words = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hotel", "India"];
  writeFileSync(file, words.map((w) => `${w} line`).join("\n"));
  const home = mkdtempSync(join(tmpdir(), "mdt-pty-"));
  for (const line of [2, 4, 6, 8]) {
    const who = line === 6 ? [] : ["--human"];
    spawnSync("bun", ["src/bin.ts", file, "add", `on ${line}`, "--line", `${line}`, ...who], {
      env: { ...process.env, MDTATION_HOME: home },
    });
  }
  tui(
    file,
    [
      [1500, "3]c"],
      [300, "six\\r"],
      [400, "2[c"],
      [300, "two\\r"],
      [400, "g5]c"],
      [300, "wrap\\r"],
      [400, "g9999]c"],
      [300, "lap\\r"],
      [400, "g2}c"],
      [300, "agent\\r"],
      [600, "q"],
    ],
    24,
    80,
    home,
  );
  const store = CommentStore.fromJSON(
    JSON.parse(readFileSync(join(home, "comments", basename(path(file))), "utf-8")),
  );
  const doc = parseDocument(readFileSync(file, "utf-8"));
  assert.deepEqual(
    store
      .live()
      .filter((c) => !c.text.startsWith("on "))
      .map((c) => [c.text, store.resolve(c.anchor, doc)?.startLine]),
    [
      ["six", 5],
      ["two", 1],
      ["wrap", 1],
      ["lap", 1],
      ["agent", 5],
    ],
  );
});

test("go to source line 3, comment, quit", { skip: !usable }, () => {
  const file = join(mkdtempSync(join(tmpdir(), "mdt-tui-")), "doc.md");
  writeFileSync(file, "# T\n\nDistinct third line\nLast line\n");
  const { home } = tui(file, [
    [1500, ":3\\r"],
    [400, "c"],
    [400, "line three\\r"],
    [1000, "q"],
  ]);
  const store = CommentStore.fromJSON(
    JSON.parse(readFileSync(join(home, "comments", basename(path(file))), "utf-8")),
  );
  assert.equal(store.live().length, 1);
  assert.equal(store.live()[0]!.text, "line three");
  assert.equal(
    store.resolve(store.live()[0]!.anchor, parseDocument(readFileSync(file, "utf-8")))?.startLine,
    2,
  );
});

test("cancelled and invalid jumps preserve the cursor", { skip: !usable }, () => {
  const file = join(mkdtempSync(join(tmpdir(), "mdt-tui-")), "doc.md");
  writeFileSync(file, "# T\n\nLast line");
  const { raw, home } = tui(file, [
    [1500, "G:1"],
    [400, "\\033"],
    [400, ":1e2\\r"],
    [400, "\\033"],
    [400, ":-1\\r"],
    [400, "\\033"],
    [400, "c"],
    [400, "still last\\r"],
    [1000, "q"],
  ]);
  const store = CommentStore.fromJSON(
    JSON.parse(readFileSync(join(home, "comments", basename(path(file))), "utf-8")),
  );
  // A query that is not a line number filters commands: nothing matches and Enter does nothing.
  assert.match(stripVTControlCharacters(raw), /no matches/);
  assert.equal(store.live().length, 1);
  assert.equal(store.live()[0]!.text, "still last");
  assert.equal(
    store.resolve(store.live()[0]!.anchor, parseDocument(readFileSync(file, "utf-8")))?.startLine,
    2,
  );
});

test(
  "palette jumps keep hidden frontmatter source numbers; help lists the key",
  { skip: !usable },
  () => {
    const file = join(mkdtempSync(join(tmpdir(), "mdt-tui-")), "doc.md");
    writeFileSync(file, "---\ntitle: Hidden\n---\n\n# Visible\nSource six\n");
    const { raw, home } = tui(
      file,
      [
        [1500, ":"],
        [400, "go to line\\r"],
        [400, "6\\r"],
        [400, "c"],
        [400, "source six\\r"],
        [600, ":1\\r"],
        [400, "c"],
        [400, "first reachable\\r"],
        [600, "?"],
        [400, "q"],
        [400, "q"],
      ],
      48,
    );
    const store = CommentStore.fromJSON(
      JSON.parse(readFileSync(join(home, "comments", basename(path(file))), "utf-8")),
    );
    const doc = parseDocument(readFileSync(file, "utf-8"));
    assert.match(stripVTControlCharacters(raw), /Command palette +:/);
    assert.match(stripVTControlCharacters(raw), /Find in file +\//);
    assert.deepEqual(
      store.live().map((c) => [c.text, store.resolve(c.anchor, doc)?.startLine]),
      [
        ["source six", 5],
        ["first reachable", 4],
      ],
    );
  },
);

test("open, comment, quit: the events log tells the story", { skip: !usable }, () => {
  const file = join(mkdtempSync(join(tmpdir(), "mdt-tui-")), "doc.md");
  writeFileSync(file, "# T\n\none\ntwo\n");
  const { home } = tui(file, [
    [1500, "jjc"],
    [400, "hello\\r"],
    [1000, "q"],
  ]);
  const events = readFileSync(join(home, "comments", basename(log(file))), "utf-8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l).event);
  assert.deepEqual(events, ["open", "comment", "quit"]);
  assert.equal(
    JSON.parse(readFileSync(join(home, "comments", basename(path(file))), "utf-8")).comments[0]
      .text,
    "hello",
  );
});

test("d archives the thread under the cursor", { skip: !usable }, () => {
  const file = join(mkdtempSync(join(tmpdir(), "mdt-tui-")), "doc.md");
  writeFileSync(file, "# T\n\none\ntwo\n");
  const { home } = tui(file, [
    [1500, "jjc"],
    [400, "bye\\r"],
    [600, "d"],
    [800, "q"],
  ]);
  const store = JSON.parse(readFileSync(join(home, "comments", basename(path(file))), "utf-8"));
  assert.ok(store.comments[0].archivedAt, "comment archived");
  const events = readFileSync(join(home, "comments", basename(log(file))), "utf-8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l))
    .filter((e) => e.event === "comment")
    .map((e) => e.what);
  assert.deepEqual(events, ["new", "archive"]);
});

/** Live comments as `[text, source line]`. */
function saved(home: string, file: string): [string, number | undefined][] {
  const store = CommentStore.fromJSON(
    JSON.parse(readFileSync(join(home, "comments", basename(path(file))), "utf-8")),
  );
  const doc = parseDocument(readFileSync(file, "utf-8"));
  return store.live().map((c) => [c.text, store.resolve(c.anchor, doc)?.startLine]);
}

test(
  "find a word with `/` and through the palette; `:42` goes to line 42",
  { skip: !usable },
  () => {
    const file = join(mkdtempSync(join(tmpdir(), "mdt-tui-")), "doc.md");
    const lines = Array.from({ length: 60 }, (_, i) => `Line ${i + 1} plain text`);
    lines[4] = "Line 5 has the needle";
    writeFileSync(file, lines.join("\n"));
    const { raw, home } = tui(file, [
      [1500, "/"],
      [300, "needle"],
      [300, "\\r"],
      [400, "c"],
      [300, "by slash\\r"],
      [400, "g:"],
      [300, "find in\\r"],
      [300, "needle\\r"],
      [400, "c"],
      [300, "by palette\\r"],
      [400, ":"],
      [300, "42\\r"],
      [400, "c"],
      [300, "line 42\\r"],
      [600, "q"],
    ]);
    assert.deepEqual(saved(home, file), [
      ["by slash", 4],
      ["by palette", 4],
      ["line 42", 41],
    ]);
    // The current hit sits on its own slab (#3f6a88 in the dark palette).
    assert.match(raw, /48;2;63;106;136/);
  },
);

test("n and N step and wrap; Escape puts the highlight away", { skip: !usable }, () => {
  const file = join(mkdtempSync(join(tmpdir(), "mdt-tui-")), "doc.md");
  const lines = Array.from({ length: 60 }, (_, i) => `Line ${i + 1} plain text`);
  for (const i of [2, 5, 8]) lines[i] = `Line ${i + 1} has a needle`;
  writeFileSync(file, lines.join("\n"));
  const { raw, home } = tui(file, [
    [1500, "n"],
    [400, "/"],
    [300, "needle"],
    [300, "\\r"],
    [400, "n"],
    [300, "n"],
    [300, "c"],
    [300, "third\\r"],
    [400, "n"],
    [300, "c"],
    [300, "wrapped\\r"],
    [400, "N"],
    [300, "c"],
    [300, "back\\r"],
    [400, "n"],
    [400, "\\033"],
    [400, "G"],
    [400, "g"],
    [600, "q"],
  ]);
  assert.deepEqual(saved(home, file), [
    ["third", 8],
    ["wrapped", 2],
    ["back", 8],
  ]);
  const text = stripVTControlCharacters(raw);
  assert.match(text, /NO SEARCH/);
  // Only changed cells are written: after `SAVED` the badge's last two letters are already there.
  assert.match(text, /WRAPP/);
  // After Escape a full repaint of the first screen shows no hit slab (#2e4a5e, #3f6a88).
  const after = raw.slice(raw.lastIndexOf("WRAPP"));
  assert.match(raw, /48;2;46;74;94/);
  assert.doesNotMatch(after, /48;2;46;74;94|48;2;63;106;136/);
});

test("the find prompt searches as you type; Escape goes back", { skip: !usable }, () => {
  const file = join(mkdtempSync(join(tmpdir(), "mdt-tui-")), "doc.md");
  const lines = Array.from({ length: 60 }, (_, i) => `Line ${i + 1} plain text`);
  for (const i of [2, 5, 8]) lines[i] = `Line ${i + 1} has a needle`;
  lines[40] = "Line 41 has the other word";
  writeFileSync(file, lines.join("\n"));
  const { raw, home } = tui(file, [
    [1500, "/"],
    [400, "nee"],
    [400, "\\177\\177\\177zzz"],
    [400, "\\033"],
    [300, "c"],
    [300, "escaped\\r"],
    [400, "/"],
    [300, "needle\\r"],
    [400, "/"],
    [300, "other"],
    [400, "\\033"],
    [300, "n"],
    [300, "c"],
    [300, "earlier\\r"],
    [600, "q"],
  ]);
  const text = stripVTControlCharacters(raw);
  assert.match(text, /: for commands/);
  assert.match(text, /1 of 3/);
  // Cells that already hold the right character are not written again, such as the space here.
  assert.match(text, /no ?matches/);
  assert.match(raw, /48;2;63;106;136/);
  assert.deepEqual(saved(home, file), [
    ["escaped", 0],
    ["earlier", 5],
  ]);
});

test(
  "a count before n steps that many matches; Escape after a count keeps the highlight",
  { skip: !usable },
  () => {
    const file = join(mkdtempSync(join(tmpdir(), "mdt-tui-")), "doc.md");
    const lines = Array.from({ length: 60 }, (_, i) => `Line ${i + 1} plain text`);
    for (const i of [2, 5, 8]) lines[i] = `Line ${i + 1} has a needle`;
    writeFileSync(file, lines.join("\n"));
    const { raw, home } = tui(file, [
      [1500, "/"],
      [300, "needle"],
      [300, "\\r"],
      [400, "2n"],
      [300, "c"],
      [300, "two on\\r"],
      [400, "2n"],
      [400, "2N"],
      [300, "c"],
      [300, "two back\\r"],
      [400, "5\\033"],
      [400, "G"],
      [400, "g"],
      [400, "c"],
      [300, "lit\\r"],
      [400, "N"],
      [400, "\\033"],
      [400, "G"],
      [400, "g"],
      [600, "q"],
    ]);
    assert.deepEqual(saved(home, file), [
      ["two on", 8],
      ["two back", 8],
      ["lit", 0],
    ]);
    // `2N` and the last `N` wrap (only changed cells are written, so look for `WRAPP`).
    const wraps = [...raw.matchAll(/WRAPP/g)].map((m) => m.index);
    const slab = /48;2;46;74;94|48;2;63;106;136/;
    // Between them the count's Escape left the slabs, and the repaint after `g` wrote them.
    assert.match(raw.slice(wraps.at(-2), raw.indexOf("lit", wraps.at(-2))), slab);
    // After the last `N` a plain Escape clears them: the repaint after `G` and `g` writes none.
    assert.doesNotMatch(raw.slice(wraps.at(-1)), slab);
  },
);

test(
  "two files: a comment goes to the front tab's file; each logs open and quit",
  { skip: !usable },
  () => {
    const dir = mkdtempSync(join(tmpdir(), "mdt-tui-"));
    const [a, b] = [join(dir, "a.md"), join(dir, "b.md")];
    writeFileSync(a, "Alpha one\nAlpha two\n");
    writeFileSync(b, "Beta one\nBeta two\n");
    const { home } = tui(`${a} ${b}`, [
      [1500, "t"],
      [400, "c"],
      [300, "on beta\\r"],
      [800, "q"],
    ]);
    assert.deepEqual(saved(home, b), [["on beta", 0]]);
    assert.equal(existsSync(join(home, "comments", basename(path(a)))), false);
    for (const f of [a, b]) {
      const events = readFileSync(join(home, "comments", basename(log(f))), "utf-8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l).event)
        .filter((e) => e !== "comment");
      assert.deepEqual(events, ["open", "quit"]);
    }
  },
);

test("a comment saved as the tab switches is logged to its own file", { skip: !usable }, () => {
  const dir = mkdtempSync(join(tmpdir(), "mdt-tui-"));
  const [a, b] = [join(dir, "a.md"), join(dir, "b.md")];
  writeFileSync(a, "Alpha one\nAlpha two\n");
  writeFileSync(b, "Beta one\nBeta two\n");
  const { home } = tui(`${a} ${b}`, [
    [1500, "c"],
    [300, "on alpha\rt"],
    [800, "q"],
  ]);
  const kinds = (f: string) =>
    readFileSync(join(home, "comments", basename(log(f))), "utf-8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l).event);
  assert.deepEqual(kinds(a), ["open", "comment", "quit"]);
  assert.deepEqual(kinds(b), ["open", "quit"]);
});
