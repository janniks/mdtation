# Search in the file

Spec: `.github/specs/search.md`.
Renamed back to `search.md` when the build is done.

## Before the first slice

- Built on `a9805f8`, then rebased onto `feat/counts` (3db84e4, which holds `fix/void` 9ec0cde).
- Do not edit `src/core/caret.ts` or `src/core/viewport.ts`.
- `src/core/renderer.ts`: touch only `RenderOptions`, `flow`, the new `body`, and the table line in the `render` loop.
- `src/ui/tui.ts`: call `go()`, do not change it.
- Tests are `node:test` in `test/`; PTY tests use `test/pty.ts` and its `usable` guard.
- Every slice: `npm test`, `npm run typecheck`, `npm run lint`, `npm run fmt:check` pass.
- All slices share one changeset, `.changeset/search.md` (patch); each slice adds its line.
- Key map: decided 2026-11-30 (spec, "Keys"): `/` find, `n`/`shift+n` step, `escape` clear, `:` palette.
  - Owner rule: no new ctrl keys; no `p` binding.
  - The key change ships in slice 1, in one release, with one "Changed:" changeset line.
  - Go to line folds into the palette: a digits-only query is one row `Go to line N`.

## Slice 1: `/` finds a word

The whole path once: key, prompt, first match, highlight.
The key change ships here, so no build ever has search without `/`.
The prompt is the existing centred `Prompt`, not live yet.

- Files
  - `src/core/search.ts`: `find`, `mark`, `scan`.
  - `src/core/sgr.ts`, `src/core/theme.ts`: background codes `44` (match) and `45` (current) in both palettes.
  - `src/core/renderer.ts`: `RenderOptions.find`, exported `body`, used by `flow` and the table line.
  - `src/core/commands.ts`: `search`, title `Find in file`, category `Cursor`, key `/`, `menu: false`, empty handler; the `palette` key becomes `:`; `goto` keeps no key.
  - `src/core/palette.ts`: `jump(query)`, the `Go to line N` row for a digits-only query.
  - `src/ui/palette.ts`: the header comment names `:`.
  - `README.md`, Help, site copy (`site/COPY.md`, `site/app/gifs.ts`, `site/rec/README.md`): `/` is find, `:` is the palette.
  - Existing tests that open the palette with `/` switch to `:` (`test/commands.test.ts`, PTY tests in `test/tui.test.ts`); the go-to-line PTY tests go through the palette.
  - `src/ui/tui.ts`: field `find`, case `search` (open `Prompt` titled `Find`), `find` passed in `paint`; case `palette` ranks with `jump` first; case `goto` opens the palette waiting for a number; the go-to-line `Prompt` goes.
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
  - The same through the palette: `:`, `find in`, Enter, `needle`, Enter.
  - `:42` Enter on a long file, then a comment: it resolves to `startLine === 41`.
- Tests, `test/commands.test.ts`
  - `/` matches `search`; `:` matches `palette`; `goto` has no key; no chord is listed twice in the table.
- Tests, `test/palette.test.ts`
  - `jump`: digits give one `Go to line N` row; text, signs and empty give none.
  - The saved comment resolves to `startLine === 4`.
  - The raw output holds the truecolor background of the current-match colour.
- Acceptance
  - [x] All tests above pass.
  - [x] Both new colours are at least 4.5 to 1 against the text drawn on them, in dark and light; the figures go in the log.
  - [x] Help shows `/` for Find in file and `:` for the palette (the first key is the one shown).
  - [x] `grep` finds no text that calls `/` the palette key in `README.md`, `src/` or the site copy.
  - [x] `scan` over a 5,000-line document is timed once under bun; the figure goes in the log. Above 16 ms: cache per document, query, options and width. Below: no cache.
- Changeset line: "Changed: `/` now finds in the file, as in less and vim, and the command palette moved to `:`; `:42` still goes to line 42. Every match is highlighted; lowercase ignores case, a capital makes it exact."

## Slice 2: `n`, `N` and Escape

- Files
  - `src/core/search.ts`: `step`.
  - `src/core/commands.ts`: `next` (`n`, `Next match`), `prev` (`shift+n`, `Previous match`), `clear` (`escape`, `Clear search highlight`); category `Cursor`, `menu: false`; all three are palette rows too.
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
  - [x] All tests above pass.
  - [x] Help lists `n`, `N` and `Esc` under `Cursor`.
- Changeset line: "`n` and `N` step to the next and previous match and wrap at the ends; Escape puts the highlight away."

## Slice 3: live prompt on the status row

- Files
  - `src/ui/prompt.ts`: options `foot`, `input` and `hint`, method `note`.
  - `src/ui/tui.ts`: the `search` case uses them; the place at open is kept and restored on Escape and on `no matches`.
