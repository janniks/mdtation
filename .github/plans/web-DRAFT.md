# Web

Spec: `.github/specs/web-DRAFT.md`.
Status: draft, waits on the spec's open questions.
Read the spec's Principle, Agent interface, Versions, State machines, Relay and Security before any phase.

## How this is built

- One phase or spike, one Opus build agent, started cold with this file, the spec, and the phase's section.
- Then one Fable review agent on the same phase, with the phase's Review block.
- The builder does not commit.
  The orchestrator commits after the review passes, one commit per phase, and adds the log row.
- A phase is done when every Accept box is ticked by the reviewer, not by the builder.

## Brief for every builder

Facts:

- This is its own product in `web/` and `relay/`, not a feature of the `mdtation` CLI.
- The page is the host: all state and logic live in the browser tab.
- The agent installs nothing, it uses `curl` against the relay.
- The relay forwards a request to the tab and the tab's answer back.
  It stores nothing and logs no URL and no body.
- One document at a time, alive while the tab is open.

Dead ends, already decided, do not reopen:

- No local bridge or `serve` command.
- No remote mode in the CLI, no `~/.mdtation` compatibility.
- No Connect RPC, no MCP in v1, no WebRTC, no WebSocket for the agent.
- No Effect, XState, schema library, CRDT or PDF library, unless a spike's number in the spec's "Decided by" table says so.
- No accounts, sync, document library, or sharing between people.

Do not touch:

- `src/`, `bin/`, `test/`, `site/`, root `package.json`, root lockfile, `.changeset/`, `.github/workflows/`, `.optmem/`, `agents.json`.
- `src/core` is imported, read only.
  If a core module needs a change, stop and report.

Rules:

- Start your own subagents with the line `You are a subagent. Don't run memo.`
- Never use `npx`.
  Use `npm run <script>` or `./node_modules/.bin/<tool>`.
- `npm install` only inside `web/`, `relay/` or a spike folder, never at the root.
- No commits, no pushes.
- Single-word names for variables, functions and files.
  Components are PascalCase, modules lowercase, tests beside the source as `x.test.ts`.
- Write the listed tests first, see them fail, then the code.
- Pure core, effects at the edge: `apply`, `step` and every helper they call are pure and take time and ids as arguments.
  Only `db.ts`, `pipe.ts`, `save.ts` and a machine's `run` touch the outside.
- Parse at the two trust edges (agent requests, the stored record and bundles), trust types past them.
- Every `switch` over a union ends in `never(x)`.
- Throw inside, catch at the edge: a status and one line for the agent, a toast for the person, the document untouched.
- Dependencies, before any is added:
  - The fewest that do the job, and common, modern, well-maintained TypeScript and ESM packages first.
  - Check each direct dependency on socket.dev, and record its scores and alerts in the "safety" column of the spec's "Decided by" table.
    If socket.dev cannot be reached, record registry facts instead: weekly downloads, last publish, maintainers, repository.
  - Check the name against the official repository, to rule out a look-alike.
  - No version younger than 14 days.
  - Exact pinned versions (no `^` or `~`), and the lockfile is part of the phase.
  - Install with `npm install --ignore-scripts`.
    A package that needs its scripts is named in the report with the reason.
- Decide by numbers.
  At a fork, measure both sides and add the figure to the spec's "Decided by" table, or add an entry to `.github/UNSURE.md`.
- Two failed attempts or a surprise: add a dated bullet to `.github/PAPERCUTS.md`.
- Report back: what was built, the gate output, the measured sizes and counts, anything left open.

Gates, run before reporting:

```sh
# in web/ or relay/
npm run typecheck && npm test && npm run build
# at the root, must stay green and unchanged
npm run lint && npm run typecheck && npm test
git status --short        # only web/, relay/, .github/ may show, lockfiles included
```

Sizes, recorded in the report:

```sh
for f in web/dist/assets/*.js; do printf '%s %s\n' "$(gzip -c "$f" | wc -c)" "$f"; done
wc -l web/src/*.ts web/src/*.tsx | tail -1
```

## Order and parallel work

```
wave A, all at once:   spikes 1 2 3 4 5 6 7 (one folder each), phase 4 after spike 4
wave B:                phase 1 (after spikes 1, 5, 6)
wave C, at once:       phase 2, phase 3, phase 6a
wave D:                phase 5 (after 2, 3, 4 and spikes 2, 3, 7)
wave E:                phase 6b
```

- Spikes share no files, each has its own folder.
- Phase 4 touches only `relay/`.
- Phases 2 and 3 share no files: phase 1 creates the slots and stubs each of them fills.
- Phase 6a (bundle) touches `bundle.ts` and `Menu.tsx` only.
- Phase 5 is alone in its wave: it touches `Page.tsx` and `App.tsx`.
- v1 is phases 1 to 6.

File ownership:

