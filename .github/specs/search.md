# Search in the file

Status: final; the key map was decided by the owner on 2026-11-30 (see "Keys").
Plan: `.github/plans/search.md` (`search-RUNNING.md` while building).
Source: GitHub issue #10, item 3 (and a check of item 4).

## Why

- A reader of a 300-line plan wants "where does it say rollback".
- Today: `o` finds headings, `:` finds a line number, nothing finds body text.
- `less` and `vim` readers type `/word`, then `n` and `N`.
- In mdtation `/` opens the command palette, so that reflex lands in the wrong place.

## What

- A one-row prompt on the status row takes a query.
- Matches light up in the page as you type, and the page moves to the first one.
- Enter stays on the match; Escape goes back to where you were.
- `n` and `N` step to the next and previous match, wrapping at the ends.
- Escape in VIEW mode puts the highlight away.

```
  ## Rollback
> If the deploy fails, the [rollback] runs first.
  A second rollback is manual.

 /rollback                                            2 of 3
```

## Research

From memory, not checked against current docs.
Only what changed a decision is listed.

- `less`: `/`, `n`, `N`; `-i` ignores case unless the pattern has a capital; the highlight stays until `ESC-u`.
  - Gave: smart case with no toggle, and a highlight that stays until it is put away.
  - `less` puts the match line on the first row, so every `n` moves the page; not taken.
- `vim`: `incsearch` moves the page while typing and Escape restores it; `hlsearch` stays until `:noh`; `wrapscan` prints "search hit BOTTOM, continuing at TOP"; `[3/12]` count; the page scrolls only when the match is off screen.
  - Gave: the live preview with restore, the wrap notice, the count, and "no scroll when the match is already on screen".
- `bat` and `delta` hand paging to `less`, so `/`, `n`, `N` is what terminal markdown readers already have.
  - Gave: the case for `/` as the search key (see "Keys").
- Glow: its pager has no search inside a document; `/` filters the file list.
  - Gave: nothing to copy; in-file search is a gap among terminal markdown readers.
- VS Code: find widget with "3 of 12"; Escape closes it and clears the highlight; the markdown preview searches the rendered text.
  - Gave: the count wording and Escape as the clear key.
- Obsidian: reading view searches rendered text, edit view searches source.
  - Gave: a reader searches what it shows.

## Design

Each bullet is a decision; the sub-bullet is the reason.

### What is searched

- The rendered text of each line, not the source.
  - The reader types what is on screen.
  - With marks hidden (the default) `**bold** word` reads `bold word`; a source search would miss `bold word`.
  - The highlight is painted in rendered rows, so match positions are needed in rendered text anyway.
- Rule: what has no cell on screen cannot match.
  - Hidden frontmatter: not searched. Shown frontmatter: searched.
  - Link targets: searched only while `Show links` is on.
  - Marks (`**`, backticks, `#`): searched only while they are shown.
  - Hidden fence rows: not searched.
  - One rule, no per-kind switches, and every match has a place to land.
- Lines merged by `Flow paragraphs` match as the paragraph they are drawn as.
  - A query can cross the source line break, as it reads on screen.
  - The hit belongs to the paragraph's first line, the only one with rows.
- Wrapped rows: the match runs on the unwrapped line, so a query can cross a wrap.
  - Wrap drops the space at the break; matching row by row would miss `two words` there.
- Tables: the row as laid out and cut to the width; text past the `…` does not match.
  - It is not on screen; the hit count can change with the width.
- Inline comment rows: not searched in the first version.
  - Comments have their own keys (`[`, `]`, `a`) and can be off screen by a toggle.
  - See "Later".
- Literal text, no regular expressions.
  - `.`, `(` and `*` are common in docs and code and must mean themselves.
  - A bad pattern needs an error state; a literal never fails.
- Smart case: an all-lowercase query ignores case; one capital makes it exact.
  - `less -i` and vim `smartcase`; no toggle and no setting to build.
