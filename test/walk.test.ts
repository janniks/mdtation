import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { deep } from "../src/core/walk.ts";

/** A temp folder holding `files` (each with a line of text). */
function tree(files: readonly string[]): string {
  const dir = mkdtempSync(join(tmpdir(), "mdt-walk-"));
  for (const f of files) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), "x\n");
  }
  return dir;
}

const has = (() => {
  try {
    execFileSync("git", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

describe("the files under a folder", () => {
  test("in a git work tree, git's ignore rules hold", { skip: !has }, async () => {
    const dir = tree([
      "a.md",
      "sub/b.mdx",
      "sub/deep/c.markdown",
      "ignored/d.md",
      "x.draft.md",
      "sub/e.draft.md",
      ".github/f.md",
      "notes.txt",
      "sub/.gitignore",
    ]);
    writeFileSync(join(dir, ".gitignore"), "ignored/\n*.draft.md\n");
    writeFileSync(join(dir, "sub/.gitignore"), "deep/\n");
    execFileSync("git", ["init", "-q"], { cwd: dir });
    assert.deepEqual(await deep(dir), {
      files: ["a.md", ".github/f.md", "sub/b.mdx"],
      full: false,
    });
    assert.deepEqual(await deep(join(dir, "sub")), { files: ["b.mdx"], full: false });
  });

  test("a repo's own config runs nothing (core.fsmonitor)", { skip: !has }, async () => {
    const dir = tree(["a.md"]);
    const mark = join(dir, "ran");
    writeFileSync(join(dir, "hook.sh"), `#!/bin/sh\ntouch ${mark}\n`);
    chmodSync(join(dir, "hook.sh"), 0o755);
    execFileSync("git", ["init", "-q"], { cwd: dir });
    execFileSync("git", ["add", "a.md"], { cwd: dir });
    execFileSync("git", ["config", "core.fsmonitor", join(dir, "hook.sh")], { cwd: dir });
    assert.deepEqual((await deep(dir)).files, ["a.md"]);
    assert.equal(existsSync(mark), false);
  });

  test("git: any case of .md, no deleted files, names whole", { skip: !has }, async () => {
    const names = Array.from(
      { length: 2000 },
      (_, i) => `${"ä".repeat(30)}${String(i).padStart(5, "0")}.md`,
    );
    const dir = tree(["a.md", "b.md", "docs/README.MD", ...names]);
    execFileSync("git", ["init", "-q"], { cwd: dir });
    execFileSync("git", ["add", "a.md", "b.md"], { cwd: dir });
    rmSync(join(dir, "a.md"));
    const { files } = await deep(dir);
    assert.ok(files.includes("docs/README.MD"));
    assert.ok(!files.includes("a.md"));
    assert.ok(files.includes("b.md"));
    assert.deepEqual(
      files.filter((f) => f.startsWith("ä")),
      names,
    );
  });

  test("elsewhere, a walk that skips dot folders and node_modules", async () => {
    const dir = tree([
      "a.md",
      "sub/b.md",
      "sub/deep/c.md",
      ".hidden/d.md",
      "node_modules/e.md",
      "f.txt",
    ]);
    assert.deepEqual(await deep(dir), {
      files: ["a.md", "sub/b.md", "sub/deep/c.md"],
      full: false,
    });
  });

  test("a cap stops the walk and says so", async () => {
    const dir = tree(["a.md", "b.md", "c.md", "sub/d.md", "sub/e.md"]);
    assert.deepEqual(await deep(dir, 3), { files: ["a.md", "b.md", "c.md"], full: true });
    assert.equal((await deep(dir, 5)).full, false);
  });

  test("a folder that is not there has no files", async () => {
    assert.deepEqual(await deep(join(tmpdir(), "mdt-walk-none-xyz")), { files: [], full: false });
  });
});
