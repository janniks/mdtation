import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { COMMANDS } from "../src/core/commands.ts";
import { filter, jump, rows } from "../src/core/palette.ts";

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
