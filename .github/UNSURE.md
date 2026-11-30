# UNSURE.md

Decisions made while unsure. Humans: write a `verdict:` sub-bullet and check the box.
Unchecked entries are swept on occasional cleanup passes.

## 2026-08-19 — mdtation phase seams + subagent run + 429 hardening

- [ ] Runtime target for the fullscreen TUI.
    - choice: keep Node 22 as the install/runtime target; the OpenTUI native FFI only
      loads under Bun, so ship `mdtation --no-tui` to stdout on Node and document that
      the fullscreen TUI runs via `bun src/bin.ts <file>`.
    - alternative: go full-Bun (bin shebang `#!/usr/bin/env bun`) and drop Node.
    - why: respects the "Node 22" stack constraint while still shipping a working TUI.
    - verdict: ?

- [ ] Subagent model policy for the seams.
    - choice: free-tier subagents on `cohere/north-mini` (fast); fall back to
      `poolside/laguna` for any seam that 429s/times out; keep
      `nemotron-550B:free` for read-only review only.
    - alternative: run every seam on `laguna` (reliable, no 429) and skip free models.
    - why: the user wants to "try" both free models, but shipping must beat experiment.
    - verdict: ?

- [ ] `pi` 429 retry patch is a `node_modules` edit (non-durable; `npm ci` reverts).
    - choice: local dev hardening for this session; upstream the slower backoff
      (`provider-retry.js` `getRetryDelayMs`: `8·2ⁿ` capped 60s; `retry.js`: base ≥ 8000ms)
      to `@earendil-works/pi-ai`.
    - alternative: configure via settings `retry.baseDelayMs` + `maxRetries` instead of
      patching dist.
    - why: settings knob is cleaner but needs a `settings.json` write + pi restart;
      the dist patch is instant for the running session.
    - verdict: ?

- [ ] `mdtation config` CLI command placement.
    - choice: put it in the citty CLI (`src/bin.ts`) as a subcommand, NOT in the TUI
      `COMMANDS`/`HANDLERS` table (which is viewport-effects only — a config printer
      breaks the `HANDLERS` parity + `menuBar()` test).
    - alternative: add a degenerate `config` no-op to COMMANDS (breaks menuBar parity test).
    - why: keeps the typed HANDLERS parity intact; matches spec Phase 6.
    - verdict: ?

- [ ] Comment persistence wiring.
    - choice: defer `bin.ts`/`ui` wiring that calls `CommentStore.load` on startup and
      `save` on add, until the comment modal (OpenTUI) exists — otherwise `save` is
      never called (no writer) and the seam is only unit-tested.
    - alternative: wire load-on-startup now (harmless no-op until modal lands).
    - why: avoid wiring integration against a deferred UI; the load/save seam is tested.
    - verdict: ?

## 2026-08-19 — mdtation overnight polish

- [ ] Tables: narrow-collapse vs overflow on panes narrower than the table.
    - choice: let the row overflow as a single unwrapped frame line (current
      behavior) rather than truncate or drop columns.
    - alternative: collapse by abbreviating the widest columns on narrow panes (true
      "narrow-collapse" from the spec).
    - why: overflow is lossless and trivial; collapsing discards data and needs a
      column-priority policy (which columns matter?) — defer until a real need.
    - verdict: ?

- [ ] Mouse handler unit test coverage.
    - choice: no pure seam — `onMouseScroll`/`onMouseDown` live in `src/ui/tui.ts` and
      translate `MouseEvent` -> `Viewport.moveCursor` inline, bound to the OpenTUI
      `TextBufferRenderable`.
    - alternative: extract `scrollLines(delta): number` (sign x 3) + `rowFromClick(y)`
      into `src/core/nav.ts` and unit-test the math.
    - why: the extract is ~3 lines; the wiring costs more than the logic is worth
      (P02/P03). Mouse is tsc-verified + validated live in `w2:pC`.
    - verdict: ?

- [ ] Renderer `tableLayout` export.
    - choice: `tableLayout` is `export`ed so `renderer-tables.test.ts` can unit-test column
      packing without a `Document`/`Viewport` fixture.
    - alternative: keep it module-private and only test through `render`.
    - why: table packing is the interesting pure logic; testing it directly keeps the
      render-golden assertions focused on guttering/gutter color.
    - verdict: ?

## 2026-08-20 — Phase 8c comments