- The query is not trimmed; an empty query is no search.
  - ` foo` with the leading space is a fair query.
- Matches do not overlap: `aa` in `aaa` is one hit.

### Prompt

- One row on top of the status row, full width: `/`, the input, the count at the right.
  - The `less` and `vim` place; it covers no body row, so the live highlight is never hidden.
  - A centred box would sit on the matches it previews.
- Opens empty.
  - `n` repeats the last query; prefilling needs select-all, which the input does not have.
- Live: each keystroke searches again from the place the prompt was opened.
  - First match at or after that place; none below, then the first from the top.
  - The page lands on it (see "Landing") and all matches light up.
- Count at the right: `2 of 3`, or `no matches`.
  - `no matches`: the page goes back to the opening place.
- Enter: close, stay on the match, keep the highlight, remember the query.
  - Enter with no match: close, back to the opening place, badge `NO MATCH`.
  - Enter on an empty query: close, nothing changes, the earlier search stays.
- Escape: close, restore caret, top row and screen row, and the search that was active before.
  - Same as the outline popup.
- A click outside closes it only while the input is empty, as `Prompt` and `Modal` do.
- A reload waits while the prompt is open, as for every overlay.

### Highlight

- Every match sits on a slab; the current one on a stronger slab.
  - Two new background colours per palette in `theme.ts`, each at least 4.5 to 1 against the text on it.
  - Not the yellow of the comment mark, so the two never read as one thing.
- Color off: matches are underlined, the current one also bold.
  - A search whose matches cannot be seen is broken; attributes need no colour.
- Stays through scrolling, reload, resize and view toggles.
  - The renderer derives it from the query on each draw, so it cannot go stale.
- Cleared by Escape in VIEW mode, or replaced by a new search.
  - The query is kept: `n` after Escape lights it up again, as vim does after `:noh`.
- The "current" mark is dropped on a file reload; the next `n` starts from the caret.

### `n` and `N`

- `n`: next match in reading order; `N`: previous. No direction flag.
  - There is one search direction, so vim's "`N` reverses the last search" is not needed.
- Start: the current match while the caret is still on its line, else the caret line.
  - Several hits on one line are stepped through one by one.
  - After the caret was moved by hand, `n` takes the first hit on or below the caret line, `N` the last above it.
- Badge after each step: `2 OF 3`.
- Past the last match it wraps to the first: `1 OF 3  WRAPPED`; the same the other way.
  - `less` stops at the end; a reader with three hits wants the loop.
- No query yet: badge `NO SEARCH`. Query without hits: `NO MATCH`.
- Counts: `3n` and `3N` step three matches, built with counts (`.github/plans/counts.md`, slice 3).
- `*` (search the word under the cursor): not now.
  - The caret is a row, not a column; there is no word under it.
  - Later a mouse selection can seed the prompt instead.

### Landing

- A search jump is an explicit jump: it keeps its landing row.
- Match row already inside the window: the page stays, only the caret moves.
  - vim and VS Code; several hits on one screen are read without motion.
- Match off screen: its row lands on the screen row the caret is on now.
  - The eye stays, the text moves; the outline's default (`land` = `cursor`).
  - With `land` = `top` it lands on the first row, as a section jump does.
  - No refill: near the end empty rows show below, as after a section jump.
  - After `fix/void`: never blank rows above line 1; that rule lives in `hold`, not here.
- The caret goes to the wrap row the match starts on, not to the line's first row.
- Both cases use `go()` as it is (`follow`, and `land` off screen, the section-jump rule from `fix/void` that holds the row without a refill); no change to `caret.ts` or `viewport.ts`.

### Triggers

- `/` opens the prompt, from the first release.
- Palette row `Find in file`, command id `search`.
  - The palette filter reads title and id, so both "find" and "search" find it.
- `n`, `shift+n`, `escape`: free today.
- Palette rows `Next match`, `Previous match`, `Clear search highlight` (`next`, `prev`, `clear`).
- `menu: false`, like `goto` and `outline`; no menu change.

