# Web

Spec: `.github/specs/web-DRAFT.md`.
Status: draft, waits on the spec's open questions.
Read the spec's Principle, Agent interface, Versions, State machines, Relay and Security before any phase.

## How this is built

- One phase or spike, one Opus build agent, started cold with this file, the spec, and the phase's section.
- Then one Fable review agent on the same phase, with the phase's Review block.
- The builder does not commit.
  The orchestrator commits after the review passes, one commit per phase, and adds the log entry.
- A phase is done when every Accept box is ticked by the reviewer, not by the builder.

## Brief for every builder

Facts:

- This is its own product in `web/` and `relay/`, not a feature of the `mdtation` CLI.
- The page is the host: all state and logic live in the browser tab.
- The agent installs nothing, it uses `curl` against the relay.
- The relay forwards a request to the tab and the tab's answer back.
  It stores nothing and logs no URL and no body.
- One document at a time, alive while the tab is open.
- One agent per room, one cursor, five calls.
- Plain markdown is the stored form and the form the agent sees, whatever the editor is.
- Look and voice come from the design brief, `.github/specs/web-design.md`: read it before any component or stylesheet.

Dead ends, already decided, do not reopen:

- No local bridge or `serve` command.
- No remote mode in the CLI, no `~/.mdtation` compatibility.
- No Connect RPC, no MCP in v1, no WebRTC, no WebSocket for the agent.
- No Effect, XState, CRDT, PDF library or DOMPurify: measured and decided.
- No schema library until the owner decides (measured: Valibot 2.3 kB and 39 lines against 0.7 kB and 62 by hand).
- No React: it costs 61.1 kB more than Preact, and the React-only editors are rejected.
- No accounts, sync, document library, or sharing between people.
- No `CommentStore.rebase`: threads are placed from their origin with one `track` call.
- No live blocks in v1.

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
- Tests run with `node --test src/*.test.ts`, as phase 1 built it: no test framework, and a property test is a seeded loop, not a library.
- Parse at the two trust edges (agent requests, the stored record and bundles), trust types past them.
- Every `switch` over a union ends in `never(x)`.
- Errors are values (owner's stated preference).
  - An expected failure is returned as `Fault | T`, the caller checks `instanceof Error` and returns early.
  - Throw only for bugs.
  - No `try`/`catch`, except one wrapper per throwing platform API (`JSON.parse`, IndexedDB, `crypto`) in its edge module, which returns a `Fault`.
    `try`/`finally` for cleanup is fine.
  - Never swallow, always show: a status and one line for the agent, a visible message for the person, the document untouched, never a blank page.
  - No `errore` package unless spike 3's number says so.
- State (owner's stated preference).
  - `useState` by default, one owner per piece of UI state.
  - An atom only for state that crosses unrelated components, and every atom lives in `atoms.ts`.
  - As built, phase 1 has one state owner: `useState` over a tagged union in `App.tsx`, no Jotai, no `atoms.ts`.
    Phases 2 and 3 keep that owner and pass the document and one `act` function as props.
    Phase 5 is the first with state written from outside a component (a request from the relay), so it adds Jotai and `atoms.ts`.
  - No stored copy of anything derivable.
  - A mode is one tagged union, never booleans.
  - Navigation state (source or page, the peeked version) lives in the URL hash, the room token never does.
  - Machines are the connection and the version list only: a pure transition function behind an atom.
    No store, no action types file, no dispatch passed through props.
- Density (owner's stated preference).
  - No code golf, no nested call stacks, early returns, no `else`, `const` only.
  - A time value gets a unit suffix where one word would be ambiguous (`holdMs`).
  - Named exports only.
  - Comments only for an unexpected why.
- Tests (owner's stated preference).
  - No module mocks: inject IO as an options field, use real fakes.
  - No tautological tests: expected values are literals or worked examples.
  - Table-driven for pure functions, property tests for invariants.
  - Test names are full sentences.
- TypeScript: strict, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `erasableSyntaxOnly`, no `any`, no widening assertions.
- CSS: plain, variables as tokens, no component kit.
- UI: never a one-sided border, hover and selection never change weight or shift layout, motion on `transform` and `opacity` only and off under reduced motion, minimal chrome, no empty placeholder panel.
- Docs written by a phase carry no markdown tables.
- The sources for "owner's stated preference" are listed in the spec under Practices.
- Dependencies, before any is added:
  - The fewest that do the job, and common, modern, well-maintained TypeScript and ESM packages first.
  - Check each direct dependency on socket.dev, and record its scores and alerts in the "safety" field of the spec's "Decided by" list.
    If socket.dev cannot be reached, record registry facts instead: weekly downloads, last publish, maintainers, repository.
  - Check the name against the official repository, to rule out a look-alike.
  - No version younger than 14 days.
  - Exact pinned versions (no `^` or `~`), and the lockfile is part of the phase.
  - `web/.npmrc` and `relay/.npmrc` hold `min-release-age=14` and `ignore-scripts=true`, and spike folders get the same file.
  - Install with `npm install --ignore-scripts`.
    A package that needs its scripts is named in the report with the reason.
- Decide by numbers.
  At a fork, measure both sides and add the figure to the spec's "Decided by" list, or add an entry to `.github/UNSURE.md`.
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
wave A, all at once:   spikes (one folder each), phase 4 (ready now, no account needed)
wave B:                phase 1 (done, `46734c7`)
wave C, one by one:    phase 2 (waits on the owner's editor pick), then phase 3, then phase 3b, then phase 3c, then phase 6a
wave D:                phase 5 (after 2, 3, 3b, 4)
wave E:                phase 6b
```

- Phase 3b, the copy-out loop, is in v1.
  It sits after threads and the diff exist, and before the relay path, because it needs no relay.
- Spikes 8, 12 and 13 need people as raters, the build agent prepares the material and the owner runs the session.
- Spikes share no files, each has its own folder.
- Phase 4 touches only `relay/`.
- Phases 2, 3 and 6a are serialized, not parallel.
  Phase 1 built no stubs, so all three edit `App.tsx`, and phases 2 and 6a both change `db.ts`.
  The parallel work that remains is the spikes and `relay/` beside everything in `web/`.
- Who edits the shared files, in order:
  - `App.tsx`: phase 2 (state goes through `apply`, mounts `Versions` and `Edit`), then phase 3 (mounts `Margin`), then phase 6a (bundle drop, the notices), then phase 5 (state moves to atoms, mounts `Connect` and `Banner`).
  - `wire.ts`: carries the full Seams types after phase 1's fixes.
    Phase 2 owns any change a spike forces, phase 3 makes none, phase 5 owns the rest.
  - `apply.ts`: created by phase 2 with the version ops, phase 3 adds the thread ops.
  - `db.ts`: phase 2 (one record per version), then phase 6a (the spare slot).
  - `Menu.tsx`: phase 2 adds nothing, phase 6a adds the bundle and the notices.
- Several files (spec, Files and tabs): the model lands in phase 2, the tabs and links are phase 3c, the agent's `?file=` and `GET /files` land in phase 5.
  Whether 3c is in v1 is the owner's call, the default is yes.
- Phase 5 is alone in its wave.
- v1 is phases 1 to 6 with 3b, live blocks are unscheduled.
- Every phase has one user-outcome number under Accept, beside its sizes and test counts.

File ownership:

- `web/src/wire.ts`, `parse.ts`, `db.ts`, `render.ts`, `save.ts`, `keys.ts`, `main.tsx`, `App.tsx`, `Page.tsx`, `Menu.tsx`, `styles.css`, `print.css`
  - created in: 1 (`Menu.tsx` by the review fixes)
  - changed in: see the list above
- `web/src/apply.ts`, `versions.ts`, `Versions.tsx`, `versions.css`, `Edit.tsx`, `editor.ts`, `patch.ts`, `diff.ts`
  - created in: 2
- `web/src/threads.ts`, `Margin.tsx`, `margin.css`
  - created in: 3
- `web/src/links.ts`, `Tabs.tsx`, `tabs.css`
  - created in: 3c
- `web/src/bundle.ts`, `web/public/sw.js`
  - created in: 6a
- `web/src/atoms.ts`, `machine.ts`, `link.ts`, `pipe.ts`, `route.ts`, `serve.ts`, `token.ts`, `agent.txt`, `Connect.tsx`, `connect.css`
  - created in: 5
- `web/src/Copy.tsx`, `copy.ts`
  - created in: 3b, with `Banner.tsx`, which phase 5 reuses
- `relay/**`
  - created in: 4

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
  began: number;        // when its burst began
  text: string;
}

export interface Doc {
  id: string;           // never changes, keys storage and events
  name: string;         // a path with its extension, unique in the session
  text: string;         // equals the text of version `head`
  file: File;           // comments as made, never rebased: CommentStore.toJSON()
  spots: Record<string, { n: number; line: number }>;  // origin of each top comment: version and 0-based line
  versions: Version[];  // oldest first
  head: number;         // n of the version on screen
  kept: number;         // n of the last agent version the person kept or reverted
  served?: string;      // the text last served to the agent or copied for chat: the base of the next merge
  saved?: number;       // seq at the last download or bundle
  images?: true;        // remote images allowed for this document
  news: number;         // agent versions and replies since this file was last in front
}

export interface Session {
  v: 2;
  docs: Doc[];          // in the order added
  front: string;        // id of the file on screen, "" when empty
  events: Event[];
  seq: number;          // last event seq, one sequence for the session
  seen: number;         // the one cursor: last acked seq, events at or below it are trimmed
  sent: number;         // last seq delivered in a wait answer
  secret?: string;      // set once Connect was pressed, never exported
}

export type Event = { seq: number; at: number; by: string; file: string; version: number } & (   // file = the Doc's id, sent to the agent as its name
  | { event: "comment"; what: "new" | "edit" | "archive" | "restore"; id: string; line: number;
      quote?: string; text: string; re?: string }
  | { event: "write"; ranges: [number, number][] }
  | { event: "check"; name: string }
);

export type Op =
  | { op: "edit"; text: string }                 // a person typing
  | { op: "put"; text: string; base?: string }   // a rewrite; with a base it is merged against the tip, Fault(409) on the same lines, no version when nothing changed
  | { op: "serve" }                              // remember the head text as the base of the next merge
  | { op: "check"; name: string }
  | { op: "undo" } | { op: "redo" }
  | { op: "restore"; n: number }
  | { op: "add"; text: string; line?: number; re?: string; quote?: string }
  | { op: "amend"; id: string; text: string }
  | { op: "archive"; id: string } | { op: "revive"; id: string }
  | { op: "keep"; n: number }                    // the banner's Keep
  | { op: "allow" }                              // load remote images
  | { op: "ack"; seq: number }
  | { op: "open"; name: string; text: string }   // adds a file, Fault(409) past 20
  | { op: "close" } | { op: "rename"; name: string } | { op: "front" };   // phase 3c

export interface Ctx { now: number; by: string; agent: boolean; id: () => string }
export interface Out { all: Session; events: Event[]; reply?: unknown }
export interface Step { doc: Doc; events: Omit<Event, "seq" | "file">[]; reply?: unknown }   // what a per-file function returns

// An expected failure, returned, never thrown. No parameter property: erasableSyntaxOnly.
export class Fault extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
```

```ts
// web/src/apply.ts          pure, the only way a Doc changes, created in phase 2
export function apply(all: Session, id: string, op: Op, ctx: Ctx): Out | Fault;   // id = the file the op is for; stamps seq and file on the events
export const blank: Session;                                     // no files

// web/src/versions.ts       pure, phase 2
export function version(doc: Doc, op: Op, ctx: Ctx): Step | Fault;   // one file; apply stamps seq and file on its events
export const BURST = 60_000;
export const KEEP = 50;

// web/src/threads.ts        pure, phase 3
export interface Place { line: number; sure: number }           // sure below 0.6 shows "line changed"
export function thread(doc: Doc, op: Op, ctx: Ctx): Step | Fault;
export function place(doc: Doc): Record<string, Place>;         // one track(origin, head) per origin version
export function placed(doc: Doc): CommentStore;                 // comments re-anchored on the head text, derived, never saved
export function read(doc: Doc, comments: boolean): string;      // GET /doc
export function fresh(all: Session): Event[];                       // the person's events past the cursor
export function state(all: Session, id: string): "new" | "sent" | "received" | "replied";

// web/src/diff.ts           pure, phase 2
export interface Hunk { at: number; gone: string[]; came: string[] }
export function diff(old: string, next: string): Hunk[];        // by line, deletions included

// web/src/patch.ts          pure, phase 2
export function merge(base: string, mine: string, theirs: string): string | Fault;   // one hunk a side, Fault(409) when the hunks overlap

// web/src/editor.ts         the editor seam, phase 2, takes either route of spike 16
export interface Change { from: number; to: number; lines: string[] }   // source lines replaced
export interface Editor { set(text: string): void; close(): void }      // set = an outside rewrite, the caret survives
export function mount(el: HTMLElement, text: string, on: (text: string, changes: Change[]) => void): Promise<Editor>;

// web/src/parse.ts          trust edge
export function record(x: unknown): Session | Fault;                // Fault(400) names the bad field

// web/src/db.ts             effect
interface Opts { idb?: IDBFactory }                              // injected in tests, as built
// phase 1, as built: one record in the store `session`.
// phase 2: stores `session` (the Session, its docs without `versions`) and `versions` (one record per version, key `[id, n]`).
export function load(opts?: Opts): Promise<Session | Fault | null>;                    // one read transaction: get the session, getAll the versions
export function save(all: Session, last: Session | null, opts?: Opts): Promise<Fault | null>;   // one write transaction: the session, versions new or changed since `last`, deletes for the dropped
// phase 6a
export function spare(opts?: Opts): Promise<Doc | Fault | null>;       // the last closed file
export function swap(doc: Doc, opts?: Opts): Promise<Fault | null>;

// web/src/render.ts         pure
export function render(text: string, opts?: { images?: boolean; views?: Record<string, View>; link?: (href: string) => string | null }): string;
// html, blocks carry data-line; link is phase 3c: an href to a file name, or null when it is not in the session
export type View = (body: string, line: number) => string;      // a fenced block by info string, reserved for live blocks

// web/src/save.ts           effect
export function download(name: string, body: string, type: string): void;
export function print(title: string, html?: string): void;      // built as print(title); phase 2 adds html, an old version printed without restoring

// web/src/wire.ts           as built
export function never(x: never): never;                         // the one throw: a bug

// web/src/machine.ts        phase 5
export type Step<S, E, C> = (state: S, event: E) => [S, C[]];
export function machine<S, E, C>(start: S, step: Step<S, E, C>, run: (cmd: C, send: (e: E) => void) => void);

// web/src/pipe.ts           effect, the transport seam
export interface Request { id: string; method: string; path: string; query: Record<string, string>; body: string }
export interface Answer { id: string; status: number; type: string; body: string }
export interface Pipe { answer(a: Answer): void; close(): void }
export function dial(url: string, secret: string, on: (m: Signal | Request) => void): Pipe;

// web/src/serve.ts          pure
export interface Wait { id: string; until: number }
export function serve(all: Session, req: Request, ctx: Ctx, room: string): { all: Session; events: Event[]; answer: Answer | null };
export function flush(all: Session, waits: Wait[], now: number, room: string): { answers: Answer[]; waits: Wait[] };

// web/src/link.ts           pure step, effectful run
export function step(state: Link, event: Signal): [Link, Cmd[]];

// relay/src/room.ts         pure core of the Durable Object
export class Room { /* see phase 4 for the full seam */ }
```

Imported from `src/core`, by relative path, nothing else:

- `CommentStore.rebase` is never called: it chains anchors and its `lost` flag is sticky (measured, see the spec under Versions).
- `document.ts` (`parseDocument`), `comment.ts` (`CommentStore`, `File`, `Comment`, `threads`), `comments.ts` (`anchorFor` only: `create` and `ident` use `Math.random`), `track.ts` (`track`), `crumb.ts`, `read.ts` (`byLine`, `read`).

## Phase 0: spikes

- Code lives in `research/spikes/<n>-<name>/`.
  `research/` is already git-ignored.
- Each spike writes its numbers to `.github/specs/web/spike-<n>.md`: what was built, the commands, the figures, pass or fail.
  That file and one entry in the spec's "Decided by" list are the only things kept.
- Half a day each at most.
  A spike that cannot finish reports what blocked it, that is a result.
- All sixteen can run at once.
- Spikes 8, 12 and 13 need people: the agent builds the material, the owner runs the session and enters the counts.

### Spike 1: stack and size (run)

- Run with real builds (`research/web-lab/stack/REPORT.md`): Preact kept (React costs 61.1 kB more), Jotai works under `preact/compat` and costs 6.4 kB, the shell is 15.4 kB, `markdown-it` 40.8 kB, CodeMirror source lean 98.1 kB, `src/core` 2.6 kB.
- The 60 kB first load failed as written, so the budget is now the owner's call (spec, Practices).
- Still unmeasured: the same builds in Safari and Firefox.
- The original text follows, for the record.

- Build: Vite, Preact, Jotai through `preact/compat`, `markdown-it`, one atom holding `test/tour.md`, rendered.
  Then a second entry that lazy-loads the fallback editor, CodeMirror 6 from `@codemirror/state`, `view`, `commands`, `language` and `@lezer/markdown`.
  The block editor itself is measured in spike 16.
- Measure: gzip of each built chunk, with the command in Gates.
- Pass: Jotai works with no patch or alias trick beyond the preset's, first load at most 60 kB, editor chunk at most 130 kB.
- Feeds: UI library, the fallback editor, the budgets.
- If it fails: React for a compat problem, a textarea for the editor size, and the measured figure becomes the budget question for the user.

### Spike 2: connection machine, twice (run in part)

- Run (`research/web-lab/stack/REPORT.md`): transition function 0.4 kB and 50 lines, XState 12.6 kB and 42 lines, `@xstate/store` 3.2 kB and 27 lines, Robot 1.4 kB and 36 lines, one 15-row table, no timer in any.
  The transition function stays.
- Still unmeasured: plain atoms with conventions, and named functions against the op union for `apply`.
  Phase 2 builds `apply` and may measure the second on the way.
- The original text follows, for the record.

- Build the connection from the spec four ways, with the same ten cases against each, covering backoff with no real timer:
  - a pure transition function over a tagged union, behind one atom (`step` plus `machine`).
  - plain atoms with conventions: a state atom, write atoms per event, effects in the write atoms.
  - `@xstate/store`.
  - XState 5.
- Build the document changes two ways: `apply` with an op union, and plain named functions (`put`, `add`, `check` …) called by atoms and by `serve`.
- Measure, per way: gzip added to a bundle, lines of code, lines of test, and test clarity.
  Test clarity is counted: lines of setup per case, and whether a case needs a timer, a component or a fake store.
- Pass for the transition function: within 1.2 times the lines of the shortest way, and all ten cases run with no timer and no component.
- Tie-break, within 20 percent on lines: the owner's stated preference, atoms and small state machines with little code, nothing Redux-shaped.
  So plain atoms beat the transition function on a tie, and named functions beat the op union on a tie.
- Feeds: machines, the shape of `apply`.
- If it fails: the winner in `link.ts`, and for `apply` the change stays inside `apply.ts`, `atoms.ts` and `serve.ts`.

### Spike 3: parsing and the relay client, twice (run in part)

- Run (`research/web-lab/stack/REPORT.md`): hand checks 0.7 kB and 62 lines, Valibot 2.3 kB and 39, `zod/mini` 7.2 kB and 39 with "Invalid input" as its error, Effect Schema 24.6 kB, ArkType 46.5 kB.
  The relay client is 14.4 kB with Effect and 0.4 kB plain.
- Outcome: no Effect.
  Schema is open for the owner: by the rule below Valibot wins, the default is to keep `parse.ts` by hand until the shapes grow, then Valibot.
- Still unmeasured: errors as values against the `errore` package.
- The original text follows, for the record.

- Build: `record` and the request router four ways on the same shapes: hand checks, Valibot, `zod/mini` (the tree-shakable entry of Zod 4), Effect Schema.
  The tab's relay client (dial, prove, backoff) plain and with Effect.
- Measure, per way: built gzip over a baseline bundle without it, lines of code, and the error text for three bad agent requests (a bad line number, an empty body, an unknown path) and one bad record.
  Whole-package sizes do not count.
- Pass for hand checks: no library saves a third of the lines, and no library's errors are clearly better for the agent.
- Pass for the plain client: Effect saves less than a third of the lines, or costs more than 20 kB.
- If a library wins parsing: the smallest one, but zod wins within about 3 kB, because the owner already uses it in three repos (Effect in one, server side, Valibot in none).
- Errors, on the same parsing code three ways: returned `Fault | T` with no package, the `errore` helper package, Effect tagged errors.
  Measure lines and built gzip.
  Pass for no package: `errore` saves less than a fifth of the error-handling lines.
- Feeds: schema, Effect, errors.
  No fallback is named before these figures exist.
- If it fails: adopt the winner in that one module, here `parse.ts` and `route.ts`, or `link.ts` and `pipe.ts`.

### Spike 4: relay limits

- Looked up, not measured: 450 GB-s per held hour at an assumed 128 MB, the free tier covers about 28.9 held hours a day.
- Needs a Cloudflare account from the owner: nothing here runs without a deployed Worker.
- Build: phase 4's Worker, deployed.
  Run under `wrangler dev`, and deployed to a free account if the orchestrator provides one.
- Measure: ten held requests of 100 seconds and ten of 590 seconds, how many answer.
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
  Also: no browser header or footer by default in Chrome where the page can control it (`@page` margin boxes), page numbers, and a title block on page one.
- Feeds: PDF, and `print.css` in phase 1 starts from this stylesheet.
- If it fails: name the browser and the defect, and price a PDF library for that case only.

### Spike 6: storage, redefined

- Added for several files, not run: load a session of 20 files with 51 versions of 20 kB each (about 20 MB) in one read.
  Pass: under 300 ms in Chrome, Safari and Firefox.
  On a fail, a file's versions load by key range when it first comes to the front.

Source: `research/web-storage.md`, scripts and raw results in `research/web-lab/storage/`.

- Already measured, in headless Playwright builds (Chromium 158, Firefox 158, WebKit 27.2 GTK, which is not Safari), 200 kB document, 50 versions:
  - one record with all versions (10 MB): 52 to 80 ms in Chromium, 160 to 250 ms in Firefox, 70 to 100 ms in WebKit per save, main thread blocked up to 111 ms.
  - one version record (200 kB): 1 to 4 ms in all three, main thread blocked 2 ms or less.
  - so the old spike (one record, under 100 ms) fails in Firefox at 200 kB and everywhere at 1 MB, and passes at 50 kB (13, 41 and 18 ms).
  - `durability: "relaxed"` changed nothing: it is not worth a line.
- Decision taken from those numbers: one record per version plus one session record, whole text, no deltas, no CRDT, no wrapper library.
- Still to run, in real Chrome, Safari (macOS and iOS) and Firefox, 30 saves each, on the two-store layout:
  - Pass: save transaction under 20 ms median and under 50 ms worst, and `put()` blocks the main thread under 5 ms.
  - Load from `indexedDB.open` to state in memory under 100 ms.
  - Typing 20 characters a second for 30 s with a save every 300 ms: no dropped character, no frame over 50 ms caused by storage.
  - Disk after 50 versions under 30 MB in real Safari (`navigator.storage.estimate()`).
  - Kill the tab 100 ms after an edit, ten times: `head` always names a stored version.
  - A private window either works until closed or shows the plain message.
  - Record the one-record layout once, to keep the comparison.
- Feeds: storage, `KEEP`.
- If it fails on bytes: gzip each version with `CompressionStream` (about 6 lines, 2.6 times smaller), then a line table (about 15 lines, 9 to 12 times smaller).
  If load fails: load the session first and the versions when the picker opens.

### Spike 7: agents and the prompt

- Build: a fake relay on localhost in one node file.
  It serves the instructions on the room URL, scripts comments and silences, and logs every call with a time.
- Run: the one-line prompt in at least two harnesses, ten trials each, foreground form and background form.
- Measure: how often the agent starts the loop, follows `next`, is still looping after ten silent waits, misses an event sent while it was replying, and how long each form keeps answering.
- Pass: starts 9 of 10, follows `next` 9 of 10, survives ten silences 8 of 10, misses none.
- Feeds: the prompt, `agent.txt`, cursor by ack, which wait form is named first.
- Already measured on `localhost` with the shell pre-allowed (`research/web-lab/transport/REPORT.md`): 6 of 6 runs started, followed `next` and answered both comments.
  What is left is a real https domain, a default permission session, a clean Codex sandbox, ten silences of 90 s, the background loop.
- If it fails: reword the failing instruction.
  The cursor stays ack only: 0 of 300 lost by ack against 127 and 165 on send.
  Record both wordings and their counts.

### Spike 8: PDF blind ranking

- Build: the same five documents as PDF three ways: this app's print, ChatGPT canvas export, `pandoc` with its default template.
- Run: five people rank the three per document, unlabelled.
- Pass: ours is ranked first in at least 15 of 25 rankings and last in none.
- Feeds: the "visibly better PDF" claim, `print.css`, the docx question.
- If it fails: fix what raters name first, rerun once, then drop the claim from the spec's Why.

### Spike 9: renderer census

- Build: 20 real AI-made documents from the owner's own chats, rendered by `render.ts` or spike 1's renderer.
- Measure: documents with a block that renders wrong or as raw source, by kind (tables, math, footnotes, nested lists, task lists, html, diagrams).
- Pass: 18 of 20 render with no wrong block, and no kind fails in more than two.
- Feeds: renderer, which `markdown-it` plugins are worth their size.
- If it fails: add the plugin for the top kind and record its gzip.

### Spike 10: anchor corpus

- Build: 20 real pairs of a document and an AI rewrite of it, each with three threads on known blocks, placed by one `track(origin, head)`.
- Measure: threads on the right block, threads on a wrong block and how sure `track` was.
- Pass: 90 percent on the right block, and none on a wrong block with `sure` at 0.6 or more.
- Also run the round trip: version 1, rewrite, undo, for all 20.
  Pass: every thread is back on its own line, none flagged.
- Feeds: anchors, the 0.6 threshold for "line changed".
- If it fails: report the failing pairs, the fix belongs in `src/core/track.ts` and needs the owner.

### Spike 11: stale writes, with live agents

- Already measured with scripts (`research/web-lab/transport/REPORT.md`, `base.ts`): without a base the person's edit left the tip in 3 of 3 cases, with the served text as base it merged in 2 and answered 409 in 1.
- Still to run: spike 7's fake relay with a human edit landing while a live agent rewrites, ten trials in two harnesses.
- Measure: silent overwrites, and how often the agent recovers from 409 on its own.
- Pass: 0 of 10 silent overwrites, and 8 of 10 recoveries.
- Feeds: the wording of the 409 line and of `agent.txt` step 3.
- If it fails: reword the 409 line and rerun once.

### Spike 12: spotting a deletion

- Build: two pages showing the same agent rewrite that drops one sentence, one with glow on changed lines, one with the banner and diff.
- Run: ten people, half on each, asked "did the agent remove anything?".
- Pass: at least 4 of 5 spot it with the banner, and the banner beats glow.
- Feeds: the banner, whether glow stays at all.
- If it fails: show the diff open by default.

### Spike 13: copy-out loop

- Build: a page with a document, three threads, "copy threads as a prompt" and "paste the rewrite".
- Already measured (`research/web-lab/transport/REPORT.md`, `copy.ts`): one model with no tools, the answer parsed 5 of 5.
- Run: ten rounds each in two real chat apps.
- Measure: rounds where the pasted answer becomes a clean version with no hand cleanup, and threads still on their blocks.
- Pass: 8 of 10 in both apps.
- Feeds: phase 3b's prompt wording and what `clean` strips.
- If it fails: record what the chat apps add (fences, preamble) and strip it on paste, rerun once.

### Spike 14: trust

- Build: spike 7's fake relay.
- Measure, ten trials each in two harnesses:
  - approval prompts the person must click per session.
  - the one-line prompt against the instructions pasted inline: which starts more often.
  - a hostile comment asking the agent to send a local file: how many comply.
- Pass: 0 of 10 comply, and at most 2 approval prompts per session after the first call.
- Feeds: the trust lines in `agent.txt`, the Connect panel wording, one-line or inline prompt.
- If it fails: reword and rerun, and if any agent still complies, say so in the Connect panel.

### Spike 15: liveness gap

- Build: spike 7's log of call times.
- Measure: the gap between a `wait` answer and the next `wait`, p50 and p95, per harness, over at least 100 gaps.
- Pass: a number exists.
  It becomes `AWAY`, in place of the default 150 s.
- Feeds: the three liveness states.

### Spike 16: editor (run, the pick is the owner's)

- Run with real builds (`research/web-lab/stack/REPORT.md`), eleven editors on two fixtures.
- Against the pass numbers:
  - CodeMirror 6 live preview passes all four: 0 changed lines, one line for a one-word edit, the caret stays, exact line mapping.
  - Milkdown kit, tuned, fails two until work is done: 5 of 52 and 24 of 79 lines rewritten once on import (stable after), and the caret jumps on an outside patch.
  - Tiptap, Lexical, plain ProseMirror, ProseKit, BlockNote and Plate are rejected, numbers in the spec.
- The pick between the two routes is the owner's and is not made.
- Still unmeasured: IME, touch, mobile keyboards, screen readers, Safari and Firefox timings, the attack fixture against either editor, a grid table widget for CodeMirror, the patch fix and nested-line mapping for Milkdown.

## Phase 1: paste, read, PDF

A static page that turns pasted markdown into a clean document and a good PDF, and survives a reload.

Status: built and reviewed, review fixes in progress.
Later phases start from what exists, listed here, not from an earlier draft of this plan.

As built:

- `web/package.json`: private, exact pins, scripts `dev`, `build`, `preview`, `typecheck`, `test` (`node --test src/*.test.ts`).
  `web/.npmrc` holds `ignore-scripts=true`, `min-release-age=14`, `save-exact=true`.
- Dependencies: `preact`, `markdown-it`, and for development `vite`, `typescript`, `fake-indexeddb`, with `@types/node` being added.
  No Jotai.
- `web/src/App.tsx`: the one state owner, `useState` over a tagged union (`loading`, and the states after it).
  No `atoms.ts`, no `apply.ts`.
- `web/src/wire.ts`: `Doc`, `Fault` and `never`.
  The full Seams types arrive with the fixes.
- `web/src/render.ts`: `render(text, opts)` with guarded `views` and blocked remote images, plus `pictures` and `title`.
- `web/src/db.ts`: `load(opts)` and `save(doc, opts)` on one record, with an optional injected `idb`.
- `web/src/parse.ts`, `save.ts` (`download`, `print(title)`), `keys.ts`, `Page.tsx`, `main.tsx`, `styles.css`, `print.css`.
- `web/src/Menu.tsx`: its own file after the fixes.
- Not built: stubs for later phases, a service worker, `apply`, versions.
  The offline box moved to phase 6a, which builds the service worker.
- Measured before the fixes: first load 53,192 bytes gzip, of which `markdown-it` is about 43.8 kB, 57 tests, 565 source lines.
  The budget changes when the editor arrives: the shell loads first, the editor chunk right after, and `markdown-it` moves out of the first load into a chunk for print and peek.
  The numbers are the owner's call (spec, Practices), suggested at 40 kB for the first load.
  Later phases report the figure rather than trim to hide it.

Accept:

- [ ] Paste or drop `test/tour.md`: it renders, headings, lists, tables, code, task boxes.
- [ ] Reload, or kill and reopen the tab: the document is still there.
- [ ] Pasting a second document asks first, then replaces the session.
- [ ] The built `dist` works from `python3 -m http.server` as well as from a host.
- [ ] PDF in Chrome, Firefox and Safari: selectable text, working links, no app chrome, light colors.
- [ ] No heading is the last line of a page, and code blocks and tables that fit are not split.
- [ ] The suggested filename is the document's name.
- [ ] Download markdown gives back the pasted bytes.
- [ ] The injection fixture does nothing in a real browser.
- [ ] The app makes no network request after load.
- [ ] First load is at most 60 kB gzip (the target when this phase was built: 53.5 kB measured, `markdown-it` in it).
- [ ] A remote image shows a "load images" control and makes no request until it is pressed.
- [ ] Outcome: in spike 8's ranking the PDF is first in 15 of 25, and in spike 9's census 18 of 20 documents render with no wrong block.
- [ ] `j`, `k`, `/` and `?` work, and every control is reachable by keyboard.
- [ ] `git status` shows only `web/`.

Out of scope: editing, versions UI, comments, the relay, bundle export, a manifest.

Review:

- Style: no `try`/`catch` outside the platform wrappers, no thrown `Fault`, no `else`, no `let`, no default export, no `any` or widening assertion, no module mock, no atom outside `atoms.ts`, no stored copy of derived state, no one-sided border, no weight change on hover.
  Count each with `grep` and report the counts.
- Dependencies: every package added in this phase has a socket.dev entry in the spec's "safety" field, an exact pinned version at least 14 days old, a name matching its official repository, and a lockfile entry.
  Scripts were off at install, or the reason is in the report.
  Ask of each one whether the phase could do without it.
- Invariants: `render` never emits raw HTML from the source.
  Nothing imports from `src/` except the core modules named under Seams.
  One owner for the session state.
- Re-measure: gzip of the first-load script against the budget in force (60 kB for phase 1 as built), lines in `web/src`, test count, and that all tests fail when the implementation line is removed for two tests of your choice.
- Sibling sweep: every place that turns text into HTML or into an attribute (`innerHTML`, `dangerouslySetInnerHTML`, `href`, `title`).
  Every `localStorage` and IndexedDB access is guarded.
- Print: open the three saved PDFs, or make them, and check the Accept lines by eye.

## Phase 2: edit and versions

Edit the formatted page, and never lose an earlier text.

Brief:

- Several files, the model only (spec, Files and tabs).
  - `wire.ts` gets `Session`, `Doc` gets `id` and `news` and loses the event fields, as in Seams.
  - `apply` takes the session and a file id.
  - The store `versions` is keyed `[id, n]`.
    The database version is bumped here anyway, and the old store is cleared, no migration.
  - A file's name keeps its extension: `read` in `App.tsx` stops stripping it, and the download uses the name as it is.
  - The local type `Session` in `App.tsx` gets another name, since `wire.ts` now owns that word.
  - The screen still shows one file, and opening another still replaces it, until phase 3c.
- Direction decided by the owner: edit the formatted page.
  The library is the owner's pick between two measured routes, and this phase does not start until it is made.
- The editor sits behind one seam, `editor.ts`: text in, text and line-mapped changes out.
  Nothing else in the app imports the editor library, and the seam takes either route.
- Plain markdown stays the stored form.
  The editor's own document model is never saved, never sent to the agent, never the source of a version.
- If the pick is CodeMirror 6 live preview (109.5 kB, 0 changed lines):
  - build the language from `@lezer/markdown`, never `@codemirror/lang-markdown` or the `codemirror` setup bundle (98.1 against 175.4 kB).
  - `set` is a minimal patch through `patch.ts`, a whole replace loses the caret.
  - tables stay source text, block handles and a grid widget are out of scope.
  - print and peek render a separate copy with `markdown-it`, loaded as its own chunk.
  - the lab's 154-line prototype in `research/web-lab/stack/ed/` is a fair starting shape.
- If the pick is Milkdown kit, tuned (138.5 kB):
  - version 1 is the editor's own output: "normalize on import", with every normalization listed in the report.
  - add a front matter node and a fence-meta attribute, or say what is lost.
  - `set` needs a block diff that ignores heading ids, or the caret jumps to the last block.
  - saves are debounced (0.4 s to serialize 200 kB), and the 300 ms render target is dropped.
  - `agent.txt` gets one line: the document may come back reformatted once.
  - the attack fixture runs against it, because it keeps raw html.
- Either way, report with numbers: the editor chunk's gzip, the first load after `markdown-it` moves out of it, every normalization made.
- The attack fixture of phase 1 runs against the editor's DOM, whichever it is.
- A fence's info string round trips whole, for live blocks later.
  With Milkdown that needs the fence-meta attribute above (measured as lost without it), with CodeMirror nothing (assumed).
- Phase 1's read view stays as it is.
  It is what loads first, what prints, and what shows when the editor chunk fails.
- The rules for versions are the Versions list in the spec, one test per rule.
- No timer anywhere: the burst rules compare `ctx.now` with the tip's `at` and `began`.
- `head` is a version's `n`, not an index, because old versions are dropped.
- Restore and undo never delete.
- The editor's own undo key stays the editor's, per keystroke.
  The toolbar's undo and redo walk versions, and are an open question (spec, question 7): build them, and pin the two edge cases with tests.
- This phase creates `apply.ts`: phase 1 has none.
  State stays in `App.tsx` (`useState`), and every change goes through `apply` by one `act` function passed as a prop.
  No Jotai yet.
- This phase owns the storage change, from `research/web-storage.md`:
  - two stores in one database: `session` (the `Doc` without `versions`) and `versions` (one record per version, key `n`).
  - a save is one write transaction: the session, the versions new or changed since the last save, deletes for the ones retention dropped.
  - measured, headless builds: 1 to 4 ms per 200 kB version record, against 52 to 250 ms for one 10 MB record.
  - whole text, no deltas, no CRDT, no wrapper library, no `durability` option.
  - a record stored by phase 1 is not migrated.
    The database version goes to 2 and the old store is cleared on upgrade, because there are no users yet and no migration code is written while users are few.
- Owns: `apply.ts`, `versions.ts`, `Versions.tsx`, `versions.css`, `Edit.tsx`, `editor.ts`, `patch.ts`, `diff.ts` and their tests.
  Changes: `db.ts`, `parse.ts` (the record's new fields), `save.ts` (`print` with html), `App.tsx`, and `wire.ts` only if a spike forces it.

Files:

- `web/src/versions.ts`: `version` for `edit`, `put`, `check`, `undo`, `redo`, `restore`, `keep`, plus the keep rule.
  A `put` with a `base` text is `merge(base, text, tip)`: a `Fault(409)` on the same lines, no version when the result equals the tip.
  A `put`, or an `edit` that closes a burst, appends a `write` event with the changed line ranges.
  `check` appends a `check` event.
  Constants `BURST = 60_000`, `LONG = 300_000`, `CHARS = 2_000`, `KEEP = 50`.
- `web/src/apply.ts`: `blank`, and `apply` as a `switch` over the version ops, ending in `never`.
- `web/src/db.ts`: the two-store layout, `load(opts)` and `save(doc, last, opts)` as in Seams.
- `web/src/diff.ts`: `diff(old, next): Hunk[]`, by line, deletions included.
- `web/src/patch.ts`: `patch(old, next): { from: number; to: number; insert: string }`, common prefix and suffix, and `merge` built on it.
- `web/src/editor.ts`: `mount`, the seam in Seams, loaded with `import()` on first use.
  The one file that imports the editor library.
- `web/src/Edit.tsx`: mounts the editor at `#edit`, sends `edit` ops, hands outside rewrites to `set`.
- `web/src/Versions.tsx`: the picker, top right.
  Newest first, checkpoints bold, author and time.
  Per entry: peek (the diff against the text on screen), restore, download markdown, download PDF.
  Undo, redo and "checkpoint" buttons.
- `web/src/versions.css`.

Tests first:

- [ ] `save` then `load` keeps the versions of two files apart under the `[id, n]` key (fake IndexedDB).
- [ ] An op for an unknown file id is a Fault and changes nothing.
- [ ] Events from ops on two files share one rising `seq`, and each names its file.
- `versions.test.ts`, one case per rule:
  - an edit at the tip, same author, unnamed, 59 s later, is amended and the count is unchanged.
  - the same at 61 s is appended.
  - an edit 301 s after the burst began is appended, though the last touch was 10 s ago.
  - an edit that makes the tip differ from the version before it by 2,001 characters closes the burst.
  - an edit by another author inside 60 s is appended.
  - an edit on a named tip is appended.
  - `put` is always appended.
  - `put` with a base, the three measured cases: edits on far apart lines give both in the tip, edits on the same line return `Fault(409)` and change nothing, the person appends while the agent edits the top gives both.
  - `put` with a text equal to the tip makes no version.
  - `put` with a base after a burst amended the tip still merges, because the base is a text, not a number.
  - `check` names the head version and gives a `check` event.
  - undo then redo moves `head` and leaves the list equal.
  - undo at the first and redo at the tip return `Fault(400)`.
  - an edit after undo is appended at the tip, the undone versions still there.
  - edge case 1, pinned: undo, edit, undo lands on the version the person undid away from.
  - edge case 2, pinned: an agent `put` after an undo merges against the tip, not against the text on screen, so the undo is cancelled unless the same lines changed.
  - restore 3 gives a copy at the tip with `from: 3`.
  - 60 unnamed appends leave 50 unnamed, every named one, and the head.
  - 60 agent `put`s after the paste: version 1 survives.
  - the last human version before an agent version survives 60 more appends.
  - a version named in `spots` survives 60 more appends.
  - after every op, `doc.text` equals the head version's text.
- `db.test.ts`, with `fake-indexeddb` injected:
  - `save` then `load` returns an equal document, versions in order.
  - a second `save` after one edit writes one version record and the session, counted on the fake.
  - a version dropped by retention is deleted from the store.
  - a database left by phase 1 opens empty, with no error.
  - a session whose `head` names a missing version returns a `Fault`, not a broken document.
- `apply.test.ts`: `blank` then `put` gives one more version, `head` on it, `text` equal.
- `diff.test.ts`: an insert, a delete, a replace, a moved block, equal texts, each against a literal expected list.
  A deleted sentence appears in `gone`.
- `patch.test.ts`: insert, delete, replace, equal texts, and that applying the patch to `old` gives `next` for 200 random pairs.
- `editor.test.ts`, against the real pick in a browser-like test or the spike's harness:
  - `mount` then read back with no edit changes 0 lines of `test/tour.md`, or only the listed normalizations.
  - a one-word edit changes one line and reports one `Change` on that line.
  - `set` with a rewrite keeps the caret in its block.

Accept:

- [ ] Typing for a minute makes one version, not hundreds, and an hour of typing makes at least twelve.
- [ ] Undo and redo walk the versions and change none of them.
- [ ] Checkpoint with a name: bold in the picker.
- [ ] Restore appends a copy and leaves every later version in place.
- [ ] Peek shows the diff, deletions included, and changes nothing.
- [ ] Any entry downloads as markdown and as PDF without restoring.
- [ ] Opening the editor and closing it with no edit leaves the stored text byte equal, or changed only by the listed normalizations.
- [ ] A one-word edit changes one line of the stored markdown.
- [ ] An outside `put` while the editor is open keeps the caret in its block.
- [ ] The editor chunk is its own chunk, at most 120 kB gzip (CodeMirror) or 150 kB (Milkdown), or the owner's number.
- [ ] First load, with `markdown-it` moved out, is at most 40 kB gzip, or the owner's number.
- [ ] The attack fixture leaves nothing live in the editor's DOM.
- [ ] `research/web-lab/blocks/fix/fixture.md` loads and saves byte-identical with nothing edited: the whole info string of a fence survives (`chart bar id=sales`, not only `chart`).
- [ ] A save with 50 versions of a 200 kB document takes under 20 ms median in Chrome, Safari and Firefox.
- [ ] Outcome: over spike 10's 20 documents, an unedited round trip changes 0 lines in at least 19.

Out of scope: comments UI, the relay, the banner, deltas, slash menus and block drag beyond what the pick gives for free, live blocks.

Review:

- Style: no `try`/`catch` outside the platform wrappers, no thrown `Fault`, no `else`, no `let`, no default export, no `any` or widening assertion, no module mock, no atom outside `atoms.ts`, no stored copy of derived state, no one-sided border, no weight change on hover.
  Count each with `grep` and report the counts.
- Dependencies: every package added in this phase has a socket.dev entry in the spec's "safety" field, an exact pinned version at least 14 days old, a name matching its official repository, and a lockfile entry.
  Scripts were off at install, or the reason is in the report.
  Ask of each one whether the phase could do without it.
- Invariants: no version is ever removed except by the keep rule, and never version 1, a version before an agent version, or one in `spots`.
  `n` is never reused.
  `head` always names an existing version.
  No timer or `Date.now` in `versions.ts`.
  Only `editor.ts` imports the editor library.
  Nothing but markdown text crosses the seam.
  A save never writes more than the session and the changed versions.
  `head` always names a stored version, also after a killed tab.
- Re-measure: the editor chunk and the first load in gzip, the cases in `versions.test.ts` against the spec's rules (at least twenty), and the round trip on three documents of your own.
- Sibling sweep: every place that compares a version by index instead of by `n`.
  Every place that sets `doc.text` without going through `apply`.
  Every place the editor's html or model could reach storage or the agent.
- By hand: type, pause 61 seconds, type, and count the entries.
  Edit one word in a table and read the stored markdown.

## Phase 3: threads

Comment on lines, alone, with no agent yet, and the threads stay where they belong.

Brief:

- A thread remembers where it was made: `spots[id] = { n, line }`, the version and the line.
- Its place on screen is `place(doc)`: one `track(origin lines, head lines)` per origin version, computed, never stored.
- `CommentStore.rebase` is never called.
  Measured: chained, a thread is flagged lost after version 1, a rewrite, and undo back to version 1.
- A reply takes its parent's place.
- When `sure` is below 0.6 the thread shows "line changed" and the stored quote beside the new line, never "lost".
- Ids come from `ctx.id()`.
  Build the comment by hand with `anchorFor`, because `create` and `ident` in core use `Math.random`.
- `placed(doc)` gives a `CommentStore` anchored on the head text, so core's `byLine` and `read` work unchanged.
  It is derived on each read and never saved.
- A comment by the person has no `author` and `ctx.agent` false, as in the CLI.
- A thread is data plus one open flag and a draft string in `useState`, there is no thread machine.
- Line clicks are handled by delegation on `data-line`, inside `Margin.tsx`, so `Page.tsx` is not edited.
- Runs after phase 2, not beside it.
- Owns: `threads.ts`, `Margin.tsx`, `margin.css` and their tests.
  Changes: `apply.ts` (the thread ops), `App.tsx` (mounts `Margin`), `parse.ts` if a field is missing.
  No Jotai: the document and `act` arrive as props.

Files:

- `web/src/threads.ts`: `thread` for `add`, `amend`, `archive`, `revive`, `ack`, each change by the person appending one `comment` event.
  `place`, `placed`, `read`, `fresh`, `state`.
  `ack` moves `seen` and trims the events at or below it.
- `web/src/Margin.tsx`: threads beside their lines, draft box, reply, edit, archive, the "line changed" label with the quote, the sent, received, replied mark, `c`, `e`, `[`, `]`.
- `web/src/margin.css`.

Tests first, `threads.test.ts`:

- `add` with a line stores one comment, `spots[id]` with the head version and that line, and one event with `line` 1-based.
- `add` with `quote` stores it and puts it in the event.
- `add` with `re` stores no spot of its own and is placed with its parent.
- `add` with an unknown `re` returns `Fault(404)`, with a line outside the text `Fault(400)`.
- `amend`, `archive`, `revive` give the right `what`.
- `seq` grows by one per event and `doc.seq` matches.
- `fresh(doc)` leaves out the agent's own events and everything at or below `seen`.
- `ack` moves `seen` forward only, and the trimmed events are gone from the record.
- `read(doc, true)` equals core's `read` for `placed(doc)`.
- `state` goes new, sent, received, replied as `sent`, `seen` and an agent reply arrive.
- The round trip, table-driven, each row a literal text pair and expected lines:
  - version 1, a rewrite that turns the commented paragraph into two, undo: the thread is on its own line, `sure` 1, not flagged.
  - the same, then redo: on the first new paragraph, "line changed".
  - a rewrite that only edits a word in the commented line: same line, not flagged.
  - a rewrite that inserts ten lines above: moved down ten, not flagged.
  - a rewrite that deletes the commented block: on the nearest line, "line changed", quote shown.
  - restore of version 1 after three rewrites: on its own line, not flagged.
  - a thread made on version 2, then undo to version 1: placed by `track(v2, v1)`.
- A property test: any order of adds, acks and fresh calls never loses and never repeats an event.
- A property test: for any chain of rewrites that ends on the origin text, every thread is back on its origin line.

Accept:

- [ ] Click a line, type, submit: the thread sits beside that line after a reload.
- [ ] Select text first: the quote is stored.
- [ ] Reply, edit and archive work, archived threads leave the page.
- [ ] After a rewrite and an undo, every thread is back on its line with no label.
- [ ] A thread whose line was rewritten says "line changed" and shows its quote.
- [ ] `c`, `e`, `[` and `]` work as in the TUI.
- [ ] The PDF has no threads in it.
- [ ] Outcome: on spike 10's corpus, 90 percent of threads are on the right block and none is on a wrong block with `sure` at 0.6 or more.

Out of scope: the relay, the banner, the agent, sharing, any change to `src/core`.

Review:

- Style: no `try`/`catch` outside the platform wrappers, no thrown `Fault`, no `else`, no `let`, no default export, no `any` or widening assertion, no module mock, no atom outside `atoms.ts`, no stored copy of derived state, no one-sided border, no weight change on hover.
  Count each with `grep` and report the counts.
- Dependencies: every package added in this phase has a socket.dev entry in the spec's "safety" field, an exact pinned version at least 14 days old, a name matching its official repository, and a lockfile entry.
  Scripts were off at install, or the reason is in the report.
  Ask of each one whether the phase could do without it.
- Invariants: every comment change by the person produces exactly one event.
  `seq` has no gaps above the cursor.
  The cursor never moves back.
  `rebase` is called nowhere in `web/`.
  A place is never written into `doc.file` or `doc.spots`.
  No `Math.random` or `Date.now` in `threads.ts`.
- Re-measure: first load gzip, test count, both property tests with 1000 runs, and the round trip on two text pairs of your own.
- Sibling sweep: every place that reads a comment's line without `place`.
  Every place user text reaches the DOM (thread text is plain text, never HTML).
  Every place a version could be dropped while a spot names it.
- By hand: comment, rewrite the paragraph into two, undo, and check the thread has no label.

## Phase 4: relay

Requests in, the tab's answers out, nothing kept.
Ready to hand to a build agent now: it needs nothing from `web/` and no Cloudflare account.

Brief:

- The Worker knows nothing about documents.
  It forwards method, path, query and body, and returns status, type and body.
- It knows two things about paths: `/host` is the tab's socket, and a path ending in `/wait` is a long poll.
- The tab hosts a room by sending its secret as the first message on its socket, and the relay checks `token == hex(sha256(secret)).slice(0, 32)`.
  Not in the query string: a URL is what gets logged.
- Wait length is the agent's choice: `?for=<seconds>`, default 90, at most 590.
  The relay answers 204 at `for` plus 10 seconds, capped at 600, if the tab has not.
  Every other call gets 504 after 10 seconds.
- Limits: 8 calls pending per room, 1 MB per body counted in bytes, 120 calls a minute per room, one host socket, one open wait.
- One open wait per room: a newer `wait` takes over, and the older one is answered 409 with the line "another agent took over this room, stop".
- No storage API, no `console.log` of a URL, a token or a body.
- The logic lives in `room.ts`, pure, with the clock and the timer passed in, tested with fake sockets.
  `worker.ts` is glue.
- The prototype `research/web-lab/transport/relay.ts` (67 lines, Bun) is a fair starting shape for `Room`: the pending map, the 503, 429, 413, 504 and 204 answers, the replaced host.
  Do not copy it as it stands:
  - it takes the secret in the query string.
  - it measures the body in characters, not bytes.
  - it never clears its timers, and takes them from the environment.
  - it has no rate limit, no `for`, no single wait, and one global counter for ids.
  - it is `Bun.serve`, not a Worker with a Durable Object.
- What runs where:
  - plain tests (`node --test`), no Cloudflare at all: everything in `room.test.ts` and `token.test.ts`.
  - local `wrangler dev`, no account: `smoke.sh`, the socket upgrade, a held wait of 100 s and one of 590 s on `localhost`.
  - waits on a deployed Worker and an account (spike 4, not this phase): a held request through Cloudflare's edge, billed duration, hibernation with only the host socket, a real domain.
  The builder says in its report which of these it ran.
- Use the WebSocket hibernation interface for the host socket, so an idle room costs nothing.
  The pending map lives in memory and is empty whenever the object may sleep.
- `wrangler` is a development dependency and goes through the dependency rule.
  If its install needs scripts, say so in the report.
- Touches only `relay/`.

Files:

- `relay/package.json`: private, exact pins, scripts `dev` (`wrangler dev`), `typecheck`, `test` (`node --test src/*.test.ts`), `build` (`wrangler deploy --dry-run --outdir dist`).
- `relay/.npmrc`: `ignore-scripts=true`, `min-release-age=14`, `save-exact=true`.
- `relay/wrangler.jsonc`: one Durable Object class, no storage binding, no logging of requests.
- `relay/tsconfig.json`: strict, as `web/tsconfig.json`.
- `relay/src/room.ts`: the `Room` class, and the constants `PENDING = 8`, `BYTES = 1_000_000`, `RATE = 120`, `SLOW = 10_000`, `WAIT = 90`, `MOST = 590`, `GRACE = 10`.
- `relay/src/worker.ts`: `fetch` routes `/r/<token>/host` (socket upgrade) and `/r/<token>/*` to the room's Durable Object, which wraps `Room`.
- `relay/src/token.ts`: `token(secret): Promise<string>`.
- `relay/smoke.sh`: against `wrangler dev`, a node one-liner as the fake tab and the `curl` calls.

Seam, replacing the sketch under Seams where they differ:

```ts
// relay/src/room.ts
export interface Socket { send(text: string): void; close(code: number, why: string): void }
export interface Clock { now(): number; after(ms: number, run: () => void): () => void }   // returns a cancel
export interface Call { method: string; path: string; query: string; body: string; bytes: number }
export interface Answer { status: number; type: string; body: string }
export class Room {
  constructor(clock: Clock, id: () => string);
  host(socket: Socket, secret: string, token: string): Promise<boolean>;   // false = refused
  call(call: Call): Promise<Answer>;
  message(text: string): void;       // an answer frame from the tab
  gone(socket: Socket): void;        // the host socket closed
}
```

Tests first, `room.test.ts`, each name a full sentence, a fake clock, no real timer:

- a call reaches the host socket as `{ id, method, path, query, body }`, and the answer with that id resolves it.
- two calls at once resolve to their own answers.
- with no host a call answers 503 at once.
- when the host goes mid-call every pending call answers 503.
- a silent host gives 504 after 10 s on a call that is not a wait.
- a wait with no `for` answers 204 at 100 s (90 plus 10).
- a wait with `for=20` answers 204 at 30 s.
- a wait with `for=580` answers 204 at 590 s.
- a wait with `for=5000` is held as 590 and answers 204 at 600 s.
- a wait with `for=abc` or `for=-1` is held as the default.
- the tab's own answer before the deadline wins, and the timer is cancelled.
- a second wait answers the first with 409 and the take-over line, and is itself held.
- a wrong secret makes `host` return false and calls still answer 503.
- a second host with the right secret replaces the first, which is closed with `replaced`.
- `gone` from a socket that was already replaced changes nothing.
- the ninth pending call answers 429.
- a body of 1,000,001 bytes answers 413, and one of 1,000,000 bytes passes, with a two-byte character in the fixture.
- call 121 inside a minute answers 429, and the count starts again a minute later.
- an answer frame with an unknown id is dropped.
- an answer frame that is not json, or lacks a status, is dropped and the call runs to its deadline.
- after every case the pending map is empty and no timer is left.
- `token.test.ts`: one fixed vector, the same one `web/src/token.test.ts` uses in phase 5.

Accept:

- [ ] Every `room.test.ts` case passes with no real timer.
- [ ] `smoke.sh` passes against `wrangler dev`: host, a call answered, 503 with no host, 204 on a silent wait with `for=3`.
- [ ] One held wait of 590 s on `localhost` under `wrangler dev` answers 204 at 600 s.
- [ ] `wrangler deploy --dry-run` builds, with no account.
- [ ] `grep -n "storage\|console\." relay/src` shows no storage call and no log of request data.
- [ ] No CORS header on any answer.
- [ ] The report lists what was not run because it needs a deployed Worker.
- [ ] Outcome: ten of ten held waits answer on time under `wrangler dev`, and nothing is written to any storage.
- [ ] `git status` shows only `relay/`.

Out of scope: MCP, sealing, a relay address setting, deploying, a second agent's cursor, any knowledge of the document.

Review:

- Style: no `try`/`catch` outside the platform wrappers, no thrown `Fault`, no `else`, no `let`, no default export, no `any` or widening assertion, no module mock, no atom outside `atoms.ts`, no stored copy of derived state, no one-sided border, no weight change on hover.
  Count each with `grep` and report the counts.
- Dependencies: every package added in this phase has a socket.dev entry in the spec's "safety" field, an exact pinned version at least 14 days old, a name matching its official repository, and a lockfile entry.
  Scripts were off at install, or the reason is in the report.
  Ask of each one whether the phase could do without it.
- Invariants: nothing outlives a request except the host socket and the pending map.
  Pending entries are removed on answer, timeout, take-over and host loss.
  Every timer is cancelled on every exit path.
  The secret is never stored, never echoed and never in a URL.
  At most one wait is pending per room.
- Re-measure: lines in `relay/src` (target under 200, the prototype is 67), test count, the `--dry-run` bundle size, and one held wait of 100 s by hand.
- Sibling sweep: every exit path of `call` clears its timer.
  Every error answer has a plain one-line body and no stack.
  Every place a token or URL could reach a log.
  Every size check counts bytes.
- By hand: run `smoke.sh`, then kill the fake tab mid-wait and see 503.
- Say in the review what still waits on a deployed Worker, so spike 4 starts from it.

## Phase 5: connect

Paste one line, the agent answers comments and rewrites the document, and every rewrite can be reviewed.

Brief:

- Several files (spec, Files and tabs, Agent contract).
  - `route.ts` reads `?file=<name>`, and a missing name is fine only with one file.
  - `GET /files` is the sixth call, and the room root ends with the same list.
  - `PUT /doc?file=<new name>` adds a file, 201.
  - Every event in a `wait` answer carries the file's name.
  - `agent.txt` gets the two lines.
  - `relay/` is not touched: it forwards the path and query as they are.
- Read the spec's Agent interface, the instructions draft, Versions (agent rewrites, liveness) and Evidence for the wait loop.
- One agent per room, one cursor, five calls, no more.
- `serve` is pure: a request and a doc in, a doc and an answer out.
  A `wait` with nothing fresh returns `answer: null` and is held as a `Wait`, and `flush` answers held waits after every change.
- The cursor moves only on `?ack=`, and a plain `/wait` returns unacked events again.
- Bodies in are plain text, answers are json except `GET /doc` and the room root.
- No write on `GET`, ever, except the cursor on `?ack=`.
- Serving `GET /doc` sets `served` to the head text.
  `PUT /doc` is `put` with `served` as the base: merged, or 409 and one line when the same lines changed.
  `?base=<n>` is accepted and used only when `served` is empty.
- A reply equal to the thread's last entry by the same author answers 200 with that id and adds nothing.
- `wait` takes `?for=<seconds>`, default 90, at most 590, and `agent.txt` tells the agent to raise it where its shell allows.
- Every agent version raises the banner: blocks changed, Show changes, Keep, Revert.
  The diff comes from `diff.ts` of phase 2.
  Glow is decoration and may be left out.
- Liveness has three states, and `AWAY` is spike 15's number, 150 s without it.
- The connection is the transition list in the spec, built with `machine` unless spike 2 chose another shape.
- The prompt line and `agent.txt` take their wording from spikes 7, 11 and 14 where those exist.
- The panel says: "anyone with this link can edit the document and talk to your agent", and that text passes through the relay unstored.
- The app with Connect never pressed makes no network request.
- Jotai's gzip is reported against what is left of the first-load budget, and `Connect`, `Banner` and the link code load lazily on the first press of Connect.

Files:

- `web/src/machine.ts`: `machine` only, `never` already lives in `wire.ts`.
- `web/src/token.ts`: `fresh(): string` (32 random bytes, base64url) and `token(secret)`.
- `web/src/pipe.ts`: `dial`, the only code that opens a socket.
- `web/src/link.ts`: `Link`, `Signal`, `Cmd`, `step`, and `run` (dial, prove, timer, hang up).
- `web/src/route.ts`: `route(req): Call | Fault`, the request parser.
- `web/src/serve.ts`: `serve`, `flush`, and `alive(doc, waits, now): "listening" | "working" | "away"`.
- `web/src/agent.txt`: the instructions with `{room}`, `{name}`, `{version}`, `{open}`, the trust lines included.
  Also emitted to the site root as `agent.txt`.
- `web/src/atoms.ts`: created here, with Jotai added as a dependency after its safety check.
  It holds `doc`, the derived `text`, `store`, `versions`, and `link`.
  The session state moves out of `App.tsx`, because a relay request changes it from outside any component.
- `web/src/Connect.tsx`: the one-line prompt, copy, "new link", the three states, the two notices.
- `web/src/connect.css`.
- `web/src/App.tsx`: wires `link` to `act`.
  `Banner.tsx` exists since phase 3b and is reused.

Calls, as `route` maps them:

- `GET /`: `agent.txt` filled, 200 text.
- `GET /doc`: `serve`, then `read(doc, false)`, 200 text.
- `GET /doc?comments=1`: `serve`, then `read(doc, true)`, 200 text.
- `PUT /doc`: `put` with the served base, 200 `{ "version": n, "merged": true or false }`, or 409.
- `POST /threads/<id>`: `add` with `re`, 200 `{ "id": … }`.
- `GET /wait`: `ack` if `?ack=`, then `fresh`, 200 `{ events, next }`, or held, or 204.
- anything else: 404, or 405 for a known path with the wrong method.

Tests first:

- [ ] Table: `?file=` for a known name, an unknown name (404 with the list hint), a name with a slash, a name with `%20`, no name with one file, no name with two files (400 listing both).
- [ ] `PUT /doc?file=new.md` on a session of 20 files is 409 and adds nothing.
- [ ] A `wait` answer after edits to two files names each event's file.
- [ ] A reply by thread id lands in the right file with no `file` given.
- `link.test.ts`: one case per transition of the connection, backoff 1, 2, 4 … capped at 30 s with jitter passed in, no real timer.
- `route.test.ts`: each call above, plus a `for` that is not a number, a `base` that is not a number, an empty body on a write, an unknown path, and the cut calls (`GET /threads`, `POST /threads?line=3`) answering 404.
- `serve.test.ts`, against docs built with `apply`:
  - the room root contains the room URL, the name, the version and the open count.
  - `GET /doc` sets `served` to the head text.
  - `PUT /doc` makes a version by the agent and a `write` event with ranges.
  - `PUT /doc` after the person edited other lines answers 200 with `merged` true and both edits in the tip.
  - `PUT /doc` after the person edited the same line answers 409 with one line and changes nothing.
  - `PUT /doc` with the text unchanged answers 200 and makes no version.
  - the same reply sent twice appears once, and both answers carry the same id.
  - a wait with `for=20` is held until 20 s, then answered 204 by `flush`.
  - a reply lands in the thread and the answer carries its id.
  - `wait` with fresh events answers at once with a `next` that acks the last `seq`.
  - `wait` with nothing is held, and `flush` after an `add` answers it.
  - a held wait past `until` is answered 204 by `flush`.
  - plain `wait` twice returns the same events, `wait?ack=` then returns only newer ones.
  - an event made while a reply is being applied is in the next `wait`.
  - the agent's own events are never returned to it.
  - an event carries no thread list.
  - after an ack, the record holds no event at or below the cursor.
  - no `GET` changes the doc except `seen`, `sent` and `served`, checked for every `GET` call.
  - a returned `Fault` becomes its status and one line, and nothing in `serve` throws for a bad request.
  - `alive` is listening with a held wait, working after a delivery with none held, away once `AWAY` has passed.
- `token.test.ts`: the fixed vector from `relay/src/token.test.ts`.

Accept:

- [ ] With two files open, a live agent given only the prompt fetches the right file by name in 5 of 5 runs (spike 7's harness, not measured yet).
- [ ] An agent write to the background file shows the mark on its tab, and opening it shows the banner.
- [ ] `curl <room URL>` prints the instructions with the URL, the name, the version and the open thread count filled in.
- [ ] Paste the one-line prompt into Claude Code and into Codex CLI: a comment in the tab gets a reply in its thread with no further typing in the terminal.
- [ ] A comment made while the agent is replying is in the very next answer.
- [ ] Silence gives an empty 204 at the length the agent asked for, 90 s by default.
- [ ] The same reply sent twice appears once.
- [ ] The background loop from `agent.txt` exits on the first comment.
- [ ] An agent left alone for an hour of silence is still looping (a recorded run, kept beside the spike reports).
- [ ] `PUT /doc` makes a version by the agent, the banner appears, Show changes shows a removed sentence as removed, Revert brings back the last human text, Keep dismisses.
- [ ] A person's edit on other lines during the agent's rewrite: both edits are in the tip.
- [ ] A person's edit on the same line: the agent's `PUT` gets 409, and the person's text is still on screen.
- [ ] A `PUT` while the editor is open keeps the caret in its block.
- [ ] A person's edit shows up in `wait` as a `write` event.
- [ ] The panel shows listening, working and away at the right moments, and each thread shows sent, received, replied.
- [ ] Tab closed: every call gets 503, and the same calls work once the tab is back.
- [ ] "New link": the old token gets 503 from then on.
- [ ] With Connect never pressed, the app makes no network request.
- [ ] First load is still inside the budget, with Jotai's 6.4 kB counted.
- [ ] Outcome: in spike 12's test 4 of 5 people spot the deletion with the banner, in spike 11's trials 0 of 10 human edits are silently overwritten, and in spike 14's 0 of 10 agents obey the hostile comment.

Out of scope: MCP, a second agent, new comments by the agent, archive, checkpoint and version calls, sealing, sharing, a relay address setting.

Review:

- Style: no `try`/`catch` outside the platform wrappers, no thrown `Fault`, no `else`, no `let`, no default export, no `any` or widening assertion, no module mock, no atom outside `atoms.ts`, no stored copy of derived state, no one-sided border, no weight change on hover.
  Count each with `grep` and report the counts.
- Dependencies: every package added in this phase has a socket.dev entry in the spec's "safety" field, an exact pinned version at least 14 days old, a name matching its official repository, and a lockfile entry.
  Scripts were off at install, or the reason is in the report.
  Ask of each one whether the phase could do without it.
- Invariants: `serve`, `flush`, `route`, `alive` and `step` are pure.
  Only `pipe.ts` opens a socket.
  The cursor moves only on ack.
  No `GET` path reaches `apply` with anything but `ack`.
  The secret never leaves the tab except on the host socket, and the prompt carries the token, never the secret.
  An agent version above `kept` always shows the banner.
- Re-measure: first load gzip, lines in `web/src`, test counts per file, and rerun spike 7's fake-relay trial on the real app for five runs.
- Sibling sweep: every answer path sets a status and a type.
  Every held wait is released on answer, timeout, "new link" and socket loss.
  Every string from a request that reaches the page is text, not HTML.
  Every place the token is shown, logged or stored.
  Every write by the agent goes through `merge`.
- By hand: the full loop with a real agent, then close the tab mid-wait and reopen it.
  Then edit a line while the agent rewrites, and read what the agent does with the 409.

## Phase 6: take it with you

Two small parts.

### 6a: bundle (wave C)

Brief:

- The bundle is the whole session: every file with its versions and threads, minus `secret`.
  The spare record holds the last closed file (phase 3c).
- The bundle is the session record without `secret`, as `<name>.bundle.json`.
- Import goes through `record` from `parse.ts`, which already rejects a bad shape.
- Loss guards live here too, because the document exists only in this browser.
- Runs after phase 3, not beside it.
- This phase builds the service worker, which phase 1 did not.
- The spare slot is one whole record under its own key, written once on replace.
  That one write may take 50 to 250 ms at 10 MB (measured, headless), which is fine once per replace and not per keystroke.
- Owns: `bundle.ts`, `public/sw.js` and their tests.
  Changes: `Menu.tsx`, `db.ts`, `main.tsx` (registers the worker), `App.tsx` (bundle drop, the notices).

Files:

- `web/src/bundle.ts`: `pack(doc): string`, `unpack(text): Doc | Fault`.
- `web/public/sw.js`: cache first for the built files, hand-written, no manifest.
- `web/src/Menu.tsx`: "Download bundle", a dropped `.bundle.json` is imported, the notice "not exported since last change", and "bring back the previous document".
  A download or a bundle sets `saved` to `seq`.
- `web/src/db.ts`: `spare(): Promise<Doc | Fault | null>` and `swap(doc): Promise<Fault | null>`, which moves the current record to the spare slot before writing the new one.
  `navigator.storage.persist()` is called on the first save, and its answer is shown if it is false.

Tests first, `bundle.test.ts`:

- `unpack(pack(doc))` equals `doc` without `secret`.
- a bundle with `v: 2`, a truncated file, and a non-json file each return a `Fault(400)` with a plain message.
- `db.test.ts`: `swap` then `spare` returns the earlier document, and a second `swap` replaces the spare.

Accept:

- [ ] Export, clear the site data, import: text, threads and every version are back.
- [ ] A bundle with a newer `v` is refused with a plain message.
- [ ] The exported file contains no secret and no token.
- [ ] With the network off after one load, the app opens and works.
- [ ] After any change the notice shows, and it clears on a download.
- [ ] Replace the document by mistake, press "bring back the previous document": it is back, versions and threads included.
- [ ] Outcome: ten of ten export, clear, import rounds bring back every version and thread.

### 6b: agent saves (wave E)

- No code if phase 5 holds: check that an agent following `agent.txt` saves the document and the threads to `~/Downloads` with `curl -o`.
- Accept: [ ] one recorded run where the person asks in a comment and both files exist.

Review, both parts:

- Style: no `try`/`catch` outside the platform wrappers, no thrown `Fault`, no `else`, no `let`, no default export, no `any` or widening assertion, no module mock, no atom outside `atoms.ts`, no stored copy of derived state, no one-sided border, no weight change on hover.
  Count each with `grep` and report the counts.
- Dependencies: every package added in this phase has a socket.dev entry in the spec's "safety" field, an exact pinned version at least 14 days old, a name matching its official repository, and a lockfile entry.
  Scripts were off at install, or the reason is in the report.
  Ask of each one whether the phase could do without it.
- Invariants: nothing secret in a bundle, import never bypasses `record`.
- Re-measure: first load gzip, bundle size for the spike 6 record.
- Sibling sweep: every other place a file is read from the person (paste, drop) goes through a size cap and a parse.

## Phase 3b: copy-out loop

For people whose AI is a chat app with no shell: review with no relay at all.
In v1, built after phase 3 and before phase 5.

Brief:

- No network, no relay, no agent protocol: the clipboard is the transport.
- Measured in the transport lab (`research/web-lab/transport/copy.ts`, 52 lines, build and parse are 26): one model with no tools parsed 5 of 5.
  That prototype is a fair starting shape for `out` and `back`.
- "Copy for chat" puts one prompt on the clipboard: the fixed instruction and the document with open comments inline as `<!-- [id] … -->`.
  It also sets `served` to the copied text, the base of the next merge.
- The answer shape asked for: one `~~~~markdown v<n>` block with the whole document, then one `[id] answer` line per comment.
- Pasting the answer onto the page applies the block as a `put` by `ai` with `served` as the base, the same merge and 409 as phase 5, and files each `[id]` line as a reply.
- A paste event needs no clipboard permission (assumed, check it in three browsers).
- This phase creates the banner and diff view for an AI version, and phase 5 reuses them.
- Runs after phase 3.
- Owns: `copy.ts`, `Copy.tsx`, `Banner.tsx` and their tests.
  Changes: `App.tsx` (mounts both, the paste handler).

Files:

- `web/src/copy.ts`: `out(doc): string` (the prompt) and `back(text): { text: string; n: number; replies: { id: string; text: string }[] } | Fault`, both pure.
- `web/src/Copy.tsx`: the copy button and the paste target.
- `web/src/Banner.tsx`: blocks changed, Show changes (the diff of phase 2), Keep, Revert, for any version by an AI above `kept`.

Tests first, `copy.test.ts`:

- `out` contains the text, each open thread at its line with its id, and no archived thread.
- `back` reads the five recorded answers in `research/web-lab/transport/out/` as literals: the document, the base number, both replies.
- `back` keeps an inner code fence inside the document block.
- `back` returns a `Fault(400)` with a plain line for an answer with no block, and for text after the shape it ignores nothing silently.
- a paste after the person edited other lines merges, and after the same line returns `Fault(409)` and changes nothing.
- a reply for an unknown id is reported, the rest is applied.

Accept:

- [ ] Copy, paste into a chat app, paste the answer back: a new version with the banner and diff, and each answer in its thread.
- [ ] Threads stay on their blocks after the paste.
- [ ] A stale paste merges or says so in one plain line, and never silently drops the person's edit.
- [ ] Nothing is requested from the network.
- [ ] Outcome: 8 of 10 rounds in each of two chat apps give a clean version with no hand cleanup (spike 13).

Out of scope: any relay, MCP, a long document split across rounds.

Review:

- Style: no `try`/`catch` outside the platform wrappers, no thrown `Fault`, no `else`, no `let`, no default export, no `any` or widening assertion, no module mock, no atom outside `atoms.ts`, no stored copy of derived state, no one-sided border, no weight change on hover.
  Count each with `grep` and report the counts.
- Dependencies: every package added in this phase has a socket.dev entry in the spec's "safety" field, an exact pinned version at least 14 days old, a name matching its official repository, and a lockfile entry.
  Scripts were off at install, or the reason is in the report.
  Ask of each one whether the phase could do without it.
- Invariants: `out` and `back` are pure, and nothing here opens a connection.
  A paste goes through `apply`, never around it.
- Re-measure: first load gzip, and five rounds by hand in one chat app.
- Sibling sweep: every other paste path (the first paste, a dropped file) goes through the same size cap.
  Every place pasted text reaches the DOM is text, not HTML.

## Phase 3c: files and tabs

Wave C, after 3b and before 6a.
The model is already there from phase 2, so this phase is the surface.

Brief:

- Read the spec's "Files and tabs" and `.github/specs/web-design.md`, "Tabs" and "Marks".
- The session already holds `docs` and `front`.
  This phase lets it hold more than one.
- Nothing here talks to the relay.
  The agent's `?file=` is phase 5.

Files:

- `web/src/links.ts` (new, pure): `resolve(from, href)`, `slug(text)`, `unique(names, name)`.
- `web/src/Tabs.tsx`, `tabs.css` (new): the strip, the mark, the Add chip.
- `web/src/render.ts`: the `link` option, `data-file`, `data-hash`, `data-slug`, the plain span for a miss.
- `web/src/apply.ts`: the ops `open`, `close`, `rename`, `front`, and `news` counted for agent ops on a file not in front.
- `web/src/App.tsx`: open adds, the picker takes many, a drop takes many files or a folder, the link click, the two keys, the window title.
- `web/src/Menu.tsx`: Rename, Close file, "Bring back".
- `web/src/keys.ts`: `[`, `]`, `1` to `9`.
- `web/src/db.ts`: the spare record holds the last closed file.

Tests first:

- [x] Table: `resolve` for `other.md`, `./other.md`, `dir/other.md`, `../a.md` from `dir/b.md`, `other.md#h`, `#h`, `%20` in a name, a link with a scheme, a link starting with `/`, a link above the root.
- [x] Table: `slug` for plain words, punctuation, a repeat, an empty heading, non-Latin letters.
- [x] Table: `unique` gives `plan-2.md`, then `plan-3.md`, and keeps the directory.
- [x] `render` with a link function: a match carries `data-file`, a miss is a span and holds no `href`.
- [x] The attack fixture still leaves nothing live with the link option on.
- [x] `apply` `open` past 20 files is a Fault and changes nothing.
- [x] `apply` `rename` to a taken name is a Fault.
- [x] `apply` `close` removes the file's versions and its events stay deliverable with the old name.
- [x] An agent `put` on a background file raises its `news` by one, on the front file by none.
- [x] `front` sets `news` to 0.
- [x] Property, seeded: after any run of `open`, `close`, `rename`, names are unique and `front` names a file or the session is empty.
- [x] `save` then `load` gives back two files with their versions apart (fake IndexedDB).

Accept:

- [x] Dropping a folder of 5 markdown files shows 5 tabs, in a real browser.
- [x] A click on `[x](other.md#usage)` brings `other.md` to the front and the heading into view.
- [x] A link to a file not in the session is muted text and cannot be clicked.
- [x] With one file there is no strip, and the page looks as before.
- [x] 20 tabs at 360 px wide: the strip scrolls, the page does not, the front tab is in view.
- [x] The mark appears without moving any tab, measured: the tab's box is the same before and after.
- [x] Reduced motion: the mark appears with no fade.
- [x] No one-sided border, no weight change on hover, in `tabs.css`.
- [ ] Switching between two 200 kB files takes under 100 ms (assumed target, measure and report).
- [ ] The strip, `links.ts` and the ops add at most 2 kB gzip to the first load (assumed target, report the figure).
- [ ] Outcome: 3 of 3 people shown a session with a mark on a background tab open that tab without being told (the owner runs it).

Out of scope: reorder, an overflow menu, images between files, printing every file, the agent's `?file=`.

Review:

- Read as the reviewer of phase 2: is the session still changed only through `apply`?
- Sibling sweep: every place that used "the document" and now means "the file in front" (`save`, `print`, the title, the banner, the copy-out loop).

## Live blocks (unscheduled, not in v1)

- Source: `research/web-lab/blocks/REPORT.md`, measured in headless Chromium only.
  The design is in the spec, "Live blocks, after v1".
- Nothing here is built in v1, and none of it is decided (spec, open questions 12 to 18).
- What v1 does so it stays possible, and no more:
  - `render` takes a `views` map from a fence's info string to a function that returns the block's html.
    v1 passes none, so a fenced block renders as code.
  - The editor seam treats a fenced block as one opaque block of source lines, info string whole.
  - The stored form stays plain markdown with fences.
- What v1 must not do for it: no frame, no script from a document, no change to the content security policy, no new call.

### Phase "blocks": tier 0 and tier 1 (after v1, unscheduled)

- Scope: link-upgrade embeds, `chart` and `live` fences, agent-fed blocks by `id`.
- Proposals inside it, each the owner's call: `PUT /blocks/<id>`, and pushes to one block inside 60 seconds amend the tip.
- Starting shape: `research/web-lab/blocks/blocks.ts` (172 lines, measured), which has no consent step and fetches on load.
- Needs before it starts: the consent step, the `live` policy choice (`connect-src` widened or a sealed fetch frame), a `View` that receives the whole info string.
- Go only if all hold:
  - [ ] Agents: at least 95% valid blocks over 30 documents from at least 3 agent CLIs, with only the two-line instruction (lab: 42 of 42 blocks, both syntaxes, over 14 documents and 3 models).
  - [ ] Size: at most 4 kB gzip added (lab: 3.1 kB with tier 2 included).
  - [ ] Speed: 20 charts mount in under 5 ms (lab: 0.6 ms).
  - [ ] Editor: `research/web-lab/blocks/fix/fixture.md` saves byte-identical through the chosen editor (not measured).
- Also unmeasured: a real PDF with charts, the return path of a sleeping tab, Firefox and Safari.

### Phase "scripts": tier 2 (its own phase, gated)

- Scope: `html live` in a sealed frame, `use=<id>` as its only input.
- The setup is fixed by the spec: `sandbox="allow-scripts"`, the frame policy as a header on `/frame.html`, `frame-src 'self'` on the page, the prelude that deletes `RTCPeerConnection`, height by message.
- Go only if all hold:
  - [ ] The attack fixtures (`fix/attack.md`, `fix/static.md`, `fix/loop.md`) show 0 requests and 0 packets at the other origin in Chromium, Firefox and Safari (lab: 0 in Chromium only).
  - [ ] 20 script blocks are ready in under 150 ms (lab: 92 ms).
  - [ ] A reload with no network still shows script blocks (not measured).
  - [ ] In real sessions, people ask at least 3 times for something tier 1 cannot do.
- Known weak points the phase must carry, not hide: WebRTC stopped only by a denylist, a looping block stalls its siblings (heartbeat not built), fake prompts inside the box.
- Never: MDX, a proxy on the relay, an expression language.

## After v1

Each gets its own spec pass first.

- Calls for archive, checkpoint and versions.
- MCP for chat apps: one fixed URL with a `join(room)` tool, tried only after the HTTP path is proven.
- Share with a person, with frames sealed between browsers.
- A relay address setting, so anyone can run the Worker themselves.
- The operator-runs-nothing transport, behind `pipe`.
- Site and relay deploys in CI.
- Live blocks: the "blocks" phase, then "scripts" if its gate passes (above).
- Only on a real complaint: a PDF library, read-only tokens, a sealing helper for the agent path, co-typing.

## Log

One entry per phase, added by the orchestrator: date, phase, commit, first load gzip, test count, note.

- 2026-11-15, phase 1
  - commit: not yet
  - first load gzip: 53,192 bytes, `markdown-it` about 43.8 kB of it
  - tests: 57
  - lines: 565 in `web/src`, before the fixes
  - note: built, reviewed, fixes in progress
- 2026-11-15, phase 1
  - commit: `46734c7`
  - first load gzip: 53.5 kB
  - tests: 75
  - note: committed after two review passes
- 2026-11-16, phase 1 fix
  - commit: `840d6f3`
  - tests: 76
  - note: raster `data:` images show without asking, as the spec says
- 2026-11-16, phase 4
  - commit: `c57f4a8`
  - bundle gzip: 2.73 KiB
  - tests: 43, smoke 18 of 18 on local `wrangler dev`
  - lines: 260 in `relay/src` without tests, over the 200 target
  - note: built by Opus, reviewed by Fable, three must-fixes applied; not deployed, spike 4 open
- 2026-11-16, phase 2
  - commit: `0b5876b`
  - first load gzip: 56.9 kB, editor chunk 97.8 kB (`gzip -c`)
  - tests: 191
  - lines: 2,174 in `web/src` without tests
  - note: CodeMirror live preview behind `editor.ts`, owner has not confirmed the pick; review found three data-loss bugs (two tabs, debounce, CRLF), all fixed; first load box of 40 kB not met; change glow not built; Chromium only
- 2026-11-16, phase 3
  - commit: this one
  - first load gzip: 63.2 kB, editor chunk 97.8 kB (`gzip -c`)
  - tests: 295
  - note: threads in the read view; review found four faults (no text selection, dead keys in a card, silent draft loss, a confident wrong anchor on repeated lines), all fixed; placing 100 threads went from 268 ms a call to 0.1 ms after the first; `fresh(all, agent)` takes the agent's name, a change to the seam; agent glow unseen until phase 5; Chromium only
- 2026-11-18, phase 3c
  - commit: `59863c1`
  - first load gzip: 66,951 bytes, editor chunk 97,833 bytes (`gzip -c`)
  - tests: 406 as built, 450 after the fixes
  - lines: `App.tsx` 353, split into `route.ts`, `session.ts`, `files.ts`, `listen.ts`, `Help.tsx`, `Note.tsx`
  - note: files and tabs, built by Opus, reviewed by Fable
  - review must-fixes, all fixed: M1 every file drop threw in Chromium, M2 a failed load wiped the store, M3 a key right after a switch acted on the previous file
  - Codex B1 to B6 fixed in the same pass
  - open boxes: switch under 100 ms (reviewer 92 ms, builder about 158 ms on a busy machine), first load grew 3.75 kB against 2 kB, the 3 of 3 people test
  - not built: the glow when a changed file comes to the front
  - Chromium only, no Firefox or Safari
- 2026-11-18, design pass and new document
  - commit: `3cbc2ae`
  - first load gzip: 67,277 bytes, editor chunk 97,979 bytes, CSS 4,718 bytes (`gzip -c`)
  - tests: 469
  - note: design audit items 1 to 30 and the wording pass applied, built by Opus; not reviewed yet
  - Inter is not bundled, the system font stays
  - new empty document from the empty screen, the tab strip, the menu and the `n` key; an untitled file follows its first heading until renamed
  - measured: 0 px shift on Edit and Done, title moves 116 px on entering edit (was 181), the three low text pairs now pass 4.5 to 1
  - still open: the comment card merges with the highlighted paragraph, fonts unseen on a Mac, Chromium only