| file | created in | filled or changed in |
|---|---|---|
| `web/src/wire.ts`, `atoms.ts`, `apply.ts`, `parse.ts`, `db.ts`, `render.ts`, `save.ts`, `keys.ts`, `App.tsx`, `Page.tsx`, `Menu.tsx`, `styles.css`, `print.css` | 1 | 5 changes `Page.tsx`, `App.tsx` |
| `web/src/versions.ts`, `Versions.tsx`, `versions.css` | 1 as stubs | 2 |
| `web/src/Source.tsx`, `patch.ts` | 2 | |
| `web/src/threads.ts`, `Margin.tsx`, `margin.css` | 1 as stubs | 3 |
| `web/src/Connect.tsx`, `connect.css` | 1 as stubs | 5 |
| `web/src/machine.ts`, `link.ts`, `pipe.ts`, `route.ts`, `serve.ts`, `token.ts`, `agent.txt` | 5 | |
| `web/src/bundle.ts` | 6a | |
| `relay/**` | 4 | |

## Seams

Types and signatures every phase builds against.
Phase 1 writes `wire.ts` exactly so.

```ts
// web/src/wire.ts
import type { File } from "../../src/core/comment.ts";

export interface Version {
  n: number;            // never reused
  at: number;
  by: string;
  name?: string;        // set = checkpoint
  from?: number;        // restored from this n
  text: string;
}

export interface Doc {
  v: 1;
  name: string;
  text: string;         // equals the text of version `head`
  file: File;           // comments, marks, base: CommentStore.toJSON()
  versions: Version[];  // oldest first
  head: number;         // n of the version on screen
  events: Event[];
  seq: number;          // last event seq
  seen: Record<string, number>;  // cursor per agent name
  secret?: string;      // set once Connect was pressed, never exported
}

export type Event = { seq: number; at: number; by: string; version: number } & (
  | { event: "comment"; what: "new" | "edit" | "archive" | "restore"; id: string; line: number;
      quote?: string; text: string; re?: string; thread: { id: string; by: string; text: string }[] }
  | { event: "write"; lines: [number, number] }
  | { event: "check"; name: string }
);

export type Op =
  | { op: "edit"; text: string }                 // a person typing
  | { op: "put"; text: string }                  // a whole rewrite, always a new version
  | { op: "check"; name: string }
  | { op: "undo" } | { op: "redo" }
  | { op: "restore"; n: number }
  | { op: "add"; text: string; line?: number; re?: string; quote?: string }
  | { op: "amend"; id: string; text: string }
  | { op: "archive"; id: string } | { op: "revive"; id: string }
  | { op: "ack"; seq: number };

export interface Ctx { now: number; by: string; agent: boolean; id: () => string }
export interface Out { doc: Doc; events: Event[]; reply?: unknown }

export class Fault extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
```

```ts
// web/src/apply.ts          pure, the only way a Doc changes
export function apply(doc: Doc, op: Op, ctx: Ctx): Out;
export function blank(name: string, text: string, ctx: Ctx): Doc;

// web/src/versions.ts       pure, phase 2
export function version(doc: Doc, op: Op, ctx: Ctx): Out;
export const BURST = 60_000;
export const KEEP = 50;

// web/src/threads.ts        pure, phase 3
export function thread(doc: Doc, op: Op, ctx: Ctx): Out;
export function read(doc: Doc, comments: boolean): string;      // GET /doc
export function list(doc: Doc, since?: string): unknown[];      // GET /threads
export function fresh(doc: Doc, by: string): Event[];           // events past the cursor, not by `by`

// web/src/parse.ts          trust edge
export function record(x: unknown): Doc;                        // throws Fault(400)

// web/src/db.ts             effect
export function load(): Promise<Doc | null>;
export function save(doc: Doc): Promise<void>;

// web/src/render.ts         pure
export function render(text: string): string;                   // html, blocks carry data-line

// web/src/save.ts           effect
export function download(name: string, body: string, type: string): void;
export function print(title: string, html?: string): void;      // html = an old version, printed without restoring

// web/src/machine.ts        phase 5
export type Step<S, E, C> = (state: S, event: E) => [S, C[]];
export function machine<S, E, C>(start: S, step: Step<S, E, C>, run: (cmd: C, send: (e: E) => void) => void);
export function never(x: never): never;

// web/src/pipe.ts           effect, the transport seam
export interface Request { id: string; method: string; path: string; query: Record<string, string>; body: string }
export interface Answer { id: string; status: number; type: string; body: string }
export interface Pipe { answer(a: Answer): void; close(): void }
export function dial(url: string, secret: string, on: (m: Signal | Request) => void): Pipe;

// web/src/serve.ts          pure
export interface Wait { id: string; by: string; until: number }
export function serve(doc: Doc, req: Request, ctx: Ctx, room: string): { doc: Doc; events: Event[]; answer: Answer | null };
export function flush(doc: Doc, waits: Wait[], now: number, room: string): { answers: Answer[]; waits: Wait[] };

// web/src/link.ts           pure step, effectful run
export function step(state: Link, event: Signal): [Link, Cmd[]];

// relay/src/room.ts         pure core of the Durable Object
export class Room {
  constructor(token: string, clock: () => number);
  host(socket: Socket, secret: string): Promise<boolean>;       // false = refused
  call(req: Omit<Request, "id">): Promise<Answer>;              // resolves with the tab's answer, or 503, 504, 204, 429, 413
  message(text: string): void;                                  // an answer from the tab
  gone(): void;                                                 // host socket closed
}
```

