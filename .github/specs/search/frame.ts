/**
 * Find prompt under OpenTUI's test renderer (bun only, so not in `npm test`).
 * Run: timeout 60 bun .github/specs/search/frame.ts
 * Checks: the open prompt covers only the last row; typing draws in under 50 ms on 5,000 lines.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTestRenderer } from "@opentui/core/testing";

const home = mkdtempSync(join(tmpdir(), "mdt-frame-"));
process.env.MDTATION_HOME = home;
process.env.XDG_CONFIG_HOME = join(home, "cfg");
const { parseDocument } = await import("../../../src/core/document.ts");
const { TuiShell } = await import("../../../src/ui/tui.ts");

async function shell(text: string) {
  const t = await createTestRenderer({ width: 80, height: 24 });
  void new TuiShell(t.renderer, parseDocument(text));
  await t.renderOnce();
  return t;
}

// 1. The prompt covers the status row only.
{
  const t = await shell(readFileSync("test/tour.md", "utf-8"));
  const before = t.captureCharFrame().split("\n");
  await t.mockInput.pressKey("/");
  await t.renderOnce();
  const open = t.captureCharFrame().split("\n");
  const last = open.length - 1 - open.toReversed().findIndex((r) => r.trim());
  assert.match(open[last]!, /^\/ find… {2}: for commands/);
  open.forEach((r, i) => i !== last && assert.equal(r, before[i], `row ${i}`));
  await t.mockInput.typeText("the");
  await t.renderOnce();
  const typed = t.captureCharFrame().split("\n");
  assert.match(typed[last]!, /^\/ the .* \d+ of \d+ *$/);
  console.log("prompt row:", JSON.stringify(typed[last]!.trimEnd()));
  t.renderer.destroy();
}

// 2. A keystroke on 5,000 lines.
{
  const tour = readFileSync("test/tour.md", "utf-8").split("\n");
  const lines: string[] = [];
  while (lines.length < 5000) lines.push(...tour);
  const t = await shell(lines.slice(0, 5000).join("\n"));
  await t.mockInput.pressKey("/");
  await t.renderOnce();
  const times: number[] = [];
  for (const ch of "bold") {
    const at = performance.now();
    await t.mockInput.pressKey(ch);
    await t.renderOnce();
    times.push(performance.now() - at);
  }
  console.log("keystroke ms:", times.map((x) => x.toFixed(1)).join(" "));
  assert.ok(Math.max(...times) < 50);
  t.renderer.destroy();
}
console.log("ok");
process.exit(0);