- [ ] Anchor kind for a commented line.
    - choice: `anchorFor` yields a heading anchor only when the cursor line IS a
      heading row; every other line anchors by line number.
    - alternative: anchor body lines to their enclosing heading (path + offset).
    - why: the spec names heading-path as primary and line as fallback; "under a
      heading" needs an offset scheme `resolveAnchor` does not model yet. Line anchors
      are exact today; revisit when edits start drifting them.
    - verdict: ?

- [ ] Comment store location.
    - choice: `<dir>/.mdtation/<basename>.comments.json` — one sidecar per markdown file.
    - alternative: one `.mdtation/comments.json` per directory keyed by file name.
    - why: per-file sidecars need no keying or merge logic and delete cleanly with the
      file. The spec's `comments.json` name is kept as a suffix.
    - verdict: ?

- [ ] Modal key routing.
    - choice: `Modal.key` consumes esc/enter itself and returns `true` for every key
      (shell skips its own dispatch) while the focused `InputRenderable` receives typing
      through OpenTUI's focus path. The shell must `e.preventDefault()` only on the key
      that opens the modal, else the `c` lands in the input.
    - alternative: the modal re-implements editing from raw keys and never uses focus.
    - why: reuses OpenTUI's editing (cursor, backspace, paste) for free.
    - verdict: ?

## 2026-08-20 — Phase 8d checkboxes

- [ ] Checkbox toggling writes the document directly.
    - choice: `x`/space/click flips `- [ ]` in the text, marks the file dirty (`●` + `UNSAVED`), `ctrl+s` writes it, `q` guards once.
    - alternative: a preview/edit mode toggle, or an "edit recommendation" comment instead of touching the file.
    - why: simplest UX, and the same dirty/save path serves future structured edits.
    - verdict: ?

## 2026-08-20 — Phase 8f store

- [ ] Comments live in one `comments.json` keyed by absolute path in the XDG data dir.
    - choice: `$MDTATION_HOME` / `$XDG_DATA_HOME/mdtation` / `~/.local/share/mdtation`, `{ [file]: Comment[] }`, read-modify-write on save.
    - alternative: sqlite (`bun:sqlite` is Bun-only, Node 22 has none without a native dep) or per-session files like hunk.
    - why: zero deps, one file to inspect or `--clear`, cwd-independent, no `.mdtation/` folder next to every markdown file.
    - verdict: ?

## 2026-08-20 — Phase 8g archive

- [ ] Archiving is a JSON `archived` flag on the comment record.
    - choice: `Comment.archived?: boolean` in the same `comments.json`; `live()` filters it out of markers, nav, copy and the default report; `--archived` / `--restore <id,id>` reach the rest.
    - alternative: sqlite, but `bun:sqlite` vs `node:sqlite` need two adapters and Node 22 lacks a stable one.
    - why: one file, zero deps, and the `CommentStore` API stays the same if the backend is swapped later.
    - verdict: ?

## 2026-08-20 — Phase 8e view menu

- [ ] View toggles are session-only; `mdtation.json` `view: { color, emphasis, syntax }` seeds them but is never written.
    - choice: `loadConfig` gains `view` (lenient, each flag defaults true); flipping a View entry only changes shell state.
    - alternative: `saveConfig(cwd, cfg)` writing the toggles back on every flip.
    - why: read-only config stays one function; persisting per-cwd UI state is a decision for later.
    - verdict: ?
- [ ] View toggles have no key chords (menu bar, palette, help only).
    - choice: `keys: []` is legal everywhere; hint renders `""`.
    - alternative: bind e.g. `alt+c` / `alt+e` / `alt+s`.
    - why: keeps the key surface small; toggles are rare.
    - verdict: ?

## 2026-08-20 — Phase 8h–8l gutter/settings/frontmatter

- [ ] Settings palette vs View menu split.
    - choice: booleans that change rendering live in `View` (checkable, sectioned); value-cycling prefs (`margin`, `crumb depth`, beta flags) live in `Tools › Settings` (palette in `stay` mode).
    - alternative: one settings palette for everything.
    - why: View stays one click away; the palette holds the rare knobs. Both are session-only, nothing is written to `mdtation.json`.
    - verdict: ?
- [ ] Hidden frontmatter is implemented as `Viewport.first` (lines before it are unreachable), not by removing lines.
    - choice: keeps frame rows 1:1 with doc lines (click mapping, comments, edits untouched).
    - alternative: render a trimmed document and remap line numbers.
    - why: smallest change; the cost is a blank first row when the line after the fence is empty.
    - verdict: ?
