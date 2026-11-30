# Search in the file

Spec: `.github/specs/search.md`.
Rename this file to `search-RUNNING.md` when the build starts.

## Before the first slice

- Build on top of `fix/void` once it is on main; rebase `feat/search` first.
- Do not edit `src/core/caret.ts` or `src/core/viewport.ts`.
- `src/core/renderer.ts`: touch only `RenderOptions`, `flow`, the new `body`, and the table line in the `render` loop.
- `src/ui/tui.ts`: call `go()`, do not change it.
- Tests are `node:test` in `test/`; PTY tests use `test/pty.ts` and its `usable` guard.
- Every slice: `npm test`, `npm run typecheck`, `npm run lint`, `npm run fmt:check` pass.
- All slices share one changeset, `.changeset/search.md` (patch); each slice adds its line.
- Key map: pending panel. Do not start slice 1 until the spec's "Keys" section no longer says so.
  - The chords below (`/`, `ctrl+f`, `p`, `ctrl+p`, `escape`) are the current proposal; swap in the final map, the tasks stay the same.
  - Fixed either way: the key change ships in slice 1, in one release, with one "Changed:" changeset line.

## Slice 1: `/` finds a word

The whole path once: key, prompt, first match, highlight.
The key change ships here, so no build ever has search without `/`.
The prompt is the existing centred `Prompt`, not live yet.

- Files
  - `src/core/search.ts`: `find`, `mark`, `scan`.
  - `src/core/sgr.ts`, `src/core/theme.ts`: background codes `44` (match) and `45` (current) in both palettes.
  - `src/core/renderer.ts`: `RenderOptions.find`, exported `body`, used by `flow` and the table line.
  - `src/core/commands.ts`: `search`, title `Find in file`, category `Cursor`, keys `/`, `ctrl+f`, `menu: false`, empty handler; `palette` keys become `p`, `ctrl+p`.
  - `src/ui/palette.ts`: the header comment names `p`.
  - `README.md`: `/` is find, `p` is the palette.
  - Existing tests that open the palette with `/` switch to `p` (`test/commands.test.ts`, PTY tests in `test/tui.test.ts`).
  - `src/ui/tui.ts`: field `find`, case `search` (open `Prompt` titled `Find`), `find` passed in `paint`.
- Behaviour
  - Enter: first match at or after the caret line, else from the top; the caret goes to its wrap row.
  - On screen: `go(line, seg, "follow")`. Off screen: `go(line, seg, "hold", row)` by the `land` setting.
  - No match: badge `NO MATCH`, the caret does not move. Empty: nothing.
- Tests, `test/search.test.ts`
  - `find`: lowercase query ignores case; a capital makes it exact; `a.b` and `(` are literal; empty gives none; `aa` in `aaa` is one hit.
  - `mark`: `strip(mark(x))` equals `strip(x)`; the slab starts and ends at the right visible offset; a reset inside a hit re-opens it; a style open before the hit is open after it.
  - `scan`: reading order; a hidden line (`""`) gives nothing; two hits on one line.
- Tests, `test/renderer.test.ts`
  - Marks hidden: `bold word` matches `**bold** word`.
  - Flow on: a query across two source lines matches, on the paragraph's first line.
  - Hidden frontmatter does not match; shown frontmatter does.
  - Links hidden: the target does not match.
  - A query across a wrap marks both rows, and `flow` returns the same row count with and without `find`.
  - Color off: the hit is underlined, no background code.
- Test, `test/tui.test.ts` (PTY)
  - File with `needle` on source line 5 only.
  - Keys: `/`, `needle`, Enter, `c`, a comment, Enter, `q`.
  - The same through `\x06` (ctrl+f), and through `p`, `find in`, Enter, `needle`, Enter.
  - `\x10` (ctrl+p) opens the palette: `find in`, Enter, `needle`, Enter lands the same.
- Tests, `test/commands.test.ts`
  - `/` and `ctrl+f` match `search`; `p` and `ctrl+p` match `palette`; no chord is listed twice in the table.
  - The saved comment resolves to `startLine === 4`.
  - The raw output holds the truecolor background of the current-match colour.
