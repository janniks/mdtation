# Search in the file

Spec: `.github/specs/search-DRAFT.md`.
Rename this file to `search-RUNNING.md` when the build starts.

## Before the first slice

- Build on top of `fix/void` once it is on main; rebase `feat/search` first.
- Do not edit `src/core/caret.ts` or `src/core/viewport.ts`.
- `src/core/renderer.ts`: touch only `RenderOptions`, `flow`, the new `body`, and the table line in the `render` loop.
- `src/ui/tui.ts`: call `go()`, do not change it.
- Tests are `node:test` in `test/`; PTY tests use `test/pty.ts` and its `usable` guard.
- Every slice: `npm test`, `npm run typecheck`, `npm run lint`, `npm run fmt:check` pass.
- Slices 1 to 4 share one changeset, `.changeset/search.md` (patch); each slice adds its line.
- Slice 5 has its own, `.changeset/slash.md` (patch).

## Slice 1: find a word from the palette

The whole path once: palette row, prompt, first match, highlight.
The prompt is the existing centred `Prompt`, not live yet.

- Files
  - `src/core/search.ts`: `find`, `mark`, `scan`.
  - `src/core/sgr.ts`, `src/core/theme.ts`: background codes `44` (match) and `45` (current) in both palettes.
  - `src/core/renderer.ts`: `RenderOptions.find`, exported `body`, used by `flow` and the table line.
  - `src/core/commands.ts`: `search`, title `Find in file`, category `Cursor`, no key, `menu: false`, empty handler.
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
  - Keys: `/`, `find in`, Enter, `needle`, Enter, `c`, a comment, Enter, `q`.
  - The saved comment resolves to `startLine === 4`.
  - The raw output holds the truecolor background of the current-match colour.
- Acceptance
  - [ ] All tests above pass.
  - [ ] Both new colours are at least 4.5 to 1 against the text drawn on them, in dark and light; the figures go in the log.
  - [ ] `scan` over a 5,000-line document is timed once under bun; the figure goes in the log. Above 16 ms: cache per document, query, options and width. Below: no cache.
- Changeset line: "Find in file: a `Find in file` command in the palette jumps to the first match and highlights every match. Lowercase ignores case, a capital makes it exact."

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
  - `n`, `shift+n` and `escape` match `next`, `prev`, `clear`; no chord is listed twice in the table.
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
  - `src/ui/prompt.ts`: options `foot` and `input`, method `note`.
  - `src/ui/tui.ts`: the `search` case uses them; the place at open is kept and restored on Escape and on `no matches`.
- Behaviour
  - One row on the status row: `/`, input, count at the right (`2 of 3`, `no matches`).
  - Each keystroke: restore the opening place, search from it, land, draw.
  - Escape: restore caret, top row, screen row and the earlier `find`.
  - Resize while open: the prompt stays on the last row (`place`).
  - `:` keeps its centred box.
- Tests, `test/tui.test.ts` (PTY)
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

## Slice 4: keys that break nothing

- Files
  - `src/core/commands.ts`: `search` gets `ctrl+f`; `palette` gets `ctrl+p` after `/`.
  - `README.md`: key list gains find, `n` and `N`.
- Tests
  - `test/commands.test.ts`: `ctrl+f` matches `search`, `ctrl+p` and `/` match `palette`.
  - PTY: `\x06` (ctrl+f), `needle`, Enter, comment lands on the match; `\x10` (ctrl+p) then `find in`, Enter opens the prompt (raw output holds the prompt's `/` row).
- Acceptance
  - [ ] All tests above pass.
  - [ ] Help shows `^f` for Find in file and `/` for the palette (the first key is the one shown).
- Changeset line: "`ctrl+f` finds in the file; `ctrl+p` opens the command palette too."

## Slice 5: `/` searches (waits for the owner)

Do not start before the owner answers the first open question in the spec.

- Files
  - `src/core/commands.ts`: `search` keys `/`, `ctrl+f`; `palette` keys `ctrl+p`.
  - `src/ui/palette.ts`: the header comment names `ctrl+p`.
  - `src/ui/tui.ts`: the find prompt's empty text reads `find…  ^p for commands`.
  - `README.md`: `/` is find, `^p` is the palette.
  - Existing PTY tests that open the palette with `/` switch to `\x10`.
- Tests
  - `test/commands.test.ts`: `/` matches `search`; `ctrl+p` matches `palette`.
  - PTY: `/needle`, Enter, `n`, comment lands on the second match.
- Acceptance
  - [ ] All tests pass, with no test left that opens the palette with `/`.
  - [ ] `grep` finds no "`/` palette" text in `README.md`, `src/` or the site copy.
- Changeset, `.changeset/slash.md`: "Changed: `/` now finds in the file, as in `less` and vim. The command palette moved to `ctrl+p`."

## Not in this plan

- Search in inline comments, counts (`3n`), `*`, regular expressions, a `Go` menu, a key setting.
- Any change in `web/`.

## Log

Append one bullet per commit: date, slice, commit, note.
