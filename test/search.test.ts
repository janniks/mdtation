import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { find, mark, scan, slab, step } from "../src/core/search.ts";
import { SGR, strip } from "../src/core/sgr.ts";

describe("find", () => {
  test("lowercase ignores case, a capital makes it exact", () => {
    assert.deepEqual(find("Rollback and rollback", "rollback"), [0, 13]);
    assert.deepEqual(find("Rollback and rollback", "Rollback"), [0]);
  });

  test("literal text, no patterns", () => {
    assert.deepEqual(find("a.b axb", "a.b"), [0]);
    assert.deepEqual(find("f(x) and (", "("), [1, 9]);
    assert.deepEqual(find("a*b", "*"), [1]);
  });

  test("empty finds nothing, hits do not overlap, spaces count", () => {
    assert.deepEqual(find("anything", ""), []);
    assert.deepEqual(find("aaa", "aa"), [0]);
    assert.deepEqual(find("foo  foo", " foo"), [4]);
  });
});

describe("mark", () => {
  const styled = `plain ${SGR.bold}bold word${SGR.reset} tail`;

  test("strip(mark(x)) is strip(x)", () => {
    for (const q of ["bold", "d w", "ain bo", "tail", "zzz", "o"]) {
      assert.equal(strip(mark(styled, q, true)), strip(styled));
      assert.equal(strip(mark(styled, q, false)), strip(styled));
    }
  });

  test("the slab starts and ends at the hit", () => {
    assert.equal(mark("a needle b", "needle", true), `a ${SGR.bgHit}needle${SGR.reset} b`);
    assert.equal(mark("needle", "needle", true, 0), `${SGR.bgCur}needle${SGR.reset}`);
  });

  test("a reset inside a hit re-opens the slab; a style open before it is open after", () => {
    assert.equal(
      mark(styled, "d w", true),
      `plain ${SGR.bold}bol${SGR.bgHit}d w${SGR.reset}${SGR.bold}ord${SGR.reset} tail`,
    );
    assert.equal(
      mark(styled, "word t", true),
      `plain ${SGR.bold}bold ${SGR.bgHit}word${SGR.reset}${SGR.bgHit} t${SGR.reset}ail`,
    );
  });

  test("color off underlines, the current hit also bold", () => {
    assert.equal(slab(false, false), SGR.underline);
    assert.equal(
      mark("x y x", "x", false, 4),
      `${SGR.underline}x${SGR.reset} y ${slab(false, true)}x${SGR.reset}`,
    );
  });
});

describe("scan", () => {
  test("reading order, hidden lines give nothing, two hits on a line", () => {
    const lines = ["a needle", "", "needle needle", "hidden needle"];
    assert.deepEqual(
      scan(4, (l) => (l === 3 ? "" : lines[l]!), "needle"),
      [
        { line: 0, at: 2 },
        { line: 2, at: 0 },
        { line: 2, at: 7 },
      ],
    );
    assert.deepEqual(
      scan(4, (l) => lines[l]!, ""),
      [],
    );
  });
});

describe("step", () => {
  const hits = [
    { line: 2, at: 0 },
    { line: 5, at: 0 },
    { line: 5, at: 4 },
    { line: 5, at: 8 },
    { line: 8, at: 3 },
  ];

  test("next and previous, wrapping at both ends", () => {
    assert.deepEqual(step(hits, hits[0]!, 1), { i: 1, wrapped: false });
    assert.deepEqual(step(hits, hits[0]!, -1), { i: 4, wrapped: true });
    assert.deepEqual(step(hits, hits[4]!, 1), { i: 0, wrapped: true });
    assert.deepEqual(step(hits, hits[4]!, -1), { i: 3, wrapped: false });
  });

  test("hits on one line are visited in order", () => {
    assert.equal(step(hits, hits[1]!, 1).i, 2);
    assert.equal(step(hits, hits[2]!, 1).i, 3);
    assert.equal(step(hits, hits[3]!, -1).i, 2);
  });

  test("from a line between two hits, 1 takes the lower and -1 the upper", () => {
    assert.equal(step(hits, { line: 3, at: -1 }, 1).i, 1);
    assert.equal(step(hits, { line: 3, at: -1 }, -1).i, 0);
    // On a hit's own line, `at` -1 takes its first hit going down and skips it going up.
    assert.equal(step(hits, { line: 5, at: -1 }, 1).i, 1);
    assert.equal(step(hits, { line: 5, at: -1 }, -1).i, 0);
  });

  test("one hit stays; none gives -1", () => {
    assert.equal(step([{ line: 1, at: 0 }], { line: 1, at: 0 }, 1).i, 0);
    assert.deepEqual(step([], { line: 0, at: -1 }, 1), { i: -1, wrapped: false });
  });
});
