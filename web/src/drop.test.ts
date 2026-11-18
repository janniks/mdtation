import { test } from "node:test";
import assert from "node:assert/strict";
import { blank } from "./apply.ts";
import { admit, choose, fresh, texts, walk, type Entry, type Picked } from "./drop.ts";
import { named } from "./render.ts";
import { Fault, OTHER, type Ctx } from "./wire.ts";

function ctx(now: number): Ctx {
  const count = { n: 0 };
  return { now, by: "you", agent: false, id: () => `id${now}-${++count.n}` };
}

const md = (name: string, size = 3): Picked => ({
  name,
  file: new Blob(["x".repeat(size)], { type: "" }),
});

const picks: [string, Picked[], number, string[], string[]][] = [
  ["two markdown files", [md("a.md"), md("b.md")], 20, ["a.md", "b.md"], []],
  [
    "a text file by its type",
    [{ name: "notes", file: new Blob(["x"], { type: "text/plain" }) }],
    20,
    ["notes"],
    [],
  ],
  [
    "one picture",
    [md("a.md"), md("cat.png")],
    20,
    ["a.md"],
    ["cat.png is not a markdown or text file."],
  ],
  [
    "three pictures",
    [md("a.png"), md("b.png"), md("c.png")],
    20,
    [],
    ["3 files are not markdown or text, so they stay out."],
  ],
  [
    "one file over the cap",
    [md("big.md", 1_000_001), md("a.md")],
    20,
    ["a.md"],
    ["big.md is over the 1000 kB limit."],
  ],
  [
    "more files than there is room for",
    [md("a.md"), md("b.md"), md("c.md")],
    2,
    ["a.md", "b.md"],
    ["A session holds at most 20 files, so 1 stays out."],
  ],
  [
    "a folder that could not be read",
    [{ name: "dir/", file: new Fault(422, "gone") }],
    20,
    [],
    ["Could not read dir/: gone."],
  ],
];

for (const [label, list, room, want, notes] of picks) {
  test(`choose takes ${want.length} of ${label}, and says why it left any out`, () => {
    const out = choose(list, room);
    assert.deepEqual(
      out.take.map((p) => p.name),
      want,
    );
    assert.deepEqual(out.notes, notes);
  });
}

test("admit opens each file in order, the first one in front", () => {
  const { all, notes } = admit(
    blank,
    [
      { name: "a.md", text: "a\n" },
      { name: "dir/b.md", text: "b\n" },
    ],
    ctx(1),
  );
  assert.deepEqual(
    all.docs.map((d) => d.name),
    ["a.md", "dir/b.md"],
  );
  assert.equal(all.front, all.docs[0]?.id);
  assert.deepEqual(notes, []);
});

test("admit gives a clashing name a number and says so quietly", () => {
  const first = admit(blank, [{ name: "plan.md", text: "a\n" }], ctx(1)).all;
  const { all, notes } = admit(first, [{ name: "plan.md", text: "b\n" }], ctx(2));
  assert.deepEqual(
    all.docs.map((d) => d.name),
    ["plan.md", "plan-2.md"],
  );
  assert.deepEqual(notes, ["plan.md is open already, so this one is plan-2.md."]);
});

test("admit counts many clashes in one line", () => {
  const files = [
    { name: "a.md", text: "a\n" },
    { name: "b.md", text: "b\n" },
  ];
  const first = admit(blank, files, ctx(1)).all;
  assert.deepEqual(admit(first, files, ctx(2)).notes, [
    "2 names were taken, so those files got a number.",
  ]);
});

test("admit leaves an empty file out and says so", () => {
  const { all, notes } = admit(blank, [{ name: "a.md", text: " \n" }], ctx(1));
  assert.equal(all.docs.length, 0);
  assert.deepEqual(notes, ["a.md is empty, so it stays out."]);
});

test("admit over a lone empty untitled file puts the first new file in front, in its place", () => {
  const start = fresh(blank, ctx(1), false);
  assert.ok(!(start instanceof Fault));
  const { all } = admit(
    start.all,
    [
      { name: "a.md", text: "a\n" },
      { name: "b.md", text: "b\n" },
    ],
    ctx(2),
  );
  assert.deepEqual(
    all.docs.map((d) => d.name),
    ["a.md", "b.md"],
  );
  assert.equal(all.front, all.docs[0]?.id);
});

test("fresh opens an empty untitled file in front", () => {
  const out = fresh(blank, ctx(1), false);
  assert.ok(!(out instanceof Fault));
  assert.deepEqual(
    [out.all.docs[0]?.name, out.all.docs[0]?.text, out.all.front],
    ["untitled.md", "", out.all.docs[0]?.id],
  );
});

test("fresh in a tab that only shows the session is a 409 fault", () => {
  const out = fresh(blank, ctx(1), true);
  assert.ok(out instanceof Fault);
  assert.deepEqual([out.status, out.message], [409, OTHER]);
});

