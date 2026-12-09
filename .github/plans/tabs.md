# Tabs

Spec: `.github/specs/tabs-DRAFT.md`.
The owner approved the spec on 2026-12-09 with every recommended answer.
This plan is written for the recommended answers; an answer that differs changes the slice it names.
Built on 2026-12-09 in four slices; the log is below.

## Before the first slice

- Work in the worktree `.claude/worktrees/tabs`, branch `feat/tabs`; `node_modules` is a symlink, never install into it or commit it.
- Tests are `node:test` in `test/`; PTY tests use `test/pty.ts` (`usable` guard) and the real-pty harness `test/real.ts`.
  - The bun inside `node_modules` does not run in the Linux sandbox; the harness needs a `bun` on the path.
- Every slice: `npm test`, `npm run typecheck`, `npm run lint`, `npm run fmt:check` pass.
- Check the test count, not only the exit code (`PAPERCUTS.md`, 2026-10-20).
- A test that types into an overlay asserts the overlay it meant to open (`PAPERCUTS.md`, 2026-11-30).
- All slices share `.changeset/tabs.md` (patch); each slice adds its one line.
- Names: single words (`tab`, `tabs`, `add`, `show`, `shut`, `news`, `used`, `span`, `cut`).
- Design rules for every row drawn: no `·` or `|` as separators, one or two things in a row, no one-sided border, no weight change for state, nothing shifts.
- Commit after each slice; tick its boxes and add a row to the log.

## Slice 1: several files, `t` and `T`, `x`

Two commits: the move, then the feature.

- Commit 1, no behaviour change
  - `src/ui/tab.ts`: the `Tab` interface from the spec.
  - `src/ui/tui.ts`: the per-file fields move into `this.tab`; `tabs = [this.tab]`.
    - `reloadStore`, `reloadDoc`, `persist`, `follow` take a tab; they draw only when it is the front one.
    - `query` stays on the shell.
    - Keep the public `doc`, `store`, `vp`, `dirty` that tests read, as one-line getters.
  - No test changes; the whole suite passes as it is.
- Commit 2, files
  - `src/verbs.ts`: `split(words)` gives `{ files, verb, rest }` by the spec's grammar.
  - `src/bin.ts`: drop the `verb` positional, call `split(args._)`.
    - A verb with several files: exit 2, `<verb> takes one file`; `print` and a non-terminal stdout render each in order.
    - Read every file before the screen is taken; any that fails: exit 1 naming it.
    - Drop a second path with the same `realpath`.
  - `src/ui/tui.ts`
    - `runTui(pages)` takes `{ file, doc }[]`; `add`, `show`, `shut` as in the spec.
    - `show`: clear `news`, stamp `used`, refit the view, restart the glow clock, clear the count, draw.
    - `run`: `nextTab`, `prevTab` (round; a count on `t` is a place, on `T` a number of steps), `close`.
    - `close`: the `x again` guard for unsaved edits; `LAST TAB  q to quit` on the only tab; stop the watchers, log `quit`.
    - `quit`: the guard counts unsaved tabs; `dispose` stops every tab's watchers and logs `quit` for each.
    - A deleted file says `FILE DELETED` once when its tab is in front.
  - `src/core/commands.ts`: `nextTab` (`t`), `prevTab` (`shift+t`), `close` (`x`) in File, group `Tabs`; their `HANDLERS` rows.
  - `README.md`: usage line and the key table.
  - `test/real.ts`: `src` may be a list; every file is copied into the home and passed in order; `write:` still rewrites the first.
- Tests, `test/verbs.test.ts`
  - `split`: one file; three files; `a.md list`; `a.md b.md list`; `a.md add text here`; `./list` is a file; `skill`.
- Tests, `test/bin.test.ts`
  - `a.md b.md list` exits 2 with the message.
  - `a.md b.md print` prints both renders in order.
  - `a.md missing.md` exits 1 and names `missing.md`.
- Tests, `test/tabs.test.ts` (real pty, 80x24, `tour.md` and `fixtures/sentences.md`)
  - Start: the bar's right end reads `tour.md`.
  - `keys:t`: it reads `sentences.md` and the body is that file's first lines; `keys:t` again: `tour.md`.
  - `keys:T` from the first tab reaches the last.
  - `keys:10G`, `keys:t`, `keys:t`: the caret row is line 10 again (the place is per tab).
  - `keys:2t` is the second tab; `keys:7t` shows `NO TAB 7` and stays.
  - `keys:/` a word, Enter, `keys:t`, `keys:n`: the caret is on a hit in the second file (the query is global).
  - The same file given twice: `keys:t` shows `ONE TAB`.
  - `keys:x` then the bar reads the other file; `keys:x` again shows `LAST TAB`.
