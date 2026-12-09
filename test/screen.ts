/**
 * The final screen of a raw pty capture, for tests. A tiny terminal: it follows cursor moves
 * (CUP, the only one OpenTUI's frame writer uses, plus the relative ones), erase and plain text,
 * and drops every other escape, intermediate bytes included (the cursor style `ESC [ 1 SP q`). Wide characters count as one cell, so keep test text ASCII.
 */
export function screen(raw: string, rows: number, cols: number): string[] {
  const grid = Array.from({ length: rows }, () => Array<string>(cols).fill(" "));
  let r = 0;
  let c = 0;
  const tok =
    // oxlint-disable-next-line no-control-regex -- escapes are the point here
    /\u001b\[([0-9;?>=$]*)[ -/]*([@-~])|\u001b[\]P_^][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b.|[^\u001b]/gsu;
  for (const m of raw.matchAll(tok)) {
    if (m[2]) {
      const n = m[1]!.split(";").map((x) => Number(x) || 0);
      if (m[2] === "H" || m[2] === "f") {
        r = Math.min(rows, Math.max(1, n[0] ?? 1)) - 1;
        c = Math.min(cols, Math.max(1, n[1] ?? 1)) - 1;
      } else if (m[2] === "A") r = Math.max(0, r - (n[0] || 1));
      else if (m[2] === "B") r = Math.min(rows - 1, r + (n[0] || 1));
      else if (m[2] === "C") c = Math.min(cols - 1, c + (n[0] || 1));
      else if (m[2] === "D") c = Math.max(0, c - (n[0] || 1));
      else if (m[2] === "J" && !m[1]!.startsWith("?")) grid.forEach((g) => g.fill(" "));
      else if (m[2] === "K") grid[r]!.fill(" ", c);
      continue;
    }
    const ch = m[0];
    if (ch.startsWith("\x1b")) continue;
    if (ch === "\r") c = 0;
    else if (ch === "\n") r = Math.min(rows - 1, r + 1);
    else if (ch >= " " && c < cols) grid[r]![c++] = ch;
  }
  return grid.map((g) => g.join("").trimEnd());
}