test("admit stops at 20 files and counts the rest", () => {
  const files = Array.from({ length: 22 }, (_, i) => ({ name: `f${i}.md`, text: "x\n" }));
  const { all, notes } = admit(blank, files, ctx(1));
  assert.equal(all.docs.length, 20);
  assert.deepEqual(notes, ["2 files stay out: a session holds at most 20 files."]);
});

test("admit names a long clashing name in short", () => {
  const name = `${"n".repeat(150)}.md`;
  const first = admit(blank, [{ name, text: "a\n" }], ctx(1)).all;
  const [note = ""] = admit(first, [{ name, text: "b\n" }], ctx(2)).notes;
  assert.ok(note.length < 160, note);
  assert.match(note, /…/);
});

/** A file entry as the browser's drop hands it out, with no browser classes. */
function leaf(name: string, text: string | Error = "# x\n"): Entry {
  return {
    name,
    isFile: true,
    isDirectory: false,
    file: (ok, fail) => (text instanceof Error ? fail(text) : ok(new Blob([text]))),
  };
}

/** A folder entry whose reader hands out its entries in batches of two, then an empty one. */
function folder(name: string, list: Entry[]): Entry {
  return {
    name,
    isFile: false,
    isDirectory: true,
    createReader: () => {
      const left = [...list];
      return { readEntries: (ok) => ok(left.splice(0, 2)) };
    },
  };
}

const names = (list: Picked[]) => list.map((p) => p.name);

test("walk reads a dropped folder of five, names them by their path inside it, and sorts them", async () => {
  const five = folder("five", [
    leaf("c.md"),
    leaf("a.md"),
    folder("sub", [leaf("e.markdown"), leaf("d.md")]),
    leaf("b.md"),
  ]);
  assert.deepEqual(names(await walk([five])), [
    "a.md",
    "b.md",
    "c.md",
    "sub/d.md",
    "sub/e.markdown",
  ]);
});

test("walk skips hidden entries, node_modules, and files in a folder that are not markdown or text", async () => {
  const mess = folder("mess", [
    leaf(".env"),
    folder(".git", [leaf("HEAD")]),
    folder("node_modules", [leaf("x.md")]),
    leaf("app.js"),
    leaf("style.css"),
    leaf("index.html"),
    leaf("data.csv"),
    leaf("notes.txt"),
    leaf("plan.md"),
  ]);
  assert.deepEqual(names(await walk([mess])), ["notes.txt", "plan.md"]);
});

test("walk keeps a file dropped on its own whatever its name, so the note can say why it stays out", async () => {
  assert.deepEqual(names(await walk([leaf("cat.png")])), ["cat.png"]);
});

test("walk keeps the folder's name when it is dropped beside other files", async () => {
  assert.deepEqual(names(await walk([leaf("a.md"), folder("sub", [leaf("d.md")])])), [
    "a.md",
    "sub/d.md",
  ]);
});

test("walk turns a file that cannot be reached into a fault, named", async () => {
  const [out] = await walk([folder("f", [leaf("a.md", new Error("gone"))])]);
  assert.equal(out?.name, "a.md");
  assert.ok(out?.file instanceof Fault);
});

test("walk turns a folder that cannot be read into a fault, named", async () => {
  const broken: Entry = {
    name: "dir",
    isFile: false,
    isDirectory: true,
    createReader: () => ({ readEntries: (_, fail) => fail(new Error("denied")) }),
  };
  const [out] = await walk([broken]);
  assert.equal(out?.name, "dir/");
  assert.ok(out?.file instanceof Fault);
});

test("texts reads each file and refuses one that is not text", async () => {
  const out = await texts([
    { name: "a.md", file: new Blob(["# A\n"]) },
    { name: "bin.md", file: new Blob([new Uint8Array([0, 159, 146, 150, 255])]) },
    { name: "nul.md", file: new Blob(["a\u0000b"]) },
  ]);
  assert.deepEqual(out.found, [{ name: "a.md", text: "# A\n" }]);
  assert.deepEqual(out.notes, ["Could not read 2 files."]);
});

test("texts says which file it could not read", async () => {
  const out = await texts([{ name: "b.md", file: new Blob([new Uint8Array([255, 254])]) }]);
  assert.deepEqual(out.notes, ["Could not read b.md: it is not text."]);
});

const pastes: [string, string, string][] = [
  ["a heading", "# Plan B\n\nText.\n", "Plan B.md"],
  ["a heading with slashes", "# Notes on C:\\temp and a/b\n", "Notes on C:-temp and a-b.md"],
  ["no heading", "Just text.\n", "untitled.md"],
  ["a heading below text", "Text.\n\n## Later\n", "Later.md"],
];

for (const [label, text, want] of pastes) {
  test(`a paste with ${label} opens as ${want}`, () => {
    assert.equal(named(text), want);
  });
}