- Acceptance
  - [ ] All tests above pass.
  - [ ] Both new colours are at least 4.5 to 1 against the text drawn on them, in dark and light; the figures go in the log.
  - [ ] Help shows `/` for Find in file and `p` for the palette (the first key is the one shown).
  - [ ] `grep` finds no text that calls `/` the palette key in `README.md`, `src/` or the site copy.
  - [ ] `scan` over a 5,000-line document is timed once under bun; the figure goes in the log. Above 16 ms: cache per document, query, options and width. Below: no cache.
- Changeset line: "Changed: `/` now finds in the file, as in `less` and vim, and the command palette moved to `p` (`ctrl+p` works too). `ctrl+f` finds as well. Every match is highlighted; lowercase ignores case, a capital makes it exact."

## Slice 2: `n`, `N` and Escape

- Files
  - `src/core/search.ts`: `step`.
  - `src/core/commands.ts`: `next` (`n`, `Next match`), `prev` (`shift+n`, `Previous match`), `clear` (`escape`, `Clear search highlight`); category `Cursor`, `menu: false`.
  - `src/ui/tui.ts`: three cases in `run`; badges `2 OF 3`, `1 OF 3  WRAPPED`, `NO SEARCH`, `NO MATCH`.
- Behaviour
  - Start from the current match while the caret is on its line, else from the caret line.
  - `clear` drops the highlight and keeps the query; `n` lights it again.
  - A file reload drops the current mark and keeps the query.
- Tests, `test/search.test.ts`
  - `step`: next and previous; wrap flag at both ends; one hit stays; no hits gives `-1`; three hits on one line are visited in order; from a line between two hits, `1` takes the lower and `-1` the upper.
- Tests, `test/commands.test.ts`
  - `n`, `shift+n` and `escape` match `next`, `prev`, `clear`.
- Tests, `test/tui.test.ts` (PTY)
  - `needle` on source lines 3, 6 and 9: find, Enter, `n`, `n`, comment; it resolves to `startLine === 8`.
  - One more `n`: the raw output matches `WRAPPED`, and a comment resolves to `startLine === 2`.
  - `N` from the first match: `WRAPPED`, comment on `startLine === 8`.
  - `n` in a fresh session: raw output matches `NO SEARCH`.
  - Escape, then `G` and `g` (a full repaint of the first screen): the output after the Escape burst holds no match background.
- Acceptance
  - [ ] All tests above pass.
  - [ ] Help lists `n`, `N` and `Esc` under `Cursor`.
- Changeset line: "`n` and `N` step to the next and previous match and wrap at the ends; Escape puts the highlight away."

## Slice 3: live prompt on the status row

- Files
  - `src/ui/prompt.ts`: options `foot`, `input` and `hint`, method `note`.
  - `src/ui/tui.ts`: the `search` case uses them; the place at open is kept and restored on Escape and on `no matches`.
- Behaviour
  - One row on the status row: `/`, input, count at the right (`2 of 3`, `no matches`).
  - The empty input reads `find…  p for commands`.
  - Each keystroke: restore the opening place, search from it, land, draw.
  - Escape: restore caret, top row, screen row and the earlier `find`.
  - Resize while open: the prompt stays on the last row (`place`).
  - `:` keeps its centred box.
- Tests, `test/tui.test.ts` (PTY)
  - Open the prompt and type nothing: the raw output matches `p for commands`.
  - Type `nee` without Enter: the raw output holds the match background and `1 of 3`.
  - Type `zzz`: the raw output matches `no matches`.
  - Open, type `needle`, Escape, comment: it resolves to the line the caret was on before.
  - Open with a search active, type another word, Escape, `n`: the step uses the earlier query (comment lands on its match).
  - A 24-row terminal with the match on the last body row: the row is visible in the raw output while the prompt is open (the prompt covers the status row only).
- Test under the OpenTUI test renderer (`@opentui/core/testing`, run with bun, as the `stable` scenarios were)
  - With the prompt open the frame's last row starts with `/` and ends with the count; every other row equals the frame without the prompt.
  - If the test renderer cannot run under `npm test`, keep the scenario file in `.github/specs/search/` and note the command in the log.
- Acceptance
  - [ ] All tests above pass.
  - [ ] A keystroke in the prompt on the 5,000-line document draws in under 50 ms; the figure goes in the log.
- Changeset line: "The find prompt sits on the status row and searches as you type, with a count; Escape goes back to where you were."

## Not in this plan

- Search in inline comments, counts (`3n`), `*`, regular expressions, a `Go` menu, a key setting.
- Any change in `web/`.

## Log

Append one bullet per commit: date, slice, commit, note.
