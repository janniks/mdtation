/**
 * The markdown files under a folder, for the opener. In a git work tree git lists them, with
 * its own `.gitignore` rules (nested files, global excludes, `info/exclude`); elsewhere, or when
 * git fails, a walk that skips dot folders and `node_modules` and reads no ignore files.
 */
import { spawn } from "node:child_process";
import { readdir } from "node:fs/promises";
import { join } from "node:path";

const MD = /\.(md|mdx|markdown)$/i;

const depth = (f: string) => f.split("/").length;

/** Paths relative to `root`, shallow ones first, then by path, at most `cap`; `full` says some were left out. */
export interface Found {
  readonly files: string[];
  readonly full: boolean;
}

/** The markdown files under `root`: git's list in a work tree, else a walk. */
export async function deep(root: string, cap = 5000): Promise<Found> {
  const files = (await git(root)) ?? (await walk(root, cap + 1));
  const order = files.toSorted((a, b) => depth(a) - depth(b) || (a < b ? -1 : 1));
  return { files: order.slice(0, cap), full: files.length > cap };
}

/** Tracked and untracked files that are not ignored, or undefined outside a work tree. A repo's
 * own config must run nothing: `core.fsmonitor` names a program git would start, so it is off. */
function git(root: string): Promise<string[] | undefined> {
  const args = ["-c", "core.fsmonitor=false", "ls-files", "-co", "--exclude-standard", "-z"];
  args.push("--", "*.md", "*.mdx", "*.markdown");
  return new Promise((done) => {
    let out = "";
    const child = spawn("git", args, { cwd: root, stdio: ["ignore", "pipe", "ignore"] });
    child.stdout.on("data", (d) => (out += d));
    child.on("error", () => done(undefined));
    child.on("close", (code) => done(code === 0 ? out.split("\0").filter(Boolean) : undefined));
  });
}

/** Breadth first under `root`, skipping dot entries and `node_modules`; stops at `cap` files. */
export async function walk(root: string, cap: number): Promise<string[]> {
  const files: string[] = [];
  const queue = [""];
  for (const rel of queue) {
    const list = await readdir(join(root, rel), { withFileTypes: true }).catch(() => []);
    for (const e of list) {
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      if (e.isDirectory()) queue.push(`${rel}${e.name}/`);
      else if (MD.test(e.name)) files.push(rel + e.name);
      if (files.length >= cap) return files;
    }
  }
  return files;
}
