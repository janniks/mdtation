import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { test } from "node:test";
import { version } from "../package.json";

test("--version prints the package version", () => {
  const out = execFileSync(process.execPath, ["--import", "tsx", "src/bin.ts", "--version"], {
    encoding: "utf-8",
  });
  assert.equal(out.trim(), version);
});

const cli = (...args: string[]) =>
  spawnSync(process.execPath, ["--import", "tsx", "src/bin.ts", ...args], { encoding: "utf-8" });

test("a verb takes one file", () => {
  const r = cli("test/tour.md", "test/fixtures/tiny.md", "list");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /list takes one file/);
});

test("print renders each file in order", () => {
  const both = cli("test/tour.md", "test/fixtures/tiny.md", "print").stdout;
  assert.equal(
    both,
    cli("test/tour.md", "print").stdout + cli("test/fixtures/tiny.md", "print").stdout,
  );
});

test("a file that cannot be read exits 1 and names it", () => {
  const r = cli("test/tour.md", "missing.md");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /cannot read .*missing\.md/);
});
