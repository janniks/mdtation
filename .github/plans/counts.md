# Counts

Spec: `.github/specs/counts.md`.
Renamed back to `counts.md` when the build was done.

## Before the first slice

- Wait for `fix/void` on main, then rebase `feat/counts` on it.
- Land before `feat/search`; if search is on main first, do slice 3 inside slice 2.
- Edit `src/ui/tui.ts`, tests, `README.md` and the changeset; not `src/core/`.
- Tests are `node:test` in `test/`; PTY tests use `test/pty.ts` (`usable` guard) and `test/real.ts` from `fix/void`.
- Every slice: `npm test`, `npm run typecheck`, `npm run lint`, `npm run fmt:check` pass.
- Check the test count, not only the exit code (`PAPERCUTS.md`, 2026-10-20).
- Both slices share `.changeset/counts.md` (patch).
- Names: single words (`n`, `line`, `ate`).

## Slice 1: `42G`, `42g`, and what a count does to other keys

- Files
  - `src/ui/tui.ts`
    - `onKey`: cap 999999; pass `n` to `run` for every command.
    - `onKey`: with a pending count, `escape`, `archive` and `quit` return after the count is dropped.
    - `onKey`: one boolean field; set when a counted `g` ran, a following `g` is swallowed, any key clears it.
    - `run`: `top` or `bottom` with `n`: zero returns; else the `:` prompt's jump with `n - 1` clamped to the last line.
    - Take that jump out of the prompt's `submit` into one method, used by both.
  - `test/tui.test.ts`: the existing count test expects `2g` and `2G` on line 2 now (`startLine === 1`), not top and bottom.
  - `README.md`: one row in the key table for counts.
  - `.changeset/counts.md`.
- Tests, `test/tui.test.ts` (PTY, comment anchor pattern)
  - Ten distinct lines: `7G` then comment resolves to `startLine === 6`.
  - `3gg` resolves to `startLine === 2`, not 0.
  - `3g`, `j`, `g` resolves to 0 (the pardon ended).
  - `999G` resolves to the last line; `0G` does not move.
  - Front matter of three lines, hidden: `5G` resolves to `startLine === 4`; `2G` resolves to the first reachable line.
  - `:5` Enter and `5G` give the same `startLine`.
  - `3d` on a commented line: the thread is still live; `d` after it archives.
  - `3q`, then a comment, then `q`: the comment is saved, so the first `q` did not quit.
  - `4`, Escape, `j`: one line down.
  - `12345G` in a 12,400-line file resolves to `startLine === 12344`.
- Tests, `test/counts.test.ts` (real pty, `real()` from `fix/void`)
  - `test/fixtures/sentences.md` at 80x24, `keys:150G`: the caret row shows line 150's text and sits `margin` rows under the top.
  - `keys:281G` (last line): no empty row above the status row.
  - `keys:42`: the badge corner reads `42`; after `keys:42\x1b` it reads `VIEW`.
- Acceptance
  - [x] All tests above pass.
  - [x] `G` and `g` without a count behave as before (existing tests untouched except the two expectations).
  - [x] No new export, no change under `src/core/`.
- Changeset: "Counts reach `G` and `g`: `42G` and `42gg` go to line 42, as in vim and `less`. Escape, `d` and `q` after a count only cancel it."

## Slice 2: rows, steps and comments

- Files
  - `src/ui/tui.ts`
    - Page walk: `n ?? this.view.height - 1` rows, stop when the caret no longer moves.
    - `scrollDown`, `scrollUp`: walk `n ?? 1` rows, one `go()`, same rule choice as `move()` makes.
    - Comment case: repeat `n ?? 1` times on a local viewport, stop when back on the starting line, one `go()`.
  - `README.md`: the counts row names these keys.
