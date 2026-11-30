# Counts

Plan: `.github/plans/counts.md`.
Source: owner, 2026-11-30: "counts should apply to those too" (`G`, `gg`); the viewer should be "almost vim compatible, like our cursor movement, less too".
Follows `goto-line.md` (digits reserved, `42G` and `42gg` planned) and `friends-round-DRAFT.md` section 2.

## Why

- A vim or `less` reader types `42G` and expects line 42.
- Today the count is dropped and `G` goes to the end: the worst outcome, a jump to the wrong place.
- Counts work for `j` and `k` only (`numbers.md`).

## Rule

- Digits typed in VIEW mode build a count; the next key uses it, ignores it, or is cancelled by it.
- One count, one key: there is no count after the key and no multiplying of two counts.
- Where vim and `less` agree, do that; where they differ, take the smaller thing to build.

## Takes a count

Each bullet is a decision; the sub-bullet is the reason.

- `G` with N: go to source line N.
  - vim and `less` agree.
- `g` with N: go to source line N; a `g` typed straight after it does nothing.
  - `less` has `Ng`, vim has `Ngg`; top is one `g` here, so the second `g` of `42gg` must not send the reader to the top.
  - Any other key ends that pardon; `gg` without a count is top twice, as today.
- Line N for both is the `:` prompt's line N, through the same code.
  - 1-based source lines, hidden front matter counted, above the last line goes to the last line.
  - A hidden target: first reachable line, then next visible, else previous (`goto-line.md`).
  - Landing is the `jump` rule of `go()`: the line sits under the margin and the window is refilled, so no empty rows at the end.
  - One rule for both ways to name a line; vim's "stay if on screen, else centre" is not built.
- `j`, `k`, `down`, `up` with N: N source lines, unchanged.
  - Shipped and tested; relative line numbers depend on it.
- `ctrl+d`, `ctrl+u`, `pagedown`, `pageup` with N: N screen rows instead of a page, the caret keeps its screen row.
  - vim and `less` both read the count as lines for these keys.
  - Rows, not source lines: the page step is in rows since `fix/void`, and the count replaces its length only.
  - Not remembered: vim and `less` keep N as the new step; a hidden setting with no place on screen is not worth it.
- `ctrl+e`, `ctrl+y` with N: N steps of what the key does today, in one draw.
  - vim scrolls N lines.
- `]`, `[`, `}`, `{` with N: the Nth next or previous comment (agent comment), wrapping as today.
  - vim's `3]c` shape; it is the same step N times.
- `n`, `N` with N: the Nth next or previous match, wrapping; the badge says `WRAPPED` when any step wrapped.
  - vim and `less` agree.
  - Built only once `feat/search` is on main (see "Other branches").
- Long counts stop early.
  - A row walk stops when the caret no longer moves; a comment or match walk stops when it is back where it started.
  - So `9999]` costs one lap, not 9999 steps.

## Ignores a count

The count is dropped and the key acts as if typed alone.

- Every key that opens something: `:`, `o`, `/`, `?`, `a`, `c`, `e`, `r`, `m`, `f10`, the palette.
  - `open()` already clears the count; the prompt opens empty, the count is not carried into it.
  - vim's `5:` range has no meaning here.
- `ctrl+s`, `shift+c`, `shift+m` and every view toggle.
  - Running them once is what the reader meant; nothing is lost.
- A key with no command: the count is dropped, nothing else happens (today).

## Cancelled by a count

The count is dropped and the key does nothing.

- `Escape`: cancels the count and nothing else.
  - vim; and once search binds Escape to "clear highlight", a pending count must take the key first.
- `d` (archive comment).
  - In vim `5d` means five of something; archiving one thread would be a guess, and it changes the store.
- `q` and `ctrl+c` (quit).
  - vim's `ctrl+c` cancels a pending command; a reader who mistyped a count should not leave the file.

## Digits

- `0` starts or extends a count like any digit, as today.
  - There are no columns, so vim's "line start" has nothing to do.
- A count of zero makes the key a no-op, for every key in "Takes a count".
  - One rule; `0j` already works this way and is tested.
- Largest count: 999999, up from 9999; more digits stay at that number.
  - `12345G` must not land on line 9999.
- Digits inside an overlay are text, as today.

## Badge

- The pending count alone, as today: `42`.
  - It shows that digits were taken and what will be used; the key that follows is not known yet.
- It goes away with the key that uses, ignores or cancels it.

## Other branches

- `fix/void` lands first.
  - It moves the page step into `run()` as a row walk and adds the `land` rule to `go()` and `draw()`.
  - Counts change that walk's length and call `go()`; building before it means a conflict in `run()` and a second page step to delete.
- Counts land second: small, asked for by the owner, no key change.
- `feat/search` lands third; its key map waits for the panel.
  - Its spec says "`3n` is not built"; counts add it afterwards as one small change (plan, slice 3).
  - If search lands before counts, slice 3 folds into slice 2.
  - Search's Escape command must sit behind the count check in `onKey` (rule above).
  - If the panel moves "go to line" into the palette (`:42` Enter), nothing here changes: `NG` calls the line jump, not the prompt.
- Both specs touch `onKey` and `run()` in `src/ui/tui.ts`, in different lines; `src/core/commands.ts` is not touched here.

## Shape

- `src/ui/tui.ts` only, about 40 lines.
  - `onKey`: cap, the Escape and cancel checks, the swallowed `g`, and `run(id, n)` for every command.
  - `run`: `top` and `bottom` with a count call the same line jump as the `:` prompt; the page walk takes `n ?? height - 1`; `scrollDown` and `scrollUp` walk N rows; the comment case loops.
- No new module, no change to `commands.ts`, `viewport.ts` or `caret.ts`.
  - The count is shell state, as the comment in the command table says.

## Not built

- A remembered scroll amount for `ctrl+d`.
- Counts for `o`, `c`, view toggles; a count typed after the key; `0` as a motion.
- `Ctrl+f`, `ctrl+b`, `H`, `M`, `L`, `zz`, `N%`.
- vim's landing for `NG`.

## Open

Each has the answer taken above; the owner may overrule.

- `NG` lands like `:N` (under the margin), not vim's minimal scroll or centre.
- `N ctrl+d` is N rows this once and is not remembered.
- `d` and `q` are cancelled by a count instead of running once.
- Zero is a no-op for `G` too, though `:0` goes to line 1.
- The largest count is 999999.
