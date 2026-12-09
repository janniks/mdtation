# Tabs

Status: approved by the owner on 2026-12-09, every open question at its recommended answer; being built.
Plan: `.github/plans/tabs.md`.
Source: owner, 2026-12-09: view several files at once as tabs, keys to jump between them, a quick-open in the style of VS Code and Sublime Text with fuzzy matching over the open tabs and the files of the same directory as two groups, several files on the command line, and tabs added from a file browser.
Lifts "Multiple files / workspace view (single file v1)" from `mdtation.md`.

## Concept

mdtation holds a list of tabs, one per file, and shows one of them: the front tab.
A tab owns everything that belongs to its file (text, comments, caret, watcher), the shell owns everything that belongs to the reader (settings, theme, the last search, the one overlay).
A strip of names appears under the menu bar from the second tab on, so one file looks exactly as it does today.
`t` and `T` step through the tabs, `O` opens one overlay that is both the tab switcher and the file browser: open tabs on top, the files of the directory below, one fuzzy query over both.
The command line takes several files, and the comment store, the events log and every `mdtation <file> <verb>` stay per file, so an agent addresses a file by its path as it does today.

## Mockups

All at 80 columns, taken from real frames of `test/tour.md` with the new rows drawn in.
The `‾` row is not on screen: it marks the cells that carry the front tab's slab (`THEME.active` behind `THEME.text`), and the `+` button's slab (`THEME.input`).

### Tab strip, three tabs

```
 File  View  Comments  Help
 tour.md  README.md  counts.md•  +
         ‾‾‾‾‾‾‾‾‾‾‾            ‾‾‾
 mdtation tour
> # mdtation tour

  ## Inline
 Ln 6/53  0 comments                                                       VIEW
```

- One row, bar colour, between the menu bar and the crumb.
- A tab is ` name `: one cell of padding each side, so names sit two cells apart and need no separator.
- Front tab: the slab and `THEME.text`; the others: `THEME.muted` on the bar.
- State is colour and one mark, never weight.
  - `•` in the tab's own right padding cell: the file or its comments changed while the tab was in the back (`THEME.badge`), else it has unsaved edits (`THEME.warn`).
  - The mark takes a cell the tab already has, so no tab moves when it appears.
