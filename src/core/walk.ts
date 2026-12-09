/**
 * The markdown files under a folder, for the opener. In a git work tree git lists them, with
 * its own `.gitignore` rules (nested files, global excludes, `info/exclude`); elsewhere, or when
 * git fails, a walk that skips dot folders and `node_modules` and reads no ignore files.
 */
import { spawn } from "node:child_process";
import { readdir } from "node:fs/promises";
import { join } from "node:path";

/** A markdown file name, any case; the opener lists these. */
export const MD = /\.(md|mdx|markdown)$/i;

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
 * own config must run nothing: `core.fsmonitor` names a program git would start, so it is off.
 * `-t` tags each path; a tracked file deleted from disk comes twice, once tagged `R`, and is left out. */
function git(root: string): Promise<string[] | undefined> {
  const args = ["-c", "core.fsmonitor=false", "ls-files", "-cdot", "--exclude-standard", "-z"];
  args.push("--", ":(icase)*.md", ":(icase)*.mdx", ":(icase)*.markdown");
  return new Promise((done) => {
    let out = "";
    const child = spawn("git", args, { cwd: root, stdio: ["ignore", "pipe", "ignore"] });
    // Decode across chunks: a name's bytes may arrive split.
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (d: string) => (out += d));
    child.on("error", () => done(undefined));
    child.on("close", (code) => {
      const list = out.split("\0").filter(Boolean);
      const gone = new Set(list.filter((l) => l.startsWith("R ")).map((l) => l.slice(2)));
      done(
        code === 0
          ? [...new Set(list.map((l) => l.slice(2)))].filter((f) => !gone.has(f))
          : undefined,
      );
    });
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
