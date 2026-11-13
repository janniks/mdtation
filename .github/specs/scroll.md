# Scroll the page, keep the cursor

Research from memory, not checked against current docs.

## Two meanings

- A: the cursor stays on its text line; the page moves under it, and the cursor is pushed only at the window edge.
- B: the cursor stays on its screen row; the page moves and the cursor takes the line that arrives there.

## Precedent

- Vim, less, tmux copy mode, man: `ctrl+e` down, `ctrl+y` up, one line. Meaning A.
- Vim `zt`, `zz`, `zb`: put the cursor line at the top, centre, bottom. Meaning A, in one jump.
- Helix: `z j`, `z k`. Kakoune: `v j`, `v k`. Meaning A, behind a view prefix.
- VS Code and Sublime Text: `ctrl+up`, `ctrl+down` (Sublime on macOS: `ctrl+alt+up`, `ctrl+alt+down`). Meaning A.
- Emacs: `scroll-up-line`, `scroll-down-line`, no default key; `scroll-lock-mode` is meaning B.
- Vim `ctrl+d`, `ctrl+u` and the Scroll Lock key: meaning B.
- The mouse wheel in most editors: meaning A.

## For mdtation

- Free today: `ctrl+e`, `ctrl+y`, `shift+j`, `shift+k`, `shift+up`, `shift+down`.
- Not usable: `ctrl+up`, `ctrl+down` (macOS Mission Control takes them), `Cmd` chords.
- Recommended: `ctrl+e` and `ctrl+y` (the vim and less habit), with `shift+j` and `shift+k` as a second pair for one-hand use.
- Meaning A fits the caret model: move the top row by one, then `fit` pushes the cursor only when it leaves the window.
- Counts work as for `j` and `k`: `5 ctrl+e`.
- Open: should the scroll margin push the cursor (vim does), or only the window edge?

## Built

- `ctrl+e` scrolls down, `ctrl+y` scrolls up, one screen row. Meaning B: the cursor keeps its screen row and takes the row that arrives there.
- Where the page cannot scroll (an end of the file, or empty rows already there) the cursor moves instead.
- Scrolling never makes empty rows; it drops the ones a jump or a reload left.
- Not built: counts, the `shift+j` and `shift+k` pair.

## Model

- Every motion is two answers: which line the cursor goes to, and which screen row that line lands on.
- A step (`j`, `k`, arrows, wheel): `View > Scroll behavior`.
  - `cursor` (default): the row moves by one; the window follows at the scroll margin.
  - `page`: the row stays; the page moves.
  - `ctrl+e`, `ctrl+y` do the other one.
- A section jump: `View > Section jump`. `cursor`: the row stays. `top`: row 0.
- A passive change (reload, comment, resize, toggle): the row stays. No setting.
- One shell method does every motion: `go(line, seg, rule, row)` in `src/ui/tui.ts`.
  - `jump`: strict fit, margin and refill (`:` line, comment jumps, the notice).
  - `follow`: the smallest window shift (a step in `cursor` mode, a count move).
  - `hold`: the line stays on screen row `row`, no refill (a step in `page` mode, a section jump).
- "Can the page scroll" is `free()` in `src/core/caret.ts`, pure and unit-tested.
- Not folded in: page keys, `g`, `G` (line-based, refill is the point), click (it sets the row itself), passive changes (`draw(mode, true)`).
- Open: `:` line and comment jumps could take the `hold` rule too. It is one argument per call site, and a behavior change.