- The file name leaves the bar's right end while the strip shows; `(unsaved changes)` stays there.
- A click on a tab brings it to the front; with an overlay open the click only closes the overlay, as on the menu bar.
- ` + ` after the last tab and one blank cell: a button that opens the opener, as `O` does (added on the owner's request, 2026-12-09).
  - `+` in `THEME.muted` on `THEME.input`, the slab one step off the bar (the input field's colour); the `+` on it is 4.2 to 1 in both themes.
  - No border, no weight; the strip has no hover state, so neither has the `+`.

### One tab

```
 File  View  Comments  Help                                            tour.md
 mdtation tour
> # mdtation tour

  ## Inline
 Ln 6/53  0 comments                                                       VIEW
```

- No strip: the screen is today's, cell for cell.
- The strip row appears when the second tab opens and goes when the second last closes.
  - Both moments replace the whole page anyway (the new tab comes to the front, or the closed one leaves), so no text the reader is looking at shifts.

### Many tabs

```
 ‹2  search.md  counts.md  caret.md  toast.md  scroll.md  outline.md      4›  +
                                              ‾‾‾‾‾‾‾‾‾‾‾                    ‾‾‾
```

- Tabs never shrink; a name longer than 24 cells is cut with `…`.
- When they do not fit, the strip is a window on the row of tabs.
  - The window moves only as far as it must to show the front tab whole, as the web strip does (`reveal` in `web/src/Tabs.tsx`).
  - Four cells at each end are kept for the count of tabs hidden on that side, in `THEME.muted`; an end with none hidden stays blank.
  - A click on a count opens the opener.
  - The `+` takes the right end, after the count; the window keeps its three cells, so nothing moves when tabs start to overflow.
- Twelve tabs here: two hidden left, six shown, four hidden right.

### Opener, empty query

```
┌────────────────────────── Open ──────────────────────────┐
│type a file name…                                         │
│──────────────────────────────────────────────────────────│
│ Tabs                                                     │
│  tour.md                                                 │
│  counts.md                                               │
│ Files  ~/code/mdtation/.github/specs                     │
│  ../                                                     │
│  search/                                                 │
│  caret.md                                                │
│  dialogue.md                                             │
│  golden-path.md                                          │
│  outline.md                                              │
└──────────────────────────────────────────────────────────┘
```

- The existing palette box (`src/ui/palette.ts`), plus a dim heading row where the group changes.
- The box keeps one height, so it is never thin and never resizes while typing; spare rows sit under the list (the owner's request, 2026-12-09).
  - Two thirds of the screen, at least 16 rows (12 list rows), at most the screen less 4: 16 rows at 80x24, 26 at 120x40, 8 at 80x12.
  - The command palette (`:`) is the same box, so it keeps the same height; the outline, settings and the other lists keep fitting their rows.
- Tabs: every tab but the front one, most recently used first; names only (the owner dropped the place numbers on 2026-12-09 as noise; `3t` still works).
  - The first row is selected, so `O` then Enter flips between the last two tabs.
- Files: the directory of the front tab, named in the heading; folders first (with `/`), then `.md`, `.mdx`, `.markdown` by name; dot files and files already open are left out.
- A heading with no rows under it is not drawn.

### Opener, with a query

```
┌────────────────────────── Open ──────────────────────────┐
│sc                                                        │
│──────────────────────────────────────────────────────────│
│ Tabs                                                     │
│  scroll.md                                               │
│  search.md                                               │
│ Files  ~/code/mdtation/.github/specs                     │
│  search/                                                 │
└──────────────────────────────────────────────────────────┘
```

- Both groups are filtered and sorted by `score()` from `src/core/fuzzy.ts`, the matched letters bold as in the outline.
- Tabs stay on top; the selected row is the best score of both groups, a tab winning a tie.
- A query with a `/` is a path: `../no` lists the parent and matches `no`, `/abs/dir/` lists that directory.
- Enter on a file opens it as a new tab at the end of the strip and brings it to the front.
- Enter on a folder (or `../`) puts its path in the input, so the list shows that folder: this is the file browser.

### Opener, files deeper down

```
┌────────────────────────── Open ──────────────────────────┐
│spsea                                                     │
│──────────────────────────────────────────────────────────│
│ Files  ~/code/mdtation                                   │
│  .github/specs/search.md                                 │
│  .github/specs/stable/audit.md                           │
│  .github/specs/renderer-enhancements.md                  │
└──────────────────────────────────────────────────────────┘
```

- Files are every markdown file in the tree under the folder, matched on the path from it, so `spsea` finds `.github/specs/search.md` (the owner's request, 2026-12-09, as VS Code's quick open).
  - The folder part is `THEME.muted`, the name `THEME.text`; matched letters are bold in both.
  - With no query: `../`, the folder's own folders and files, then the files deeper down by path.
- In a git work tree, `git ls-files -co --exclude-standard` lists them, with git's own ignore rules; elsewhere, or when git fails, a walk that skips dot folders and `node_modules` and reads no ignore files.
  - git runs with `-c core.fsmonitor=false`, so a repo's own config starts no program; `:(icase)` pathspecs match `.MD` as the walk does; a tracked file deleted from disk is left out.
  - The folder's own rows are what is on disk, ignored or not, so browsing reaches any file; only the deeper search follows `.gitignore`.
  - A folder typed into the query is walked once the typing rests (150 ms), so `/Users/x/` does not walk `/` on the way; a walk that returns after the opener closed or moved on shows nothing.
  - Both run in the background: the folder's own entries show at once, the deeper files fill in under them when the list returns, the selected row kept.
  - Shallow files first, at most 5000; past that, a muted `first 5000 files` under the list.
  - Measured (Linux VM, median of 5): this repo 65 files in 6 ms with git, where the plain walk reaches the 5000 cap in 42 ms (mostly git-ignored `research/`); a 20,000-file git tree (15,000 markdown) 84 ms; the plain walk on it 27 ms to the cap. Ranking 5000 paths takes 2 to 3 ms a key.
- Open files stay out of the list; a query with a `/` and Enter on a folder narrow to that folder as before, deeper files included.

### Opener, one tab

```
┌────────────────────────── Open ──────────────────────────┐
│type a file name…                                         │
│──────────────────────────────────────────────────────────│
│ Files  ~/code/mdtation                                   │
│  ../                                                     │
│  site/                                                   │
│  src/                                                    │
│  CHANGELOG.md                                            │
│  README.md                                               │
└──────────────────────────────────────────────────────────┘
```

## Keys

Plain keys and shift only; no new ctrl key.
Each bullet is a decision; the sub-bullets are the reason and the conflict.

- `t`: next tab, round at the end.
  - Free today; vim's `t` (till a character) has no meaning for a line caret, `less`'s `t` (next tag) neither.
- `T`: previous tab, round at the start.
- With one tab, `t` and `T` do nothing and say `ONE TAB`.
- `3t`: tab 3; a number past the last tab does nothing and says `NO TAB 3`.
  - vim's `{count}gt` is absolute, so the count is a place, not a number of steps.
- `3T`: three tabs back, round; as vim's `{count}gT`.
- `gt`, `gT`, `3gt`: work as in vim, by taking the `g` back.
  - `g` alone is Top and stays that way (`counts.md`); it cannot wait to see whether a `t` follows without making Top slow.
  - So Top runs, and a `t` or `T` typed straight after it puts the caret back where it was, takes the count the `g` used, and switches.
  - One field replaces today's `pardon` flag: where the caret was and the count, kept for exactly one key.
- `O`: the opener.
  - Pairs with `o`: `o` goes to a section, `O` goes to a file.
  - vim's `O` (open a line above) is an edit and has no meaning here; ctrl+p is taken by the rule against new ctrl keys.
- `x`: close the front tab.
  - Free today; vim's `x` is an edit.
  - Unsaved edits: refused once with `UNSAVED  x again to close`, the same guard `q` has.
  - On the only tab it does nothing and says `LAST TAB  q to quit`.
- `q`: quits mdtation, with every tab, as today.
  - `less` quits on `q` however many files are open; closing tab after tab to leave is the worse surprise.
  - Unsaved edits in any tab: the existing guard, naming how many tabs.
- `:` palette aliases, for the `less` and vim hand; an exact alias is the first row.
  - `:n`, `:p` next and previous tab (`less`); `:bn`, `:bp` (vim).
  - `:e`, `:b`, `:ls` the opener; `:e name` and `:b name` open it with `name` typed, the same shape as `:42`.
  - `:d`, `:bd` close the tab (`less`, vim).
  - Conflict: `:n` Enter is `New comment` today, `:e` Enter `Edit comment`, `:d` Enter `Disable color`; all three have their own keys or rows (see Open questions).
- Unchanged: `/`, `n`, `N`, `:`, `o`, `?`, counts, every comment key; they act on the front tab.
- Rejected.
  - helix's `gn`, `gp`: `n` is next match, and `g` is Top.
  - lazygit's `[`, `]`: they are previous and next comment here.
  - Tab and shift+Tab: free, but kept for moving focus; `t` is on the home row.
  - A key for "the tab before this one" (vim's ctrl+^, helix's `ga`, VS Code's ctrl+tab): `O` Enter does it.

## Model

### What a tab owns

```ts
// src/ui/tab.ts
export interface Tab {
  /** Absolute path as typed (`resolve`), the key of the comment store; "" for a page without a file. */
  readonly file: string;
  doc: Document;
  store: CommentStore;
  view: Viewport;
  seg: number;
  row?: number;
  dirty: boolean;
  stale: boolean;
  /** Changed on disk while in the back; the strip's mark. Named as the web's `Doc.news`. */
  news: boolean;
  /** When it was last in front; the opener's order. */
  used: number;
  find?: { query: string; line?: number; at?: number };
  glow?: { lines: ReadonlySet<number>; ids: ReadonlySet<string>; at: number };
  unseen: Set<string>;
  stops: (() => void)[];
}
```

- These are today's fields of `TuiShell`, moved as they are; `ids`, `tap` and `plain` are caches of the drawn page and move too.
- The shell reads them as `this.tab.doc`, `this.tab.view`: a rename the compiler checks, no getters and no copying in and out.

### What the shell owns

```ts
// src/ui/tui.ts
class TuiShell {
  private tabs: Tab[];
  private tab: Tab; // the front one, always set
  private add(file: string): Promise<void>; // open, or bring to the front if open
  private show(tab: Tab): void; // bring to the front
  private shut(tab: Tab): void; // close
}
```

- Global, as today: renderer, the one overlay, toggles, picks, settings, theme, the pending count, timers, the chrome.
- Global, new: `query`, the last search.
  - vim and `less` both keep one search pattern across files, so `n` in the next tab finds the same words.
  - The highlight and the current hit (`find`) stay per tab.
- There is always a front tab.
  - Started on a directory, the one tab has no file and an empty page (`file: ""`, which the shell already supports); the first file opened takes its place.

### Background tabs stay live

- Each tab keeps its two watchers (comments json, the file's directory) from open to close.
- `reloadStore` and `reloadDoc` take the tab; only their drawing is for the front tab.
  - A back tab that changed sets `news`; it has no overlay to wait for, so only unsaved edits hold a reload back.
- `show` clears `news`, stamps `used`, refits the viewport to the window, and restarts the glow clock, so what changed while the reader was away glows on arrival.
- Toasts and the `2 NEW COMMENTS` badge are for the front tab; a back tab says it with its mark only.

### Pure parts

```ts
// src/core/tabs.ts
/** Shortest names that tell the files apart: `README.md`, or `docs/README.md` next to `site/README.md`. */
export function names(files: readonly string[]): string[];
/** First tab of the strip's window: `from` unless the front tab would be cut, then the least move. */
export function span(widths: readonly number[], front: number, from: number, room: number): number;
/** `docs/re` is directory `docs/` and query `re`. */
export function cut(query: string): { dir: string; rest: string };
/** The opener's rows, grouped (`group: "Tabs" | "Files"`), with the row to select. */
export function rows(query: string, tabs: readonly Row[], files: readonly string[]): { list: Command[]; sel: number };
```

- `Palette` learns one thing: a dim heading row where `group` changes between two rows (`Command.group` exists for the menus).
- Commands in the catalog, category File, group `Tabs`: `open` (`shift+o`), `nextTab` (`t`), `prevTab` (`shift+t`), `close` (`x`); help, menu and palette follow from the table.
- `Command` gains `alias?: readonly string[]` for the `:` names.

## Comments and agents

- Nothing changes on disk: one comment json and one events log per file, keyed by the path.
- An agent addresses a file by its path, `mdtation <file> add …`, whether or not a tab shows it; the tab's watcher picks it up.
- Copy (`C`), show all (`a`), save (`ctrl+s`), reload: the front tab; the copied report names its file as today.
- Events: `open` when a tab opens, `quit` when it closes or mdtation quits, per file.
  - So `mdtation notes.md watch --until quit` ends when that tab closes.
- Search, outline, go to line, the crumb, the status row: the front tab.

## CLI

- `mdtation a.md b.md c.md` opens three tabs in that order, the first in front.
- Grammar: `mdtation <file>... [verb [args]]`.
  - The first word is always a file (or `skill`); the first later word that is a verb name ends the files.
  - A file named like a verb is written `./list`.
- Verbs take one file: `mdtation a.md b.md list` exits 2 with `list takes one file`.
  - A shell loop covers the rest; every verb's output format stays as it is.
- `print`, and no verb with stdout not a terminal, take several: each file rendered in order, as `cat` would.
- A file that cannot be read: exit 1 naming it, before the screen is taken, as today; no half-opened set.
- The same file twice (also through a symlink): one tab.
  - Sameness is by `realpath`; the store key stays the path as typed, so no saved comment moves.
- Globs: the shell expands them; mdtation has no glob code, and an unmatched pattern is a file that cannot be read.
- A directory, `mdtation docs/`: no tab for it; the opener opens on that directory over an empty page.
  - With files too (`mdtation a.md docs/`), the files are tabs and the opener opens on the directory.
- No argument: the same as `mdtation .` (see Open questions).
- stdin is not read today and this spec does not add it.
  - When it comes it is a tab without a file, named `stdin`, with no comments and never a duplicate.

## While running

- The file of a tab is deleted: the tab stays with the last text and its comments, and says `FILE DELETED` once.
  - vim keeps the buffer; closing a page under the reader is the worse surprise.
  - Save writes it back; if the file returns (a rename save, a checkout) the watcher reloads it as today.
- Opening a file that is open: its tab comes to the front; the opener never lists an open file under Files.
- A new tab goes to the end; tabs keep the order they were opened in, as on the web.
- Switching is refused while an overlay is open: keys go to the overlay, clicks close it.
- No limit on tabs; each costs one parsed document and two watchers.

## What changed a decision

- vim: `{count}gt` is absolute, so `3t` is tab 3; one search pattern for all buffers, so `query` is global; a deleted file keeps its buffer.
- `less`: `:n`, `:p`, `:e`, `:d` are its file commands, so they are the aliases; `q` leaves all files.
- VS Code and Sublime Text: quick open lists open and recent files above the files found, the previous one first, so Enter alone goes back; a `/` in the query walks folders.
- helix: `ga` (last file) and its two pickers; here one opener holds both lists because the owner asked for two groups in one.
- Glow: with no file it opens a list of files, and it shows one document at a time; so a directory or no argument opens the opener, and there is no separate browser screen.
- lazygit: `[` and `]` for tabs, rejected for the comment keys.

## Not in this spec

- Splits, or two files side by side.
- Reopening last session's tabs.
- Recursive file search, `.gitignore` rules, non-markdown files.
- Reordering tabs, pinning, closing with the mouse.
- Following a relative link into a new tab (the web does; the TUI has no link action yet).
- One copy or one agent send across all tabs.
- Anything in `web/`.

## Decided

- 2026-12-09, owner: all 11 open questions take the recommended answer; "build it, I'll request changes after".
- 2026-12-09, owner, after the build: a `+` after the tabs opens the opener; the opener and `:` keep one height (at least 12 list rows); the opener's tab rows show names only; the opener searches subfolders (git's list in a work tree, else a walk); `O` stays the key.
- So: `t`/`T` with `gt`/`gT` by taking the `g` back; the opener on `O`; `x` closes and `q` quits all; the strip from the second tab; one `•` mark; one file per verb, `print` takes several; no argument opens the opener; exact `:` aliases win; one search query; no numbers in the strip; `C` copies the front tab.

## Open questions

Each had a recommended answer; the owner took all of them (see Decided).

- [x] 1. Next and previous tab on `t` and `T`, with `gt` and `gT` working by taking the `g` back?
   - Recommended: yes.
   - Other: only `gt` (needs `g` to wait, Top gets slow), or Tab and shift+Tab.
- [x] 2. The opener on `O`?
   - Recommended: yes, next to `o` for the outline.
   - Other: `p`, or only `:e`.
- [x] 3. `x` closes a tab and `q` always quits everything?
   - Recommended: yes; `x` on the last tab does nothing.
   - Other: `q` closes the tab and quits on the last one, as vim's `:q` does.
- [x] 4. The strip as its own row, from the second tab on?
   - Recommended: yes; one file keeps today's screen, and the row arrives only when the page is replaced.
   - Other: tabs inside the menu bar (no row lost, but 35 cells at 80 columns and gone with `m`), or a strip that is always there.
- [x] 5. The state mark: one `•` in the tab's padding, green for news, yellow for unsaved?
   - Recommended: yes; it never moves a tab, and it is a mark, not a separator.
   - Other: a count as on the web (shifts every tab to its right), or colour alone.
- [x] 6. Verbs with several files: refuse?
   - Recommended: yes, one file per verb; only `print` takes several.
   - Other: `list`, `read` and `status` over all, each under a file heading.
- [x] 7. `mdtation` with no argument opens the opener on the current directory?
   - Recommended: yes, as Glow does; a directory argument does the same.
   - Other: keep the usage error.
- [x] 8. Exact palette aliases win: `:n`, `:p`, `:e`, `:d`, `:b`, `:ls`, `:bn`, `:bp`, `:bd`?
   - Recommended: yes; `:n` Enter stops being `New comment` (`c`), `:e` Enter `Edit comment` (`e`), `:d` Enter `Disable color` (still a row, one more letter).
   - Other: no aliases, the commands are found by their titles.
- [x] 9. One search query for all tabs, the highlight per tab?
   - Recommended: yes, as vim and `less`.
- [x] 10. No numbers in the strip; the opener shows each tab's number?
    - Recommended: yes, the strip stays names only.
    - Other: ` 1 tour.md  2 README.md `, two more cells a tab.
- [x] 11. Copy all (`C`) is the front tab only?
    - Recommended: yes for now; a copy across tabs is one more command later.

### Unsure, from the build

Picked while building, for the owner to confirm or change.

- [ ] Closing the front tab brings the most recently used tab forward.
  - Other: the tab to its right, as browsers do.
  - Why: vim's `:bd` and VS Code both go back to the last one used, and `O` Enter already means "the last tab".
- [ ] A tab in the back whose file is deleted, or changes while it has unsaved edits, gets the `•`; it says `FILE DELETED` or `FILE CHANGED ON DISK` on each arrival while that holds.
  - Other: say it only once, at the first arrival.
- [ ] With no query and no other tab, the opener selects the first file, not `../` or a folder.
  - Other: the first row.
  - Why: `O` Enter on a fresh start opens something; walking up is one arrow away.
- [ ] A query with a folder in it (`sub/`, `../no`) lists that folder only, no Tabs group.
  - Other: tabs filtered by the part after the last `/`.
- [ ] A word after the files that is no verb is a file: `mdtation a.md lsit` says `cannot read …/lsit` (exit 1) where it said `unknown verb lsit` (exit 2).
  - Why: the grammar in CLI; a typo still names the word.
  - Changed after review (2026-12-09): a later word with no `.` or `/` that names nothing on disk is `unknown verb lsit; try …` (exit 2) again; files are read in order, so the first unreadable one is named.
- [ ] The opener knows a file is open by its path; the command line also by `realpath`.
  - Other: `realpath` in the opener too, one more read per row.
  - Changed after review (2026-12-09): opening a file compares real paths too, so a link and its file are one tab; the rows still compare paths.
- [ ] `~/` in the opener's query is the home folder, and the Files heading shows the home as `~`.
- [ ] With a menu open, `t`, `T` and `x` act as other plain keys do there (the menu stays open).
- [ ] A click on a count at an end of the strip opens the opener.
- [ ] `test/screen.ts` now skips intermediate bytes in a CSI (the cursor style `ESC [ 1 SP q`); before, it left `1 q` beside every popup with an input.
- [ ] `:e name` and `:b name` open the opener with `name` typed, not the file straight away.
  - Other: open the best match at once, as vim's `:b`.
  - Why: one more Enter, and the list shows what the name matched.
- [ ] `:b` with no name is the opener, not "the buffer by number".
  - Why: `3t` already goes by number.
- [ ] `3gt` takes the `g`'s count as the tab's place; `g` then `3t` is plain `3t` after a `g`, so the caret stays at the top.
- [ ] Inside a git work tree, a folder git ignores (as `research/` here) lists only its own entries, no deeper files: git says none, and there is no fall back to the walk.
  - Other: walk when git lists nothing; costs a walk in every git folder without markdown.
- [ ] Git lists files in dot folders (`.github/specs/…`), the walk skips them, and the folder rows skip dot folders in both.
  - Why: the owner's own example is `.github/specs/search.md`; git already drops what is ignored.
- [ ] With a query, deeper files rank by score together with the folder's own files; when the walk returns late, rows may move around the selected row, which stays selected.
  - Other: deeper files always under the folder's own (nothing moves, but a deep exact match ranks under a weak near one).
- [ ] Past the cap, the first 5000 are the shallowest, then by path; git's full list is read and cut, the walk stops at the cap.