- Behaviour
  - One row on the status row: `/`, input, count at the right (`2 of 3`, `no matches`).
  - The empty input reads `find…  : for commands`.
  - Each keystroke: restore the opening place, search from it, land, draw.
  - Escape: restore caret, top row, screen row and the earlier `find`.
  - Resize while open: the prompt stays on the last row (`place`).
  - The `:` palette keeps its centred box.
- Tests, `test/tui.test.ts` (PTY)
  - Open the prompt and type nothing: the raw output matches `: for commands`.
  - Type `nee` without Enter: the raw output holds the match background and `1 of 3`.
  - Type `zzz`: the raw output matches `no matches`.
  - Open, type `needle`, Escape, comment: it resolves to the line the caret was on before.
  - Open with a search active, type another word, Escape, `n`: the step uses the earlier query (comment lands on its match).
  - A 24-row terminal with the match on the last body row: the row is visible in the raw output while the prompt is open (the prompt covers the status row only).
- Test under the OpenTUI test renderer (`@opentui/core/testing`, run with bun, as the `stable` scenarios were)
  - With the prompt open the frame's last row starts with `/` and ends with the count; every other row equals the frame without the prompt.
  - If the test renderer cannot run under `npm test`, keep the scenario file in `.github/specs/search/` and note the command in the log.
- Acceptance
  - [x] All tests above pass.
  - [x] A keystroke in the prompt on the 5,000-line document draws in under 50 ms; the figure goes in the log.
- Changeset line: "The find prompt sits on the status row and searches as you type, with a count; Escape goes back to where you were."

## Not in this plan

- Search in inline comments, counts (`3n`), `*`, regular expressions, a `Go` menu, a key setting.
- Any change in `web/`.

## Log

Append one bullet per commit: date, slice, commit, note.

- 2026-11-30, keys, `docs(search): key map decided, palette moves to colon`: `/` find, `n`/`N`, Escape, `:` palette with `:42`; no `p`.
- 2026-11-30, slice 1, `feat(search): slash finds in the file, palette moves to colon`.
  - Contrast against `text`: dark `#2e4a5e` 7.45, `#3f6a88` 4.63; light `#d3e3f1` 10.25, `#9cc2e4` 7.20.
  - `scan` over 5,000 lines of `test/tour.md` under bun: 21 to 24 ms, so the plain text is cached; cached 0.6 to 0.9 ms.
  - The palette input focuses at once, so `:42` Enter in one burst works (PAPERCUTS).
  - PTY suite: run with `node --import tsx --test test/tui.test.ts`; under `npm test` it skips (`node_modules/.bin/bun` shim).
- 2026-11-30, slice 2, `feat(search): n and N step through matches, Escape clears`.
  - `step` landed in slice 1 already (the first jump uses it); slice 2 adds the commands, badges and the clear.
  - The query lives apart from the highlight, so `n` after Escape lights it again.
  - PTY: the badge is written as changed cells only, so after `SAVED` the test looks for `WRAPP`.
- 2026-11-30, slice 3, `feat(search): live find prompt on the status row`.
  - Test renderer scenario: `.github/specs/search/frame.ts`, run `timeout 60 bun .github/specs/search/frame.ts` (OpenTUI native, so not in `npm test`).
  - Keystroke on 5,000 lines: 33 to 38 ms for the first (builds the plain-text cache), then 1.3 to 2.2 ms.
  - The shell set a border style on every overlay, which turned a border on; it now styles only bordered ones.
  - The last-body-row PTY check is covered by the frame scenario instead (every row but the last equals the frame without the prompt).
- 2026-11-30, rebase: `feat/search` onto `fix/void` 9ec0cde, then `--onto feat/counts` 3db84e4; conflicts only in the notes files and `tui.ts` (counts' `jump()` kept as the one line jump; the palette row calls it).
  - `fix(search): off-screen hits land as section jumps do`: on `fix/void`, `hold` refills; an off-screen hit uses `land`.
  - `test/void.test.ts` opened the palette with `/`; now `:` (PAPERCUTS).
- 2026-11-30, gates on the final head: `node --import tsx --test test/*.test.ts` 391/391, 0 skipped (`npm test` 358 pass, 33 skipped: its `bun` shim); `tsc` clean; oxlint 0 errors; oxfmt clean; `bun .github/specs/search/frame.ts` ok.
  - Real pty on `test/tour.md` 80x24 (`research/search/shots/`): `/` shows `find…  : for commands`; `bold` shows `1 of 3`; Enter `1 OF 3` on Ln 10; `n` `2 OF 3` Ln 11; `N` back to Ln 10; Escape `VIEW`, slabs gone; `:` palette; `:42` one row `Go to line 42`; Enter lands on Ln 42.
