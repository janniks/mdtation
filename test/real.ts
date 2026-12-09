/**
 * The real TUI in a real pseudo-terminal (`script`, Linux), for tests and for looking at a case by hand.
 * Steps run in order, each once the screen has settled: `keys:<text>` types, `size:<cols>x<rows>`
 * resizes the terminal (SIGWINCH), `write:<path>` rewrites the first open file from another one,
 * `rm:` deletes it,
 * `cli:<json array>` runs `mdtation <first file> ...array` beside it (an agent's verb),
 * `wait:<ms>` lets time pass, `until:<text>` waits (up to 8 s) for the screen to show the text.
 * Several files open as tabs, in order; a folder is copied whole. `args` names what to open, relative
 * to the copies' home, when it is not the copies themselves.
 * By hand: bun test/real.ts <file[,file...]> <cols> <rows> [step...]
 */
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { screen } from "./screen.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The final screen (one string per row) after `steps`, on a copy of `src` (or of each, as tabs). */
export async function real(
  src: string | readonly string[],
  cols: number,
  rows: number,
  steps: readonly string[],
  args?: readonly string[],
): Promise<string[]> {
  const home = mkdtempSync(join(tmpdir(), "mdt-real-"));
  const copies = [src].flat().map((s) => {
    const to = join(home, basename(s));
    cpSync(s, to, { recursive: true });
    return to;
  });
  const files = args ? args.map((a) => join(home, a)) : copies;
  const file = files[0]!;
  const tty = join(home, "tty");
  const env = {
    ...process.env,
    MDTATION_HOME: home,
    XDG_CONFIG_HOME: join(home, "cfg"),
    TERM: "xterm-256color",
  };
  const child = spawn(
    "script",
    [
      "-qec",
      `stty rows ${rows} cols ${cols}; tty > ${tty}; bun src/bin.ts ${files.join(" ")}`,
      "/dev/null",
    ],
    { env, stdio: ["pipe", "pipe", "ignore"] },
  );
  let raw = "";
  child.stdout.on("data", (d) => (raw += d));
  // Poll until the output changes (when `fresh`) and then stays quiet, within a cap.
  const settle = async (fresh: boolean) => {
    const from = raw.length;
    const t = Date.now();
    let seen = raw.length;
    let still = Date.now();
    while (Date.now() - t < 8000) {
      await sleep(50);
      if (raw.length !== seen) {
        seen = raw.length;
        still = Date.now();
      }
      const moved = raw.length > from || !fresh || Date.now() - t > 1500;
      if (moved && Date.now() - still > 300) return;
    }
  };
  await settle(true);
  let size = [cols, rows];
  for (const s of steps) {
    const arg = s.slice(s.indexOf(":") + 1);
    if (s.startsWith("size:")) {
      size = arg.split("x").map(Number);
      while (!existsSync(tty)) await sleep(50);
      execFileSync("stty", [
        "-F",
        readFileSync(tty, "utf-8").trim(),
        "cols",
        `${size[0]}`,
        "rows",
        `${size[1]}`,
      ]);
    } else if (s.startsWith("write:")) {
      copyFileSync(arg, file);
    } else if (s.startsWith("rm:")) {
      rmSync(file);
    } else if (s.startsWith("wait:")) {
      await sleep(Number(arg));
    } else if (s.startsWith("until:")) {
      const t = Date.now();
      while (
        !screen(raw, size[1]!, size[0]!).some((r) => r.includes(arg)) &&
        Date.now() - t < 8000
      ) {
        await sleep(50);
      }
    } else if (s.startsWith("cli:")) {
      execFileSync("bun", ["src/bin.ts", file, ...JSON.parse(arg)], { env, stdio: "ignore" });
    } else {
      child.stdin.write(arg);
    }
    await settle(true);
  }
  // The frame as the steps left it; Escape first, so a pending count cannot swallow the `q`.
  const out = screen(raw, size[1]!, size[0]!);
  child.stdin.write("\x1b");
  await sleep(200);
  child.stdin.write("q");
  setTimeout(() => child.kill(), 5000).unref();
  await new Promise((r) => child.once("close", r));
  return out;
}

if (import.meta.main) {
  const [src, cols, rows, ...steps] = process.argv.slice(2);
  const out = await real(src!.split(","), Number(cols), Number(rows), steps);
  console.log(out.map((l) => `|${l}`).join("\n"));
}
