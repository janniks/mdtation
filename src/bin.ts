import { defineCommand, runMain } from "citty";
import { existsSync } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { SKILL } from "./core/skill.ts";
import { parseDocument, type Document } from "./core/document.ts";
import { render as renderFrame } from "./core/renderer.ts";
import { createViewport, DEFAULT_WIDTH } from "./core/viewport.ts";
import { VERBS, me, run, split, watching } from "./verbs.ts";
import { version } from "../package.json";

runMain(
  defineCommand({
    meta: {
      name: "mdtation",
      version,
      description: "Desktop-style terminal markdown viewer with clipboard comments.",
    },
    args: {
      files: {
        type: "positional",
        description: `Markdown files to view, each a tab, or a folder to open one from (default .); then one of ${VERBS.join(", ")}, which takes one file`,
        required: false,
      },
      json: { type: "boolean", description: "list/read: JSON instead of markdown" },
      since: {
        type: "string",
        description: "list/read: only comments after last | <mark> | <iso>",
      },
      archived: { type: "boolean", description: "list/read: include archived comments" },
      archive: { type: "boolean", description: "list: archive what was printed" },
      author: {
        type: "string",
        description: "Act as this author (default $MDTATION_AUTHOR or agent)",
      },
      line: { type: "string", description: "add: 1-based line to comment on" },
      re: { type: "string", description: "add: id of the comment to reply to" },
      human: { type: "boolean", description: "add: a person, not an agent" },
      until: { type: "string", description: "watch: exit after this event (comment, open, quit)" },
      older: {
        type: "string",
        description: "prune: 1d, 7d, 30d, 1y (default: the retention setting)",
      },
    },
    async run({ args }) {
      const { files, verb, rest } = split(args._.map(String));
      if (files[0] === "skill") {
        process.stdout.write(SKILL);
        return;
      }
      // A later word with no `.` or `/` that names nothing on disk is a mistyped verb, not a file.
      const typo = files.slice(1).find((w) => !/[./]/.test(w) && !existsSync(w));
      if (typo) {
        die(`unknown verb ${typo}; try ${VERBS.join(", ")}`);
      }
      if (verb && verb !== "print" && files.length > 1) {
        die(`${verb} takes one file`);
      }
      const who = args.author ?? me();
      if (verb === "watch") {
        await watching(resolve(files[0]!), who, args, (s) => process.stdout.write(s));
        return;
      }
      if (verb && verb !== "print") {
        try {
          const r = await run(resolve(files[0]!), verb, rest, args, who);
          if (r.err) console.error(`mdtation: ${r.err}`);
          if (r.out) process.stdout.write(r.out);
        } catch (e) {
          die(e instanceof Error ? e.message : String(e));
        }
        return;
      }
      // Every file is read before the screen is taken; the same file twice (a symlink too) is one tab.
      // A folder is no tab: the opener starts open on it; with no file at all, on this folder.
      // One at a time, so the first that cannot be read is the one named.
      const found: Awaited<ReturnType<typeof read>>[] = [];
      for (const f of files) found.push(await read(f));
      const dir =
        found.find((x) => x.text === undefined)?.file ?? (files.length ? undefined : process.cwd());
      const pages = found.flatMap((x, i) =>
        x.text === undefined || found.findIndex((y) => y.real === x.real) < i
          ? []
          : [{ file: x.file, doc: parseDocument(x.text) }],
      );
      if (!pages.length && (verb === "print" || !process.stdout.isTTY)) {
        die("usage: mdtation <file>... [verb]");
      }
      if (verb === "print" || !process.stdout.isTTY) {
        for (const p of pages) await stdoutRender(p.doc);
        return;
      }
      // Fullscreen TUI via OpenTUI, imported lazily so the native core only
      // loads under Bun; on Node it rejects and we fall back to the stdout render.
      try {
        const { runTui } = await import("./ui/tui.ts");
        await runTui(pages.length ? pages : [{ file: "", doc: parseDocument("") }], dir);
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e ?? "renderer unavailable");
        console.error(
          `mdtation: fullscreen TUI unavailable (${why}); rendering to stdout. ` +
            "Use `print`, or run under Bun for the interactive TUI.",
        );
        for (const p of pages) await stdoutRender(p.doc);
      }
    },
  }),
);

/** `f` as a path, its real path, and its text, or no text for a folder; exits 1 when it cannot be read. */
async function read(f: string): Promise<{ file: string; real: string; text?: string }> {
  const file = resolve(f);
  try {
    const real = await realpath(file);
    return (await stat(real)).isDirectory()
      ? { file, real }
      : { file, real, text: await readFile(file, "utf-8") };
  } catch {
    return die(`cannot read ${file}`, 1);
  }
}

function die(msg: string, code = 2): never {
  console.error(`mdtation: ${msg}`);
  process.exit(code);
}

async function stdoutRender(doc: Document): Promise<void> {
  // No height limit: wrapped lines take several rows, and print shows them all.
  const vp = createViewport(0, 0, process.stdout.columns ?? DEFAULT_WIDTH, Infinity);
  process.stdout.write(renderFrame(doc, vp).join("\n") + "\n");
}