## Keys

### Today (`src/core/commands.ts`)

- `ctrl+s`: Save.
- `/`: Command palette.
- `q`, `ctrl+c`: Quit.
- `shift+m`: Capture mouse.
- `m`: Show menu bar.
- `j`, `down`: Cursor down.
- `k`, `up`: Cursor up.
- `ctrl+d`, `pagedown`: Page down.
- `ctrl+u`, `pageup`: Page up.
- `ctrl+e`: Alternate down.
- `ctrl+y`: Alternate up.
- `g`: Top.
- `shift+g`: Bottom.
- `:`: Go to line.
- `o`: Go to section (outline).
- `c`: New comment.
- `e`: Edit comment.
- `r`: Reply.
- `d`: Archive comment.
- `[`, `]`: Previous, next comment.
- `{`, `}`: Previous, next agent comment.
- `a`: Show all.
- `shift+c`: Copy all to clipboard.
- `?`: Help.
- Owned by the shell, not the table: `0` to `9` (counts), `f10` (menu bar).
- No key: Reload, Settings, every View toggle, Show all in editor, the comment options.

### Conflicts

- `/`: the only real one. Palette today, search in `less`, `vim`, `bat`, `delta`.
- `p`: free in the TUI at 9e249bb. In the web app `p` is "Download PDF".
- `n`, `shift+n`: no owner in the TUI. In the web app `n` is "New file".
- `escape`: free in VIEW mode; every overlay takes it first.
- `?`: Help here, backward search in `less` and `vim`.
- `:`: Go to line here, the command line in vim.

### New bindings (decided)

Owner decision of 2026-11-30, on the advisers' recommendation.
Owner rule: no new ctrl keys; a new binding is a plain key or shift plus a key.

- `/`: Find in file. This is the breaking change.
  - The key the issue asks for, and the reflex of everyone coming from a pager.
- `:`: Command palette, moved off `/`.
  - A fuzzy palette, not a vim ex line: it filters commands by title as before.
  - A digits-only query shows one row, `Go to line N`, so `:42` Enter still goes to line 42.
  - The standalone go-to-line prompt goes away.
  - `Go to line` stays a palette command by name (no key); it opens the palette waiting for a number.
- `n`, `shift+n`: Next match, Previous match, wrapping at the ends.
- `escape`: Clear search highlight, in VIEW mode only; an open overlay takes Escape first.
  - Also a palette row, `Clear search highlight`.
- `o`: stays the outline. Search does not look at headings in any special way.
- `?`: stays Help, over the backward search it means in `less` and `vim`.
  - `N` and the wrap cover backward search.
- No `p` binding, and no new ctrl keys anywhere.

### How the breaking change ships

- In the first search release; no staged flip and no setting.
  - Users are few and below 1.0 every release is a patch.
- One changeset line starts with "Changed:" and says `/` now finds and the palette moved to `:`, where `:42` still goes to line 42.
- The empty find prompt reads `find…  : for commands`, so a reader who wanted the palette sees where it went.
- README key list and the site copy change by hand; the help dialog and palette hints follow from the command table.

## Other parts

- Comments: a match on a commented line lands on the line's row, not in the thread.
  - Thread text is found with `a` (Show all) today.
- Outline: unchanged. `o` filters headings by fuzzy match; search is literal and reads the body.
  - The highlight stays lit while the outline previews.
- Web app (`web/`): no find of its own; the browser's own find searches the rendered page and ignores case.
  - Same model as here: rendered text, lowercase ignores case.
  - `n` differs (New file there, next match here); no web work in this spec.
- Issue #10, item 4 (outline): covered by `o`, unreleased in `.changeset/outline.md`.
  - The issue text could not be read here (`gh` is not logged in), so this is checked against `outline.md` only.
  - Not built there and possibly asked for: step keys for next and previous heading, `#` in the palette, setext (underlined) headings, `center` landing, a back key.