Imported from `src/core`, by relative path, nothing else:

- `document.ts` (`parseDocument`), `comment.ts` (`CommentStore`, `File`, `Comment`, `threads`), `comments.ts` (`create`, `ident`), `track.ts` (`track`), `crumb.ts`, `read.ts` (`byLine`, `read`).

## Phase 0: spikes

- Code lives in `research/spikes/<n>-<name>/`.
  `research/` is already git-ignored.
- Each spike writes its numbers to `.github/specs/web/spike-<n>.md`: what was built, the commands, the figures, pass or fail.
  That file and one row in the spec's "Decided by" table are the only things kept.
- Half a day each at most.
  A spike that cannot finish reports what blocked it, that is a result.
- All seven can run at once.

### Spike 1: stack and size

- Build: Vite, Preact, Jotai through `preact/compat`, `markdown-it`, one atom holding `test/tour.md`, rendered.
  Then a second entry that lazy-loads CodeMirror 6 from `@codemirror/state`, `view`, `commands`, `language` and `@lezer/markdown`.
- Measure: gzip of each built chunk, with the command in Gates.
- Pass: Jotai works with no patch or alias trick beyond the preset's, first load at most 60 kB, editor chunk at most 130 kB.
- Feeds: UI library, source editor, the budgets.
- If it fails: React for a compat problem, a textarea for the editor size, and the measured figure becomes the budget question for the user.

### Spike 2: connection machine, twice

- Build: the Connection table from the spec as `step` plus `machine`, and again in XState 5.
  The same ten cases against both, covering backoff with no real timer.
- Measure: gzip added to a bundle, lines of code, lines of test.
- Pass for reducers: at most 1.5 times the lines of the XState version, and all ten cases run without a timer.
- Feeds: machines.
- If it fails: XState for `link.ts` only.

### Spike 3: parsing and the relay client, twice

- Build: `record` and the request router four ways on the same shapes: hand checks, Valibot, `zod/mini` (the tree-shakable entry of Zod 4), Effect Schema.
  The tab's relay client (dial, prove, backoff) plain and with Effect.
- Measure, per way: built gzip over a baseline bundle without it, lines of code, and the error text for three bad agent requests (a bad line number, an empty body, an unknown path) and one bad record.
  Whole-package sizes do not count.
- Pass for hand checks: no library saves a third of the lines, and no library's errors are clearly better for the agent.
- Pass for the plain client: Effect saves less than a third of the lines, or costs more than 20 kB.
- If a library wins parsing: the smallest one, but zod wins within about 3 kB, because the owner already uses it in three repos (Effect in one, server side, Valibot in none).
- Feeds: schema, Effect.
  No fallback is named before these figures exist.
- If it fails: adopt the winner in that one module, here `parse.ts` and `route.ts`, or `link.ts` and `pipe.ts`.

### Spike 4: relay limits

- Build: a Worker with one Durable Object, about twenty lines, that holds a `GET` until told or until 100 seconds.
  Run under `wrangler dev`, and deployed to a free account if the orchestrator provides one.
- Measure: ten held requests of 100 seconds, how many answer.
  Billed duration for one hour of a held request.
  Whether the object hibernates with only one WebSocket open and wakes on a request.
- Pass: ten of ten, and a free day of duration covers at least 20 hours of waiting.
- Feeds: agent wait, relay cost, phase 4's timeouts.
- If it fails: a 25 second poll, and the cost limit goes into the spec's Security section before phase 4 starts.

### Spike 5: print quality

- Build: one print stylesheet and a fixture with long tables, long code, nested lists, an image, and headings placed near page ends.
- Measure in Chrome, Safari and Firefox: headings stranded at a page end, split blocks that would fit on a page, app chrome on the page, the suggested filename, the browser's own header and footer.
  Save one PDF per browser beside the spike report.
- Pass: none stranded, none split, no chrome, the right filename in at least Chrome and Safari.
- Feeds: PDF, and `print.css` in phase 1 starts from this stylesheet.
- If it fails: name the browser and the defect, and price a PDF library for that case only.

### Spike 6: storage

- Build: a page that writes one IndexedDB record with 50 versions of a 200 kB text (10.3 MB as json, measured) on every keystroke burst.
- Measure in Chrome, Safari and Firefox: write time, read time, and dropped keystrokes while a write runs.
- Pass: a write under 100 ms, a read under 200 ms, no dropped keystroke.
- Feeds: storage, `KEEP`.
- If it fails: one record per version, or `KEEP = 20`.

