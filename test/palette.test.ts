import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { COMMANDS, type Command } from "../src/core/commands.ts";
import { filter, jump, layout, named, rows, start } from "../src/core/palette.ts";

const CAT = [
  { id: "quit", title: "Quit", category: "File", keys: ["q"] },
  { id: "pageDown", title: "Page Down", category: "Navigate", keys: ["ctrl+d"] },
  { id: "top", title: "Top", category: "Navigate", keys: ["g"] },
  { id: "bottom", title: "Bottom", category: "Navigate", keys: ["shift+g"] },
  { id: "comment", title: "New Comment", category: "Comments", keys: ["c"] },
  { id: "copy", title: "Copy comments to clipboard", category: "Comments", keys: ["shift+c"] },
];
const ids = (q: string) => filter(CAT, q).map((c) => c.id);

describe("palette", () => {
  test("empty query keeps catalog order", () => {
    assert.deepEqual(
      ids(""),
      CAT.map((c) => c.id),
    );
    assert.deepEqual(ids("   "), ids(""));
  });

  test("ranks title prefix over substring over id/category", () => {
    assert.deepEqual(ids("p"), ["pageDown", "top", "copy"]);
    assert.deepEqual(ids("commen"), ["comment", "copy"]);
    assert.deepEqual(ids("pagedown"), ["pageDown"]);
  });

  test("a digits-only query is one go-to-line row", () => {
    assert.deepEqual(jump(" 42 "), {
      id: ":42",
      title: "Go to line 42",
      category: "Cursor",
      keys: [],
    });
    for (const q of ["", "  ", "4a", "-3", "+3", "1e2", "4.5", "go"]) {
      assert.equal(jump(q), undefined, q);
    }
  });

  test("is case-insensitive and drops misses", () => {
    assert.deepEqual(ids("BOT"), ["bottom"]);
    assert.deepEqual(ids("zzz"), []);
  });

  test("rows group by category in catalog order", () => {
    const r = rows(CAT);
    assert.deepEqual(
      r.map((x) => x.category),
      ["File", "Navigate", "Comments"],
    );
    assert.deepEqual(r[0]?.items, [{ title: "Quit", hint: "q" }]);
    assert.deepEqual(r[1]?.items.at(-1), { title: "Bottom", hint: "G" });
    assert.equal(
      rows(COMMANDS).flatMap((x) => x.items).length,
      COMMANDS.filter((c) => c.keys.length).length,
    );
    assert.ok(rows(COMMANDS).every((x) => x.items.every((i) => i.hint)));
  });
});

const first = (q: string) => filter(COMMANDS, q)[0]?.id;

describe("aliases", () => {
  const plain: Command[] = COMMANDS.map((c) => ({ ...c, alias: undefined }));

  test("an exact alias is the first row", () => {
    assert.equal(first("n"), "nextTab");
    assert.equal(first("bn"), "nextTab");
    assert.equal(first("p"), "prevTab");
    assert.equal(first("e"), "open");
    assert.equal(first("ls"), "open");
    assert.equal(first("d"), "close");
    assert.equal(first("bd"), "close");
  });

  test("anything else ranks by title as before", () => {
    for (const q of ["ne", "ed", "dis", "l"]) {
      assert.deepEqual(
        filter(COMMANDS, q).map((c) => c.id),
        filter(plain, q).map((c) => c.id),
        q,
      );
    }
  });

  test("e name and b name open the opener with the name typed", () => {
    assert.equal(named("e notes")?.id, "open:notes");
    assert.equal(named("b  re ad")?.id, "open:re ad");
    assert.equal(named("e"), undefined);
    assert.equal(named("edit"), undefined);
  });
});

/** A row of the opener's kind. */
const hit = (id: string, group: string) => ({ id, title: id, category: "Open", keys: [], group });

describe("a list with a foot", () => {
  test("no hits: no rows, so the list says no matches", () => {
    assert.deepEqual(layout([], true, "first 5000 files"), []);
  });

  test("the foot comes under the hits, headings where the group changes", () => {
    assert.deepEqual(layout([hit("a", "Tabs"), hit("b", "Files")], true, "first 5000 files"), [
      " Tabs",
      0,
      " Files",
      1,
      "  first 5000 files",
    ]);
  });

  test("the last hit brings the foot, unless that would hide the hit", () => {
    const lines = layout([hit("a", "Files"), hit("b", "Files")], true, "foot");
    assert.equal(start(lines, 1, 3), 1);
    assert.equal(start(lines, 1, 1), 2);
    assert.equal(start(layout([hit("a", "Files")], false, "foot"), 0, 1), 0);
  });
});