- [ ] Table alignment cycles only from the header or separator row click.
    - choice: body-cell clicks just move the cursor.
    - alternative: any cell click cycles its column.
    - why: clicking a body cell to focus a row must not edit the file.
    - verdict: ?
- [ ] `shift+enter` newline in the comment modal needs a terminal that reports shift on enter (kitty protocol); legacy terminals save instead.
    - verdict: ?
- [ ] Default comment glyph `✦`, default caret `>`, default checkbox `[x]`; all cycle from the View menu until the user picks.
    - verdict: ?

## 2026-08-21 — plans/mdtation-RUNNING.md (8q/8r)

- [ ] Flow paragraphs hide continuation lines, so a comment anchored on one of them loses its gutter marker while flow is on.
  - alternative: show a combined count on the paragraph's first row
  - why: keeps `hidden()` the single mechanism; flow is off by default
- [ ] Drag-select maps the selection's first screen row to a document line like click does (`offset + row`), ignoring wrapped/hidden rows above it.
  - alternative: a row→line table built during render
  - why: same approximation the click handler already makes; fix both together later
- [x] Blockquote text is painted gray as "less contrast"; inline bold/italic resets inside it fall back to the normal color.
  - alternative: re-apply gray after every reset
  - why: simple; rarely visible
  - verdict: it was visible; gray is re-armed after each reset now (2026-08-22)

## 2026-08-22 — archive retention
- [ ] Default `Archive > Remove after` is `30d`.
  - alternative: `never` (safest) or `7d`.
  - why: user wants archive as an undo buffer, not a graveyard; 30d feels like the usual "trash" window.
- [ ] Sweep runs only on TUI start, not on `--list`/`--archived`.
  - alternative: sweep in `store.load` for every path.
  - why: the setting lives in prefs, which the store module does not read; keeps `store.ts` dumb.
- [ ] Comments archived before this change carry no `archivedAt`; their `createdAt` counts instead.
  - alternative: treat them as archived now.
  - why: no migration code while users are few (P02b).

## 2026-08-22 — specs/dialogue-DRAFT.md
- [ ] `marks[]` (manual checkpoints) live in the same json as the comments.
  - alternative: a separate `marks.json`, or a mark per author file.
  - why: one file per document keeps `watch` to one `fs.watch` and `status` to one read.
- [ ] Archive stays per comment (`archivedAt`) next to marks instead of being derived from the human's latest mark.
  - alternative: archived ⇔ created before the last human mark.
  - why: `archive <id>` from the CLI and retention sweeps need a per-comment fact; deriving it would make single-comment archive impossible.
- [ ] `agent: true` flag, no `source: cli|tui`.
  - alternative: store both.
  - why: the TUI only needs "is this an agent"; a source field is free but unused.
- [ ] No `Identity > Name` setting; the human label is `$USER` (CLI `read`/`json`), comments by the TUI carry no author.
  - alternative: a free-text setting in `settings.json`.
  - why: settings rows are enums; a text field needs its own editor. Add when someone needs a different name.

## 2026-08-20 — terminal palette
- [ ] Replaced the VS Code-like SGR palette in `src/core/ansi.ts` and the chrome THEME with a pastel set (openindex-style) as the one and only TUI palette.
  - alternative: keep the old palette default and gate pastel behind an env flag for recordings only.
  - why: user asked for pastel terminals on the site; a second palette just for videos would misrepresent the product.
- [ ] Inline agent/own toggles live in the Comments menu (Options) and align/time only in the settings popup; the spec said all four in both.
  - alternative: four cyclers in the View menu.
  - why: menu toggles and settings rows are different mechanisms; two toggles plus two settings is the least new surface.

## 2026-08-23 — site header prompt
- [ ] The header's "Copy prompt" tells the agent to run `mdtation skill`, which only exists in `specs/cli-DRAFT.md` so far.
  - alternative: point at `--list` and the README until the verb ships.
  - why: the user asked for "which command to use to discover skill"; shipping the verb is the planned next step and the copy should not be rewritten twice.

## 2026-08-23 — site OG image
- [ ] `metadataBase` set to `https://mdtation.dev` so the OG image URL is absolute.
  - alternative: leave `metadataBase` unset and accept a relative `og:image`, which most crawlers reject.
  - why: the domain is not decided anywhere in the repo; change the one line in `site/app/layout.tsx` once it is.