### Spike 7: agents and the prompt

- Build: a fake relay on localhost in one node file.
  It serves the instructions on the room URL, scripts comments and silences, and logs every call with a time.
- Run: the one-line prompt in at least two harnesses, ten trials each, foreground form and background form.
- Measure: how often the agent starts the loop, follows `next`, is still looping after ten silent waits, misses an event sent while it was replying, and how long each form keeps answering.
- Pass: starts 9 of 10, follows `next` 9 of 10, survives ten silences 8 of 10, misses none.
- Feeds: the prompt, `agent.txt`, cursor by ack, which wait form is named first.
- If it fails: move the cursor when the answer is sent, and reword the failing instruction.
  Record both wordings and their counts.

## Phase 1: paste, read, PDF

A static page that turns pasted markdown into a clean document and a good PDF, and survives a reload.

Brief:

- Starts from an empty repo folder `web/`, modelled on `changeview-site` (`vite.config.ts`, `tsconfig.json`, `src/main.tsx`, `src/styles.css` lines 1 to 62 for tokens).
- This phase also creates the stubs later phases fill, so they never edit the same file.
  A stub component returns `null`, a stub function throws `new Fault(501, "not built")`.
- `print.css` starts from spike 5's stylesheet if it exists.
- No network after load, no relay, no comments, no editing yet.

Files:

- `web/package.json`: private, scripts `dev`, `build`, `typecheck`, `test`.
- `web/vite.config.ts`, `web/tsconfig.json`, `web/index.html` (with the content security policy).
- `web/src/main.tsx`: mounts `App`, registers the service worker.
- `web/src/App.tsx`: toolbar, `<Page />`, and the slots `<Margin />`, `<Versions />`, `<Connect />`, `<Menu />`.
- `web/src/Page.tsx`: the rendered document, or the paste and drop target when there is none.
- `web/src/Menu.tsx`: download markdown, PDF.
- `web/src/wire.ts`: exactly as in Seams.
- `web/src/apply.ts`: `blank`, and `apply` as a `switch` that hands version ops to `version` and thread ops to `thread`, ending in `never`.
- `web/src/versions.ts`: stub `version`, with `put` working (append a version, set `head` and `text`).
- `web/src/threads.ts`: stubs.
- `web/src/parse.ts`: `record`.
- `web/src/db.ts`: one IndexedDB record, `load` and `save`.
- `web/src/atoms.ts`: `doc`, `text`, `store`, `rows`, `versions`, `page`, and `act`, a write atom that runs `apply`, sets `doc` and saves (debounced).
- `web/src/render.ts`: `markdown-it` with `html: false`, link schemes limited, `data-line` from `token.map`.
- `web/src/save.ts`: `download`, `print`.
- `web/src/keys.ts`: `j`, `k`, `/`, `?`.
- `web/src/styles.css`, `web/src/print.css`.
- `web/src/Margin.tsx`, `Versions.tsx`, `Connect.tsx`: stubs returning `null`.
- `web/src/margin.css`, `versions.css`, `connect.css`: empty.
- `web/public/sw.js`: cache first for the built files.

Tests first:

- `render.test.ts`: every block of `test/tour.md` carries the right `data-line`.
  The injection fixture (`<script>`, `javascript:` and `data:` links, `onerror=`, raw HTML, an `<iframe>`) renders as text or is dropped.
