import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { version } from "../package.json";

test("--version prints the package version", () => {
  const out = execFileSync(process.execPath, ["--import", "tsx", "src/bin.ts", "--version"], {
    encoding: "utf-8",
  });
  assert.equal(out.trim(), version);
});