- Tests, `test/tui.test.ts` (PTY)
  - Two files, `t`, comment, quit: the comment is in the second file's json, the first file's json has none.
  - Both events logs hold one `open` and one `quit`.
  - A comment added by `mdtation <first> add` while the second is in front lands in the first tab: `t`, then `]` reaches it.
- Acceptance
  - [x] Commit 1 passes the suite with no test edited.
  - [x] All tests above pass.
    - The agent-comment test went to `test/tabs.test.ts`, through a new `cli:` step in `test/real.ts`.
  - [x] One file: every existing frame test is unchanged.
  - [x] Start-up with 50 copies of `sentences.md` measured and written in the log.
- Changeset: "Several files open as tabs: `mdtation a.md b.md`. `t` and `T` switch, `3t` goes to the third, `x` closes one."

## Slice 2: the strip

- Files
  - `src/core/tabs.ts`: `names(files)`, `span(widths, front, from, room)`.
  - `src/ui/chrome.ts`: `Strip`, one row; `set(tabs, front)` draws the window, the slab, the marks and the two counts; a click reports the tab, or the opener for a count.
  - `src/ui/tui.ts`
    - The strip sits between the bar and the crumb, visible from two tabs on; `fit()` counts its row.
    - The bar's right end drops the file name while it shows.
    - A back tab that reloaded sets `news`; `draw` passes marks to the strip.
    - A click with an overlay open only closes the overlay (`outside()`).
- Tests, `test/tabs.test.ts` (node, pure)
  - `names`: plain names; two `README.md` become `docs/README.md` and `site/README.md`; a name over 24 cells ends in `…`.
  - `span`: all fit gives 0; the front tab right of the window moves it just far enough; left likewise; a front tab inside leaves `from` alone.
- Tests, `test/tabs.test.ts` (real pty)
  - One file at 80x24: row 2 is the crumb, as today.
  - Two files: row 2 reads ` tour.md  sentences.md`, the crumb is row 3, the bar's right end is empty.
  - `keys:x`: the strip is gone and row 2 is the crumb.
  - Twelve files at 80 columns, `keys:7t`: the row holds the seventh name whole and a count at each end; the row is 80 cells.
  - `keys:t`, then `write:` on the first file: its tab ends in `•`; `keys:T`: the mark is gone and the changed lines glow.
  - `size:40x24` with three tabs: the front name is whole.
- Tests, `test/tui.test.ts` (PTY)
  - A click on the second name brings that file to the front.
- Acceptance
  - [x] All tests above pass.
    - The click test went to `test/tabs.test.ts` (`real` with an SGR click), with the others.
  - [x] No tab changes its column when a mark appears (asserted in the `write:` test).
  - [x] Screens at 80x24 with 1, 3 and 12 tabs saved under `research/tabs/shots/` (git-ignored, as the build brief asked) for the owner.
- Changeset: "A strip of tab names under the menu bar; a dot marks a tab that changed in the background or has unsaved edits."

## Slice 3: the opener

- Files
  - `src/core/tabs.ts`: `cut(query)`, `rows(query, tabs, files)`.
  - `src/ui/palette.ts`: a dim heading row where `group` changes; one helper maps a screen row to a hit, used by draw, hover and click.
  - `src/ui/tui.ts`
    - `open`: read the directory (`readdirSync`, folders and markdown, no dot files), build the palette with `rank` and `sel` from `rows`.
    - Enter on a tab: `show`; on a file: `add`; on a folder: reopen with its path as the query.
    - Escape closes and changes nothing.
  - `src/core/commands.ts`: `open` (`shift+o`), File, group `Tabs`.
  - `src/bin.ts`: a directory argument, or none, starts the opener on that directory; with no file the one tab has `file: ""`, and the first file opened replaces it.
  - `README.md`.
- Tests, `test/tabs.test.ts` (node, pure)
  - `cut`: `re`, `docs/re`, `../`, `/abs/x`.
  - `rows`: tabs come first; the front tab and open files are absent; folders before files; an empty group has no rows.
  - `rows`: `sel` is the best score, a tab on a tie; an empty query selects the most recently used tab, else the first file.
  - `rows`: marks are the matched letters.