## 2026-09-01 — cursor line highlight
- [ ] `Cursor > Highlight line` slabs every row of the cursor line's block (wrap rows included), not just the caret's row.
  - alternative: highlight the one row the caret sits on, which pinpoints it inside a long wrapped paragraph.
  - why: "current line" reads as the whole line, and the caret glyph already marks the exact row; a long paragraph does turn into a large block though.
- [ ] Its slab is `#2b2d2b`, a new background-only entry in the `ansi.ts` palette rather than one of the 16 SGR colors reused.
  - alternative: reuse `bgGray` (`#3a3d3a`), the comment slab's tone.
  - why: the user asked for the comment slabs to stay the more visible of the two, so the line highlight has to sit under them.

## 2026-09-02 — comment slab tone

- [ ] The comment slab is now `#303330` and the cursor-line slab `#252725`, both as background-only palette entries in `ansi.ts`.
  - alternative: only darken the comment slab and leave the cursor line at `#2b2d2b`.
  - why: the ask was less contrast against the page; the cursor line had to stay a step darker than the notes on it, so both moved.

## 2026-09-02 — golden-path.md (reload hardening)

- [ ] A line comment whose text is gone stays on its old number with no visual hint; a relocated one is not written back to the json.
  - alternative: a `drift` flag on `Location` and a dimmer gutter glyph; or persist the new `n` on relocation.
  - why: no user has hit it yet, and the store stays untouched by reloads (P02b, spec's "never dropped from the store").
- [ ] `File > Reload` discards unsaved edits without asking, the badge `FILE CHANGED ON DISK` is the only warning.
  - alternative: a confirm modal, or a diff view.
  - why: the menu entry is the explicit "take the disk" path; a second prompt on top of an explicit choice felt like noise.

## 2026-11-12 — stable.md

- [ ] An empty read of the file is ignored on reload; the page keeps the old text.
  - alternative: wait longer than 150 ms and read again; or show the empty page.
  - why: a writer that truncates then writes sends a second event with the text; a file emptied on purpose is rare, and `File > Reload` runs the same check, so it stays stale until text comes back.
- [ ] Empty rows above line 1, and at the end of a taller window, stay until the reader scrolls out of them or jumps.
  - alternative: let the cursor rise in the top case; refill on resize; collapse on the first cursor move.
  - why: one rule (the cursor line keeps its row) with no exceptions; the user asked for one-way empty space.
- [ ] After a passive change, a cursor on a line with no rows moves up to the text above, not down.
  - alternative: keep `pin`'s down-first rule everywhere.
  - why: with flow on, down is the next paragraph; up is the paragraph the reader was in.
- [ ] `track`'s 0.6 likeness threshold was tuned on the same 56 pairs it is scored on.
  - alternative: a held-out corpus before landing.
  - why: the failure is soft (a `sure` below 1 on a nearby line), and the cursor path shows no mark yet.
- [ ] The comment store keeps a full copy of the document text (`base`) next to the comments.
  - alternative: per-comment fingerprints (no copy, 41% on deleted lines against 97%); or a history of versions.
  - why: one copy is the least state that lets `track` run between sessions; each rebase replaces it, so no history is needed.
- [ ] A `lost` comment stays marked for good; only `Line N?` in list, copy and report shows it.
  - alternative: a gutter mark in the TUI, a verb to re-anchor on the cursor line, clearing the mark on edit.
  - why: the comment is still shown on a real line near its old place; marks can follow once the mapping proves out in use.

## 2026-11-12 — .github/specs/outline.md

- [ ] Outline key is `o`
  - alternative: `s`, `t`, `tab`
  - why: same letter as vim `gO` and VS Code `Cmd+Shift+O`; the user did not pick.
- [ ] Outline previews the section while the selection moves
  - alternative: jump only on enter
  - why: Sublime and Helix do it; escape restores the place.
- [ ] `cursor` landing falls back to the margin row when the cursor row is inside the scroll margin
  - alternative: hold the exact row, with empty rows at the file ends
  - why: a jump never leaves empty rows; one rule for both landings.
- [ ] `Highlight line` default is now `row`; a stored `on` reads as `row`
  - alternative: map the old `on` to `line`
  - why: the user asked for `row` as the default; no migration code while users are few.
- [ ] A section jump near the start of the file shows empty rows above the first line (`cursor` landing)
  - alternative: clamp at the top, so the heading sits higher than the cursor row
  - why: the user asked to keep the cursor row and named empty rows at the bottom only; the same hold rule serves both ends.
- [ ] `ctrl+e` and `ctrl+y` keep the screen row (the cursor takes the arriving line)
  - alternative: keep the cursor on its text line, as vim does
  - why: the user said "keep cursor on the line it was" in the same breath as the outline row hold; read as the screen row.
- [ ] Scroll keys take no count
  - alternative: `5 ctrl+e`
  - why: first cut, not asked.
- [ ] `Scroll behavior` covers `j`, `k`, arrows and the wheel; `ctrl+e`, `ctrl+y` always do the other step
  - alternative: the setting covers the wheel only; or separate settings for keys and wheel
  - why: one setting, and both steps stay reachable in either mode.

## 2026-11-16 — .github/specs/web-DRAFT.md (relay, files and tabs)

- [ ] "Multiple files with tabs" is read as the web app only
  - alternative: the terminal tool as well
  - why: the request came in the middle of the web work.
- [ ] Files and tabs sit in v1 as phase 3c; the multi-file model lands in phase 2
  - alternative: after v1
  - why: `apply` and the event shape run through four phases, so changing them later touches every call site.
- [ ] The other forks of the files design are listed in the spec under "Forks, decided here while unsure"
  - alternative: each has one there
  - why: fourteen forks, kept in one place.
- [ ] The relay keeps its three known limits (rate count resets on idle, unproven sockets stay open, chunked bodies read whole)
  - alternative: stored counters, a proof timeout, a capped stream read
  - why: each fix costs state or keeps the room awake; decide on a deployed Worker.
- [ ] The relay is 260 source lines against a 200 target
  - alternative: drop answer-frame validation
  - why: validation stops header injection through the tab's answers.
- [ ] Raster `data:` images load without consent, and a link to one is allowed
  - alternative: chips for all images until allowed
  - why: they contact nobody; svg stays blocked.

## 2026-11-16 — .github/plans/web-DRAFT.md (phase 2)

- [ ] The editor is CodeMirror 6 live preview, picked without the owner's answer
  - alternative: Milkdown (block feel, rewrites 5 of 52 lines on round trip, 1.5 s at 200 kB)
  - why: measured; only `web/src/editor.ts` imports it, so a swap touches one file.
- [ ] CRLF and lone CR become LF when a document is opened or put
  - alternative: keep the bytes and teach the editor CRLF
  - why: editing a CRLF line left a stray CR; this gives up "stored as pasted" for such files.
- [ ] A second tab is read-only ("Already open in another tab.")
  - alternative: sync tabs through a broadcast channel
  - why: delta saves from two tabs destroyed the document.
- [ ] A leave-page prompt shows while text is unsaved (at most 400 ms after a key)
  - alternative: no prompt, accept the loss window
  - why: a save started during unload did not survive in Chromium.
- [ ] Retention pins both sides of every change of author, so unnamed versions can exceed 50
  - alternative: pin only the version before an agent version
  - why: the narrower rule let a pinned version lose its pin when its neighbour was dropped.
- [ ] A write event announces a whole burst when the next version closes it
  - alternative: an event per new version
  - why: the plan says "an edit that closes a burst"; an open burst stays unannounced until then.
- [ ] Restore and download live in the peek view, not on each picker row
  - alternative: per-row actions as the brief says
  - why: fewer things per row.
- [ ] First load stays at 56.9 kB with the renderer in it; the 40 kB box is not met
  - alternative: lazy-load markdown-it (entry near 15 kB, same total for a returning visitor)
  - why: the read view is the first paint.
- [ ] The style nonce in the page policy is static
  - alternative: mount the editor in a shadow root
  - why: no server to mint one; a shadow root breaks key handling.

## 2026-11-16 — .github/plans/web-DRAFT.md (phase 3)

- [ ] A repeated line (fence, table header, rule) keeps its thread only when a neighbouring line moved with it; otherwise "line changed"
  - alternative: change `track` in `src/core`, which also serves the terminal tool
  - why: a thread landed on a new code block with full confidence.
- [ ] A small rewrite still counts as the same line ("Budget: 10k" to "Budget: 90k" scores 0.80, no label)
  - alternative: raise the 0.6 likeness in `track`
  - why: shared with the terminal tool; left alone.
- [ ] A busy comment draft blocks edit, peek, open and paste with "Send or drop the comment first."
  - alternative: keep drafts per thread and let the person move freely
  - why: six routes dropped typed text silently; one guard is the smallest fix.
- [ ] A selection is never a click; `c` comments on it
  - alternative: a small "Comment" chip beside the selection
  - why: copying text was impossible.
- [ ] An unsent edit event folds into the earlier unsent event for that comment, at the same seq
  - alternative: every edit is its own event
  - why: 200 edits of one long comment made a 4 MB session record.
- [ ] Archive shows "Thread archived." with Undo for 6 s; there is no list of archived threads
  - alternative: an archive view
  - why: smallest way back.
- [ ] Clicks comment per block, threads show in the read view only, the card overlays the lines below it
  - alternative: per source line, threads in the editor, a card that pushes content
  - why: first cut as the plan asks; no layout shift.
- [ ] The card header holds label, status and Archive
  - alternative: Archive in a menu
  - why: it left the footer at two things; the header now has three.

## 2026-11-18 — web-DRAFT.md (phase 3c)

- [ ] `h` and `l` switch to the previous and next file, `1` to `9` jump to one
  - alternative: `[` and `]` as the plan says, or `{` and `}`
  - why: `[` and `]` belong to threads, and `{` needs Alt on German and French layouts.
- [ ] The last closed file is a `spare` inside the session, brought back by a `back` op through `apply`
  - alternative: `spare()` and `swap()` storage calls as planned
  - why: one path for every change, and no database upgrade.
- [ ] Closing a second file discards the first closed one for good, and the note names it
  - alternative: keep every closed file, or ask before closing
  - why: the spec allows one spare; Close asks no confirm because Undo brings the file back.
- [ ] Events of a closed file carry `gone: <name>`, cleared when the file comes back
  - alternative: reuse `name` on the event
  - why: `name` was taken by checkpoint events; phase 5 should use the live name and fall back to `gone`.
- [ ] The `link` option of `render` returns `{ path, hash }`
  - alternative: a string, as the plan says
  - why: the click needs the file and the heading apart.
- [ ] Incoming names are cleaned: hidden and bidi characters removed, NFC, empty, `.` and `..` parts dropped, `\` read as `/`, at most 200 characters
  - alternative: refuse an odd name
  - why: a drop or a paste should open; a typed rename is still refused instead of cleaned.
- [ ] A stored name that fails the rules is repaired on load with `tidy` then `unique`
  - alternative: fault and refuse the session, or migration code
  - why: sessions saved by the phase 3 build were erased on upgrade; old sessions can now show a different name than was stored.
- [ ] A bad file or a bad spare is left out on load with a note, and the session is then saved without it
  - alternative: refuse the whole session
  - why: one bad record took up to 20 files with it; orphan version rows of the lost file stay in IndexedDB.
- [ ] After a failed load nothing is written until a reload
  - alternative: save over the store as before
  - why: the old path erased the stored session; the note can be replaced by a later note.
- [ ] Inside a dropped folder only text extensions are taken; hidden entries and `node_modules` are skipped without a note; a loose file is kept whatever its name
  - alternative: any `text/*` type, or a note per skipped entry
  - why: `.js` and `.css` filled the 20 slots before the markdown.
- [ ] Names in a dropped folder are paths inside it, without the folder's own name unless other items came with it
  - alternative: always keep the folder name
  - why: links inside the folder resolve as written.
- [ ] `news` also counts new agent threads, not only replies and text changes
  - alternative: text changes only
  - why: a new comment from the agent is news too.
- [ ] A file the agent opens lands behind the front file with news 1
  - alternative: bring it to the front
  - why: the agent should not move what the person is reading.
- [ ] A read-only second tab may switch the front locally; the change is never stored
  - alternative: lock the front to the writing tab's
  - why: reading other files harms nothing.
- [ ] Edit mode carries over to the file switched to; a version view goes back to reading; scroll positions are kept in memory only
  - alternative: always land in the read view, store scroll positions
  - why: smallest behaviour; the owner should say if edit mode carrying over is wanted.
- [ ] `meta` is cached per text and rendered html per file, each capped at 20
  - alternative: no cache, or `content-visibility`
  - why: a switch dropped by about a third; `content-visibility` makes block heights estimates that pin placement depends on.
- [ ] A `\` or `/` in a paste heading becomes `-` in the file name
  - alternative: read it as a folder path
  - why: `# C:\temp` should not open inside a folder.
- [ ] After a drop or paste the first new file comes to the front
  - alternative: the last one, or stay on the current file
  - why: the alphabetically last file in front read as random.
- [ ] The menu hides "Open file" while the strip shows its Add chip
  - alternative: keep both
  - why: the menu had grown to eight items.
- [ ] Two files beyond the plan, `drop.ts` and `tabs.ts`, and `App.tsx` split into `route.ts`, `session.ts`, `files.ts`, `listen.ts`, `Help.tsx`, `Note.tsx`
  - alternative: keep it in `App.tsx`
  - why: 642 lines was past what one can hold; the note component is named `Bar` to keep clear of the `Note` type.
- [ ] First load grew by 3.75 kB gzip against the 2 kB box, and the box stays open
  - alternative: cut a feature or move the strip to a lazy chunk
  - why: honest trims are about 0.3 kB, and a lazy chunk only moves the bytes.

## 2026-11-18 — web-DRAFT.md (design pass, new document)

- [ ] The system font stays, Inter is not bundled
  - alternative: bundle one variable Inter file, about 48 kB unverified
  - why: the owner has not ruled, and the fallback is SF Pro on a Mac.
- [ ] The focus ring stays at full strength, removed only from the comment card, its textarea and the help dialog
  - alternative: the site's 50% ring everywhere
  - why: 50% is about 2 to 1 in light, under the 3 to 1 guideline.
- [ ] Undo and Redo moved from the Versions popover to the More menu
  - alternative: keys only
  - why: the popover held three blocks, and a visible path should remain.
- [ ] Undo and Redo are hidden in the menu when unavailable
  - alternative: show them disabled
  - why: a shorter menu; the owner may prefer a stable one.
- [ ] Tables have no cell borders and a filled header row, header cells left-aligned
  - alternative: keep the grid, keep centred headers
  - why: the brief asks for fewer borders, and horizontal-only lines would be one-sided.
- [ ] The column is 760 px
  - alternative: stay at 820 px
  - why: the brief says 760 to 880, and 820 gave 85 to 90 characters a line.
- [ ] Deleted text in a diff uses the terminal's red, `light-dark(#a13c3c, #e8a3a3)`
  - alternative: the site's brighter destructive red
  - why: the brighter red was 3.53 to 1 in light.
- [ ] The Add chip on the strip is "New" on click, and "Open a file" always shows in the More menu
  - alternative: a two-item popover on the chip
  - why: simpler and calmer; it reverses the phase 3c choice to hide "Open file" while the strip shows.
- [ ] Any file opened as `untitled.md` gets an `auto` flag and follows its first heading until renamed by hand
  - alternative: only files made with New, or never rename
  - why: a few lines; it also covers a paste with no heading, a dropped file of that name, and agent puts.
- [ ] The name follows each keystroke, so the tab label changes while a heading is typed
  - alternative: rename when the burst closes or on leaving edit
  - why: smallest code; it may read as restless.
- [ ] An empty untouched untitled file is replaced when another opens over it, and closing it shows no note and keeps the old spare
  - alternative: keep every file made
  - why: empty files should not litter the strip.
- [ ] Popover fades use the existing `mt-show` keyframe animation
  - alternative: `@starting-style`, as the audit named
  - why: the same 200 ms fade with less code.
- [ ] Card header contrast was fixed by using the hint colour inside the card
  - alternative: change the card fill
  - why: the fill is shared with the highlighted paragraph; the two still merge.
- [ ] The comment pin fill is 8%, 11% on hover
  - alternative: the old 16% and 28% mix
  - why: the mark passes 4.5 to 1 in light; the hover figure is from the script, not a browser run.
- [ ] Archive sits in the card footer beside the hint and the send chip
  - alternative: keep it in the head
  - why: the audit asked for it; the footer now holds three things, which may break the never-three rule.
- [ ] The editor looks for front matter only in the first 100 lines
  - alternative: scan the whole text
  - why: front matter is at the top, and paint runs often.
- [ ] Documents stay in this browser until closed, with New to start one
  - alternative: one session that ends with the tab, as the spec principle says
  - why: the build already keeps them, and the owner asked for a new empty document; the spec text is not reworded yet.
- [ ] The chat-app user comes first, so rich paste and the copy-out loop go before the agent connection
  - alternative: the plan's order, agent connection first among the two
  - why: the stated user downloads a PDF of a chat answer and has no shell; taken from the requirements trace, not from the owner.
- [ ] "Download PDF" is the browser's print dialog for v1
  - alternative: a PDF library that writes the file
  - why: no bytes and no dependency; the owner said "download" and has not ruled.

## 2026-11-30 — empty screen

- [x] Passive events refill the window: resize, file reload and view toggles leave no blank rows while text is off screen, and the cursor line moves only as far as filling needs.
  - alternative: keep the 2026-11-12 (stable.md) rule, empty rows stay until the reader scrolls or jumps.
  - why: reversal of 2026-11-12 for passive events only; the kept rows read as a broken, empty screen.
  - verdict: owner asked an advisory panel (Fable, Codex), both picked B.
- [ ] Section jumps keep their landing: the heading holds its row, blank rows may stay under the end of the file, never above line 1.
  - alternative: refill there too, so a heading near the end lands lower.
  - why: panel option B; the reader asked for that row.
- [ ] The first move after a section jump refills the blank rows under the end, so the page shifts once.
  - alternative: keep them until the top steps up past them, as before.
  - why: one rule in `fit`; the panel said scrolling drops them.
- [ ] A section jump near the start now clamps at line 1, so the heading sits higher than the cursor row.
  - alternative: the empty rows above line 1 from 2026-11-12 (outline.md).
  - why: never blank rows above line 1, in any case.
- [ ] Page keys keep the caret's screen row and move the window `height - 1` rows; at an end the caret goes on to the last or first row.
  - alternative: move the caret to the window edge, as vim's `ctrl+f` does.
  - why: the old line step kept the caret row too; only its unit changed.
- [ ] Picking a cycler value in the palette (`Hide code fences`) still redraws without the row hold.
  - alternative: route it through the same hold as the menu and settings.
  - why: out of scope here; it refills either way now.
- [ ] The two list fixtures from the audit are reworded (names, links) to keep the shape without real project names.
  - alternative: commit them as captured.
  - why: the repo is public.

## 2026-11-30 — counts

- [ ] `42G` and `42g` land like `:42`: the line sits under the margin and the window is refilled.
  - alternative: vim's landing, stay if on screen, else centre.
  - why: one rule for both ways to name a line; spec's recommended answer.
- [ ] `5 ctrl+d` moves five rows this once; the next `ctrl+d` is a full page again.
  - alternative: remember N as the new step, as vim and `less` do.
  - why: a hidden setting with no place on screen.
- [ ] `d`, `q` and `ctrl+c` after a count only drop the count.
  - alternative: ignore the count and run the key once.
  - why: archiving or quitting on a mistyped count is a guess that changes the store or leaves the file.
- [ ] `0G` and `0g` do nothing, though `:0` goes to line 1.
  - alternative: `0G` as line 1, like the prompt.
  - why: one rule, a zero count is a no-op for every key that takes one.
- [ ] The largest count is 999999; more digits stay there.
  - alternative: no cap, or the old 9999.
  - why: `12345G` must reach line 12345; six digits cover any file a reader opens.
- [ ] The second `g` of `42gg` is swallowed; any other key ends that pardon.
  - alternative: let it run, so `42gg` goes to the top.
  - why: vim readers type `42gg`; `less` readers type `42g`; both must reach line 42.

## 2026-11-30 — specs/search.md

- [ ] `Go to line` from the palette by name opens the palette again, empty, with the hint `type a line number…`
  - alternative: a separate one-field prompt, as before
  - why: the owner said the standalone prompt goes; the palette already turns digits into the one `Go to line N` row.
- [ ] The palette input takes focus at once, not after the opening key
  - alternative: keep the microtask focus and send `:42` in two bursts
  - why: with the microtask, `:42` Enter typed in one burst lost the digits and ran Save; the shell's `preventDefault` already keeps `:` out of the input.
- [ ] The recording tapes under `site/rec/tapes/` open the palette with `:` now
  - alternative: leave them until the gifs are re-recorded
  - why: a tape that sends `/` would open Find and type into it on the next recording.
- [ ] `flow()` returns the laid-out table row for a table line (the `body` that `render` draws)
  - alternative: keep `flow` on the raw source for tables, as before
  - why: one path for the screen and the search; a comment quote on a table row is the cut row now.
- [ ] The plain rendered text for search is cached per document, options, width and first line
  - alternative: no cache
  - why: the plan's rule; a scan of 5,000 lines took 21 to 24 ms uncached under bun, 0.6 to 0.9 ms cached.
- [ ] After the rebase on `fix/void`, a search hit off screen uses `go(..., "land")`, not `"hold"`
  - alternative: `"hold"`, which now refills the window and can move the hit off the caret's row near the end
  - why: the spec asks for no refill, "as after a section jump", and `land` is that rule now; repaints after a jump, Escape and prompt restore use `draw(_, true, true)` so they never move the page.