## Shape

- `src/core/search.ts`, new, pure, about 70 lines.
  - `find(text, query)`: start offsets of the hits in plain text, smart case.
  - `mark(styled, query, on, cur?)`: the SGR text with a slab under each hit, by visible offset.
    - A reset inside a hit re-opens the slab; after the hit it resets and re-opens the styles that were open.
    - So `wrapStyled` and `lit` work unchanged, and `strip(mark(x))` equals `strip(x)`.
  - `scan(total, text, query)`: all hits as `{ line, at }` in reading order; `text(line)` is the plain rendered line, `""` when hidden.
    - A callback, so `search.ts` does not import the renderer.
  - `step(hits, from, dir)`: index of the next or previous hit and whether it wrapped.
- `src/core/renderer.ts`, small.
  - `RenderOptions.find?: { query, line?, at? }`.
  - `body(doc, line, opts, cols)`, exported: the styled line before wrapping (table row or `bodyFor`), marked when `find` is set.
  - `flow` and the table branch of `render` call it; nothing else moves.
- `src/core/sgr.ts`, `src/core/theme.ts`: two background codes (`44`, `45`) and their colours in both palettes.
- `src/core/commands.ts`: `search` (`/`), `next`, `prev`, `clear` with empty handlers; `palette` moves to `:`; `goto` keeps no key.
- `src/core/palette.ts`: `jump(query)`, the `Go to line N` row for a digits-only query.
- `src/ui/prompt.ts`: options `foot` (one row on the status row, no border), `input(text)` (called per keystroke) and `hint` (the empty text), and a `note(text)` method for the count.
- `src/ui/tui.ts`: one field `find?: { query, line?, at? }`, four cases in `run`, `find` passed in `paint`.
  - The wrap row of a hit: the first row of `flow()` that carries the current-match colour.
- Size guess: 150 lines in `src`, 120 in tests.

## Overlap with `fix/void`

- `fix/void` edits `caret.ts`, `viewport.ts`, the top of `render()`, and `go`, `draw` and the outline case in `tui.ts`.
- This work edits neither `caret.ts` nor `viewport.ts`.
- `renderer.ts`: `RenderOptions`, `flow`, and the table line in the `render` loop; other hunks than `fix/void`.
- `tui.ts`: new cases in `run`, one field, one option in `paint`; `go` is called, not changed.
- Build after `fix/void` lands, on top of it.

## Later

- Search inside inline comment rows, landing on the note row.
- Up and down in the prompt step through matches while it stays open.
- A selection seeds the prompt.
- A `Go` menu with Find, Go to line, Go to section.
- The palette on the status row too, so both prompts sit in one place.
- Whole word and regular expressions.

## Decided

Owner decisions of 2026-11-30.
Checked entries took the recommendation and the owner may still overrule them.

- [x] Find takes its final key in the first release, with no staged flip.
- [x] `/` is that key.
- [x] No new ctrl keys: new bindings are plain keys or shift plus a key (owner rule).
- [x] The palette moves to `:`; a digits-only query is `Go to line N`; the find prompt hints `: for commands`.
  - No `p` binding; the standalone go-to-line prompt is gone.
- [x] `?` stays Help; `:` is a fuzzy palette, not an ex line.
- [x] A match off screen lands on the caret's screen row, following `land`.
  - may be overruled: `margin` rows under the top, as other jumps do.
- [x] Hidden text never matches (a link target while links are hidden, hidden frontmatter).
  - may be overruled: search the source of hidden parts and reveal them on a hit.
- [x] Inline comments are not searched in the first version.
  - may be overruled: search note rows and land on them.
- [x] Count wording: `2 of 3` in the prompt, `2 OF 3` in the badge.
  - may be overruled: one spelling for both.
- [x] The highlight stays until it is cleared by key.
- [x] Escape in VIEW mode is that key, plus the palette row `Clear search highlight`.
  - may be overruled: drop it on the first cursor move.