- Tests, `test/counts.test.ts` (real pty)
  - `sentences.md` at 80x24: `keys:5\x04` moves the top row by five rows and the caret stays on its screen row.
  - `keys:5\x04` then `keys:5\x15` gives the first screen again.
  - `keys:3\x05` equals `keys:\x05\x05\x05`, screen for screen.
  - `keys:9999\x04` ends on the last line with no empty row above the status row, in under two seconds.
- Tests, `test/tui.test.ts` (PTY)
  - Comments on lines 2, 4, 6, 8: from line 1, `3]` then `e` edits the comment on line 6; `2[` from there reaches line 2.
  - `5]` wraps to line 2; `9999]` returns within the step timeout.
  - One agent comment among them: `2}` stays on it.
- Acceptance
  - [x] All tests above pass.
  - [x] A counted key draws once; the figure for `9999 ctrl+d` on `sentences.md` goes in the log.
- Changeset, appended: "A count before `ctrl+d`, `ctrl+u`, `ctrl+e`, `ctrl+y` is a number of rows, and before `[`, `]`, `{`, `}` a number of comments."

## Slice 3: `3n`, once search is on main

- Files
  - `src/ui/tui.ts`: the `next` and `prev` cases call search's `step` `n ?? 1` times, stop when back on the first hit, keep `WRAPPED` if any step wrapped.
  - `.github/specs/search.md`: the "Counts (`3n`) are not built" bullet points here.
- Test, `test/tui.test.ts` (PTY)
  - `needle` on lines 3, 6, 9: find, Enter, `2n`, comment resolves to `startLine === 8`; `2n` again shows `WRAPPED`.
  - A pending count then Escape keeps the highlight; a second Escape clears it.
- Acceptance
  - [x] All tests above pass.
- Changeset, appended: "`3n` and `3N` step three matches."

## Not in this plan

- Remembered scroll amount, `H` `M` `L`, `zz`, `N%`, `ctrl+f`, `ctrl+b`.
- Any change in `web/`.

## Log

Append one bullet per commit: date, slice, commit, note.

- 2026-11-30, before slice 1: rebased `feat/counts` onto `fix/void` (35c9280); after slice 2 again onto its rewritten head 9ec0cde (`--onto`), not yet on main.
- 2026-11-30, slice 1, b20b8b3: `NG`, `Ng`, the swallowed second `g`, cap 999999, Escape/`d`/`q` cancel; `jump()` is the one line jump for `:` and `NG`.
  - `test/real.ts` takes its frame before quitting and sends Escape before `q`, since a pending count now swallows `q`.
  - Full suite 361/361, 0 skipped.
- 2026-11-30, slice 2, bbe7833: page, scroll and comment keys take a count; `stride()` walks rows and stops where the caret stops.
  - Figure: `9999 ctrl+d` on `sentences.md` at 80x24 takes 4.3 to 9.3 ms in `run()`, one plain `ctrl+d` 1.7 to 7.8 ms (3 runs each), one draw.
  - `test/pty.ts` `tui()` takes an optional home, so the CLI can seed agent comments first.
  - The comment test checks each landing with a new comment (`c`) instead of `e`, so one assertion covers every step.
  - Slice 3 (`3n`) skipped: search is not on main.
- 2026-11-30, gates on 9ec0cde + 3 commits: 366/366 tests, 0 skipped; typecheck, oxlint (0 errors), oxfmt clean.
  - Real pty on `test/tour.md` 80x24 (`research/counts/shots/`): `42G` and `42gg` on Ln 42 under the margin; `3 ctrl+d` Ln 6 to 9, caret row kept; `12` shows the badge `12`, Escape then `j` gives Ln 7; `5}` equals `}}}}}` with five agent comments.
- 2026-11-30, slice 3, on `feat/search` after its rebase onto 3db84e4: `3n`/`3N` call `step` up to N times, stop once back on the first hit reached, keep `WRAPPED` if any step wrapped.
  - The palette's `Go to line N` row calls `jump()`.
  - PTY: `2n` from line 3 comments on line 9; `2N` wraps; Escape after a count keeps the highlight, a second Escape clears it.