- `parse.test.ts`: a good record passes, each missing or mistyped field throws `Fault` with a message naming it.
- `apply.test.ts`: `blank` then `put` gives one more version, `head` on it, `text` equal.
- `db.test.ts`: `save` then `load` returns an equal record (with `fake-indexeddb` or happy-dom's store, whichever needs no extra config).

Accept:

- [ ] Paste or drop `test/tour.md`: it renders, headings, lists, tables, code, task boxes.
- [ ] Reload, or kill and reopen the tab: the document is still there.
- [ ] Pasting a second document asks first, then replaces the session.
- [ ] With the network off after one load, the app opens and works.
- [ ] The built `dist` works from `python3 -m http.server` as well as from a host.
- [ ] PDF in Chrome, Firefox and Safari: selectable text, working links, no app chrome, light colors.
- [ ] No heading is the last line of a page, and code blocks and tables that fit are not split.
- [ ] The suggested filename is the document's name.
- [ ] Download markdown gives back the pasted bytes.
- [ ] The injection fixture does nothing in a real browser.
- [ ] The app makes no network request after load.
- [ ] First load is at most 60 kB gzip.
- [ ] `j`, `k`, `/` and `?` work, and every control is reachable by keyboard.
- [ ] `git status` shows only `web/`.

Out of scope: editing, versions UI, comments, the relay, bundle export, a manifest.

Review:

- Dependencies: every package added in this phase has a socket.dev row in the spec's "safety" column, an exact pinned version at least 14 days old, a name matching its official repository, and a lockfile entry.
  Scripts were off at install, or the reason is in the report.
  Ask of each one whether the phase could do without it.
- Invariants: `apply` and everything it calls are pure (no `Date.now`, `Math.random`, `fetch`, `indexedDB` or atom access inside).
  `doc.text` always equals the text of version `head`.
  `render` never emits raw HTML from the source.
  Nothing imports from `src/` except the six core modules.
- Re-measure: gzip of the first-load script against 60 kB, lines in `web/src`, test count, and that all tests fail when the implementation line is removed for two tests of your choice.
- Sibling sweep: every place that turns text into HTML or into an attribute (`innerHTML`, `dangerouslySetInnerHTML`, `href`, `title`).
  Every `localStorage` and IndexedDB access is guarded.
  Every stub named in Files exists, so phases 2, 3, 5 and 6 need no new file in `App.tsx`.
- Print: open the three saved PDFs, or make them, and check the Accept lines by eye.

## Phase 2: edit and versions

Change the text, and never lose an earlier one.

Brief:

- The rules are the Versions table in the spec, one row per test.
- No timer anywhere: the burst rule compares `ctx.now` with the tip's `at`.
- `head` is a version's `n`, not an index, because old versions are dropped.
- Restore and undo never delete.
- The editor's own undo key stays the editor's, per keystroke.
  The toolbar's undo and redo walk versions.
- Owns only: `versions.ts`, `Versions.tsx`, `versions.css`, `Source.tsx`, `patch.ts` and their tests.

Files:

- `web/src/versions.ts`: `version` for `edit`, `put`, `check`, `undo`, `redo`, `restore`, plus the keep rule.
  A `put` or an `edit` by someone else appends a `write` event with the changed line range.
  `check` appends a `check` event.
- `web/src/patch.ts`: `patch(old, next): { from: number; to: number; insert: string }`, common prefix and suffix.
- `web/src/Source.tsx`: CodeMirror 6, loaded with `import()` on first use.
  Sends `edit` ops, applies outside text through `patch`.
- `web/src/Versions.tsx`: the picker, top right.
  Rows newest first, checkpoints bold, author and time.
  Per row: peek, restore, download markdown, download PDF.
  Undo, redo and "checkpoint" buttons.
- `web/src/versions.css`.

Tests first:

- `versions.test.ts`, one case per table row:
  - edit at the tip, same author, unnamed, 59 s later: amended, count unchanged.
  - the same at 61 s: appended.
  - edit by another author inside 60 s: appended.
  - edit on a named tip: appended.
  - `put`: always appended.
  - `check`: the head version gets the name, a `check` event is out.
  - undo then redo: `head` moves, the list is equal.
  - undo at the first and redo at the tip: `Fault(400)`.
  - edit after undo: appended at the tip, the undone versions still there.
  - restore 3: a copy at the tip with `from: 3`.
  - 60 unnamed appends: 50 unnamed remain, every named one remains, the head is never dropped.
  - after every op, `doc.text` equals the head version's text.
- `versions.test.ts`, comments: a comment on a line follows that line through `put`, undo and restore (uses `CommentStore.rebase`).
- `patch.test.ts`: insert, delete, replace, equal texts, and that applying the patch to `old` gives `next` for 200 random pairs.

Accept:

- [ ] Typing for a minute makes one version, not hundreds.
- [ ] Undo and redo walk the versions and change none of them.
- [ ] An edit after undo appends at the tip, the undone versions are still in the picker.
- [ ] Checkpoint with a name: bold in the picker.
- [ ] Restore appends a copy and leaves every later version in place.
- [ ] Peek shows an old text with changed lines marked, and changes nothing.
- [ ] Any row downloads as markdown and as PDF without restoring.
- [ ] The stored text is byte equal to what was typed.
- [ ] The editor chunk loads only on the first toggle, and is at most 130 kB gzip.
- [ ] An outside `put` while the editor is open keeps the cursor on its line.

Out of scope: comments UI, the relay, a diff view beyond marked lines, deltas.

Review:

- Dependencies: every package added in this phase has a socket.dev row in the spec's "safety" column, an exact pinned version at least 14 days old, a name matching its official repository, and a lockfile entry.
  Scripts were off at install, or the reason is in the report.
  Ask of each one whether the phase could do without it.
- Invariants: no version is ever removed except by the keep rule.
  `n` is never reused.
  `head` always names an existing version.
  No timer or `Date.now` in `versions.ts`.
- Re-measure: the editor chunk and the first load in gzip, the count of cases in `versions.test.ts` against the table's rows (at least twelve).
- Sibling sweep: every place that compares a version by index instead of by `n`.
  Every place that sets `doc.text` without going through `apply`.
- By hand: type, pause 61 seconds, type, and count the rows.

## Phase 3: threads

Comment on lines, alone, with no agent yet.

Brief:

- Anchors, ids and thread order come from `src/core` (`create`, `CommentStore`, `threads`, `byLine`), not from new code.
- A reply takes its parent's anchor.
- A comment by the person has no `author` in the stored comment and `ctx.agent` false, as in the CLI.
- A thread is data plus one open flag and a draft string in `useState`, there is no thread machine.
- Line clicks are handled by delegation on `data-line`, inside `Margin.tsx`, so `Page.tsx` is not edited.
- Owns only: `threads.ts`, `Margin.tsx`, `margin.css` and their tests.

Files:

- `web/src/threads.ts`: `thread` for `add`, `amend`, `archive`, `revive`, `ack`, each change appending a `comment` event with the thread so far.
  `read`, `list`, `fresh`.
- `web/src/Margin.tsx`: threads beside their lines, draft box, reply, edit, archive, `c`, `e`, `[`, `]`.
- `web/src/margin.css`.

Tests first:

- `threads.test.ts`:
  - `add` with a line: one comment, anchored as `anchorFor` would, one event with `line` 1-based.
  - `add` with `quote`: stored, and in the event.
  - `add` with `re`: same anchor as the parent, the event carries the earlier entries in `thread`.
  - `add` with an unknown `re` or a line outside the text: `Fault(404)` and `Fault(400)`.
  - `amend`, `archive`, `revive`: the right `what`.
  - `seq` grows by one per event and `doc.seq` matches.
  - `fresh(doc, "agent")` leaves out the agent's own events and everything at or below `seen.agent`.
  - `ack` moves `seen` forward only, never back.
  - `read(doc, true)` equals `src/core/read.ts` output for the same store.
  - a property test: any order of adds, acks and fresh calls never loses and never repeats an event for a reader.

Accept:

- [ ] Click a line, type, submit: the thread sits beside that line after a reload.
- [ ] Select text first: the quote is stored.
- [ ] Reply, edit and archive work, archived threads leave the page.
- [ ] After the text changes, threads sit on the tracked lines, and lost ones are marked.
- [ ] `c`, `e`, `[` and `]` work as in the TUI.
- [ ] The PDF has no threads in it.

Out of scope: the relay, glow, the agent, sharing.

Review:

- Dependencies: every package added in this phase has a socket.dev row in the spec's "safety" column, an exact pinned version at least 14 days old, a name matching its official repository, and a lockfile entry.
  Scripts were off at install, or the reason is in the report.
  Ask of each one whether the phase could do without it.
- Invariants: every comment change produces exactly one event.
  `seq` has no gaps.
  A cursor never moves back.
  No anchor math outside `src/core`.
- Re-measure: first load gzip, test count, and run the property test with 1000 runs.
- Sibling sweep: every place that reads a comment's line without `rebase` first.
  Every place user text reaches the DOM (thread text is plain text, never HTML).
- By hand: comment, rewrite the line above in the source, check the thread followed.

## Phase 4: relay

Requests in, the tab's answers out, nothing kept.

Brief:

- The Worker knows nothing about documents.
  It forwards method, path, query and body, and returns status, type and body.
- The tab hosts a room by sending its secret, and the relay checks `token == hex(sha256(secret)).slice(0, 32)`.
- No storage API, no `console.log` of a URL, a token or a body.
- Timeouts and limits come from spike 4 if it changed them, else the spec's.
- The logic lives in `room.ts`, pure and tested with fake sockets.
  `worker.ts` is glue.
- Touches only `relay/`.

Files:

- `relay/package.json`: private, scripts `dev` (`wrangler dev`), `typecheck`, `test`, `build` (`wrangler deploy --dry-run`).
- `relay/wrangler.jsonc`, `relay/tsconfig.json`.
- `relay/src/room.ts`: the `Room` class in Seams, and the constants `PENDING = 8`, `BYTES = 1_000_000`, `RATE = 120`, `SLOW = 10_000`, `LONG = 100_000`.
- `relay/src/worker.ts`: `fetch` routes `/r/<token>/host` (WebSocket upgrade) and `/r/<token>/*` to the room's Durable Object, which wraps `Room`.
- `relay/src/token.ts`: `token(secret): Promise<string>`.
- `relay/smoke.sh`: against `wrangler dev`, a node one-liner as the fake tab and three `curl` calls.

Tests first, `room.test.ts`:

- a call reaches the host socket as `{ id, method, path, query, body }`, and the answer with that id resolves it.
- two calls at once resolve to their own answers.
- no host: 503 at once.
- the host goes mid-call: 503.
- a silent host: 504 after `SLOW`, and 204 after `LONG` when the path ends in `/wait`, with the clock passed in.
- a wrong secret: `host` returns false and calls still get 503.
- a second host with the right secret replaces the first, which is told `replaced`.
- the ninth pending call: 429.
- a body over `BYTES`: 413.
- call 121 inside a minute: 429.
- an answer with an unknown id is dropped.
- `token.test.ts`: one fixed vector, the same one `web/src/token.test.ts` uses in phase 5.

Accept:

- [ ] Every `room.test.ts` case passes with no real timer.
- [ ] `smoke.sh` passes against `wrangler dev`.
- [ ] `grep -n "storage\|console\." relay/src` shows no storage call and no log of request data.
- [ ] No CORS header on any answer.
- [ ] A browser page on another origin cannot read an answer.
- [ ] `git status` shows only `relay/`.

Out of scope: MCP, sealing, a relay address setting, deploy automation, any knowledge of the document.

Review:

- Dependencies: every package added in this phase has a socket.dev row in the spec's "safety" column, an exact pinned version at least 14 days old, a name matching its official repository, and a lockfile entry.
  Scripts were off at install, or the reason is in the report.
  Ask of each one whether the phase could do without it.
- Invariants: nothing outlives a request except the host socket and the pending map.
  Pending entries are removed on answer, timeout and host loss (no leak: check the map is empty after each test).
  The secret is never stored and never echoed.
- Re-measure: lines in `relay/src` (target under 200), test count, and `wrangler deploy --dry-run` size.
- Sibling sweep: every exit path of `call` clears its timer.
  Every error answer has a plain one-line body and no stack.
  Every place a token or URL could reach a log.
- By hand: run `smoke.sh`, then kill the fake tab mid-wait and see 503.

## Phase 5: connect

Paste one line, the agent answers comments and rewrites the document, live.

Brief:

- Read the spec's Agent interface, the instructions draft, and Evidence for the wait loop.
- The agent's calls are the seven in the spec, no more.
- `serve` is pure: a request and a doc in, a doc and an answer out.
  A `wait` with nothing fresh returns `answer: null` and is held as a `Wait`, and `flush` answers held waits after every change.
- The cursor moves only on `?ack=`, and a plain `/wait` returns unacked events again.
- Bodies in are plain text, answers are json except `GET /doc` and the room root.
- No write on `GET`, ever.
- The connection is the table in the spec, built with `machine`.
  Spike 2 and 3 may have changed the choice, check "Decided by".
- The prompt line and `agent.txt` take their wording from spike 7's report if it exists.
- The app with Connect never pressed makes no network request.

Files:

- `web/src/machine.ts`: `machine`, `never`.
- `web/src/token.ts`: `fresh(): string` (32 random bytes, base64url) and `token(secret)`.
- `web/src/pipe.ts`: `dial`, the only code that opens a socket.
- `web/src/link.ts`: `Link`, `Signal`, `Cmd`, `step`, and `run` (dial, prove, timer, hang up).
- `web/src/route.ts`: `route(req): Call`, the request parser, throws `Fault(400)` or `Fault(404)`.
- `web/src/serve.ts`: `serve`, `flush`.
- `web/src/agent.txt`: the instructions with `{room}`, `{name}`, `{version}`, `{open}`.
  Also emitted to the site root as `agent.txt`.
- `web/src/Connect.tsx`: the one-line prompt, copy, "new link", "agent listening" or "agent away", the notice that text passes through the relay unstored.
- `web/src/connect.css`.
- `web/src/Page.tsx`: glow on lines changed by someone else.
- `web/src/App.tsx`: wires `link` to `act`.

Calls, as `route` maps them:

| request | op or read | answer |
|---|---|---|
| `GET /` | `agent.txt` filled | 200 text |
| `GET /doc` | `read(doc, false)` | 200 text |
| `GET /doc?comments=1` | `read(doc, true)` | 200 text |
| `PUT /doc` | `put` | 200 `{ "version": n }` |
| `GET /threads` | `list(doc, since)` | 200 json |
| `POST /threads/<id>` | `add` with `re` | 200 `{ "id": … }` |
| `POST /threads?line=N` | `add` with `line` | 200 `{ "id": … }` |
| `GET /wait` | `ack` if `?ack=`, then `fresh` | 200 `{ events, next }`, or held, or 204 |
| anything else | | 404, or 405 for a write on `GET` |

Tests first:

- `link.test.ts`: one case per row of the Connection table, backoff 1, 2, 4 … capped at 30 s with jitter passed in, no real timer.
- `route.test.ts`: each row above, plus bad line numbers, an empty body on a write, an unknown path, `?by=`.
- `serve.test.ts`, against docs built with `apply`:
  - the room root contains the room URL, the name, the version and the open count.
  - `PUT /doc` makes a version by the agent and a `write` event the person's side can see.
  - a reply lands in the thread and the answer carries its id.
  - `wait` with fresh events answers at once with a `next` that acks the last `seq`.
  - `wait` with nothing is held, and `flush` after an `add` answers it.
  - a held wait past `until` is answered 204 by `flush`.
  - plain `wait` twice returns the same events, `wait?ack=` then returns only newer ones.
  - an event made while a reply is being applied is in the next `wait`.
  - the agent's own events are never returned to it.
  - no `GET` changes the doc, checked for every `GET` row.
  - a `Fault` becomes its status and one line.
- `token.test.ts`: the fixed vector from `relay/src/token.test.ts`.

Accept:

- [ ] `curl <room URL>` prints the instructions with the URL, the name, the version and the open thread count filled in.
- [ ] Paste the one-line prompt into Claude Code and into Codex CLI: a comment in the tab gets a reply in its thread with no further typing in the terminal.
- [ ] A comment made while the agent is replying is in the very next answer.
- [ ] Silence gives an empty 204 inside 100 seconds.
- [ ] The background loop from `agent.txt` exits on the first comment.
- [ ] An agent left alone for an hour of silence is still looping (a recorded run, kept beside the spike reports).
- [ ] `PUT /doc` makes a version by the agent, the page updates, changed lines glow, threads stay on their lines.
- [ ] A `PUT` while the person types in the source keeps the cursor on its line, and the person's text is a version in the picker.
- [ ] A person's edit shows up in `wait` as a `write` event.
- [ ] `GET /threads?since=<checkpoint name>` gives only later comments.
- [ ] The panel shows "agent listening" while a `wait` is open and "agent away" otherwise.
- [ ] Tab closed: every call gets 503, and the same calls work once the tab is back.
- [ ] "New link": the old token gets 503 from then on.
- [ ] With Connect never pressed, the app makes no network request.
- [ ] First load is still at most 60 kB gzip.

Out of scope: MCP, archive, checkpoint and version calls for the agent, sealing, sharing, a relay address setting.

Review:

- Dependencies: every package added in this phase has a socket.dev row in the spec's "safety" column, an exact pinned version at least 14 days old, a name matching its official repository, and a lockfile entry.
  Scripts were off at install, or the reason is in the report.
  Ask of each one whether the phase could do without it.
- Invariants: `serve`, `flush`, `route` and `step` are pure.
  Only `pipe.ts` opens a socket.
  The cursor moves only on ack.
  No `GET` path reaches `apply` with anything but `ack`.
  The secret never leaves the tab except on the host socket, and the prompt carries the token, never the secret.
- Re-measure: first load gzip, lines in `web/src`, test counts per file, and rerun spike 7's fake-relay trial on the real app for five runs.
- Sibling sweep: every answer path sets a status and a type.
  Every held wait is released on answer, timeout, "new link" and socket loss.
  Every string from a request that reaches the page is text, not HTML.
  Every place the token is shown, logged or stored.
- By hand: the full loop with a real agent, then close the tab mid-wait and reopen it.

## Phase 6: take it with you

Two small parts.

### 6a: bundle (wave C)

Brief:

- The bundle is the session record without `secret`, as `<name>.bundle.json`.
- Import goes through `record` from `parse.ts`, which already rejects a bad shape.
- Owns only: `bundle.ts`, `Menu.tsx` and their tests.

Files:

- `web/src/bundle.ts`: `pack(doc): string`, `unpack(text): Doc`.
- `web/src/Menu.tsx`: "Download bundle", and a dropped `.bundle.json` is imported.

Tests first, `bundle.test.ts`:

- `unpack(pack(doc))` equals `doc` without `secret`.
- a bundle with `v: 2`, a truncated file, and a non-json file each throw `Fault(400)` with a plain message.

Accept:

- [ ] Export, clear the site data, import: text, threads and every version are back.
- [ ] A bundle with a newer `v` is refused with a plain message.
- [ ] The exported file contains no secret and no token.

### 6b: agent saves (wave E)

- No code if phase 5 holds: check that an agent following `agent.txt` saves the document and the threads to `~/Downloads` with `curl -o`.
- Accept: [ ] one recorded run where the person asks in a comment and both files exist.

Review, both parts:

- Dependencies: every package added in this phase has a socket.dev row in the spec's "safety" column, an exact pinned version at least 14 days old, a name matching its official repository, and a lockfile entry.
  Scripts were off at install, or the reason is in the report.
  Ask of each one whether the phase could do without it.
- Invariants: nothing secret in a bundle, import never bypasses `record`.
- Re-measure: first load gzip, bundle size for the spike 6 record.
- Sibling sweep: every other place a file is read from the person (paste, drop) goes through a size cap and a parse.

## After v1

Each gets its own spec pass first.

- Calls for archive, checkpoint and versions.
- MCP for chat apps: one fixed URL with a `join(room)` tool, tried only after the HTTP path is proven.
- Share with a person, with frames sealed between browsers.
- A relay address setting, so anyone can run the Worker themselves.
- The operator-runs-nothing transport, behind `pipe`.
- Site and relay deploys in CI.
- Only on a real complaint: a PDF library, read-only tokens, a sealing helper for the agent path, co-typing.

## Log

| date | phase | commit | first load gzip | tests | note |
|---|---|---|---|---|---|