- Tests, `test/tabs.test.ts` (real pty, a home with `a.md`, `b.md`, `notes.md`, `sub/c.md`)
  - `a.md`, `keys:O`: the box is titled `Open`, has `Files` and no `Tabs` heading, lists `sub/`, `b.md`, `notes.md` and not `a.md`.
  - `keys:no\r`: the strip reads ` a.md  notes.md` with `notes.md` in front.
  - `keys:O`: `Tabs` holds `a.md` selected; `keys:\r` brings `a.md` back; `keys:O\r` again brings `notes.md`.
  - `keys:O`, `keys:sub/`: the list is `c.md`; Enter opens it as the third tab.
  - `keys:O`, Escape: the frame equals the one before.
  - Started on the directory: the opener is open, the page behind is empty; Enter on `a.md` gives one tab and no strip.
- Tests, `test/palette.test.ts` or `test/tui.test.ts`
  - The command palette and the outline draw as before (no heading without groups).
- Acceptance
  - [x] All tests above pass.
    - `test/real.ts` copies a folder whole and takes the paths to open, for the folder tests.
  - [x] The opener at 80x24 with both groups saved under `research/tabs/shots/` (git-ignored, as the build brief asked).
- Changeset: "`O` opens files: one list of the open tabs and the files next to the page, with fuzzy matching; folders can be walked."

## Slice 4: `gt` and the `:` names

- Files
  - `src/ui/tui.ts`
    - `pardon` becomes one field holding the view before a `top` and its count, alive for one key.
    - `nextTab` or `prevTab` right after it: put the view back, use that count.
    - The palette's `rank`: `e name` and `b name` are one row that opens the opener with `name`.
  - `src/core/commands.ts`: `alias` on `Command`; `n`, `bn` next; `p`, `bp` previous; `e`, `b`, `ls` open; `d`, `bd` close.
  - `src/core/palette.ts`: `filter` puts an exact alias first.
  - `README.md`: the aliases in the key table.
- Tests, `test/palette.test.ts`
  - `filter(COMMANDS, "n")[0]` is `nextTab`; `"ne"` is not; `"e"`, `"d"`, `"ls"` likewise.
- Tests, `test/tabs.test.ts` (real pty)
  - Two files, `keys:10G`, `keys:gt`, `keys:gT`: the first tab's caret is on line 10, not the top.
  - `keys:2gt` from the first tab is the second tab, and the first keeps its line.
  - `keys:g`, `keys:j`, `keys:t`: the first tab was left on line 2 (the `g` stood).
  - `keys:3gg` still goes to line 3 (`counts.md` unchanged).
  - `keys::n\r` is the next tab; `keys::d\r` closes one; `keys::e no\r` shows the opener with `no` typed.
- Acceptance
  - [x] All tests above pass.
    - `g` on `tour.md` goes to line 6, its first line of text, so `10G g j` leaves the caret on line 7.
  - [x] Every test of `test/counts.test.ts` passes untouched.
- Changeset: "`gt`, `gT` and `3gt` work as in vim; `:n`, `:p`, `:e`, `:b`, `:d` as in `less` and vim."

## Not in this plan

- stdin, splits, session restore, recursive search, tab reordering, links into new tabs.
- Shared watchers per directory; measure first (slice 1's start-up figure).
- Any change in `web/`.

## Log

| slice | commits | result |
|---|---|---|
| 1 | `8ae6208` refactor(tui): what belongs to the file lives in a Tab; feat(tui): several files open as tabs | 405 of 405 tests; start-up at 80x24, median of 5: 1 file 167 ms, 50 copies of `sentences.md` 193 ms |
| 2 | feat(tui): a strip of tab names under the menu bar | 415 of 415 tests |
| 3 | feat(tui): O opens files, from the tabs and the folder | 426 of 426 tests |
| 4 | feat(tui): gt, gT, 3gt and the : names for tabs | 434 of 434 tests |
| owner changes | 440f139 the + button; 2c33841 one height; dfbdaae names only; subfolder search | 435, 436, 436, 442 of as many tests |
| review fixes (2026-12-09) | 2f256bc fsmonitor; f9ca129 tab across awaits; 8ce4914 per-tab key state; 467ebbb :d confirm; 6d0c8f2 narrow strip; cdc5c28 walk; 9ce37f2 opener; 5059043 palette foot; 872bd9a cli; b783fef outside clicks; 4a30f29 fade; 823f82d cleanup | 467 of 467 tests |
| second review (2026-12-09) | fix(tui): a file opened from the folder page comes to the front under a popup | 468 of 468 tests |
