# Web: mdtation in a browser tab

Status: draft, nothing built.
Plan: `.github/plans/web-DRAFT.md`.

## Why

- The TUI covers reading and commenting in a terminal.
- A browser adds what a terminal cannot: a rendered page, a margin of threads, source editing, print to PDF, a link to send to a person.
- The agent side must not change: same verbs, same store, same `watch` and `--since`.

## The one idea

- The markdown file on disk and `~/.mdtation` stay the truth.
- The web app is a second viewer of that truth, next to the TUI.
- A small local bridge (`mdtation <file> serve`) connects the tab to the disk.
- The agent keeps using the CLI on the same file, so its contract is unchanged by construction.
- Everything remote (hosted site, relay, people) is the same protocol with the truth held somewhere else, and comes later.

## User flow

v1, local:

1. The agent (or you) runs `mdtation plan.md serve`.
   It prints a `http://127.0.0.1:<port>/#<token>` link and opens the browser.
2. The tab shows the rendered document, threads in the margin.
3. Click a line or select text, type a comment.
4. The agent, running `mdtation plan.md watch --until quit`, gets it at once.
5. The agent replies with `add --re <id>` or rewrites the file.
   Both show in the tab with no reload, changed lines glow.
6. Toggle to source, edit, the file on disk follows.
7. Press checkpoint, name it.
   Later, open it, compare, restore.
8. Press PDF, the print dialog opens on a clean page.
9. Close the tab, `watch --until quit` returns.

Later, hosted:

1. Open the site, paste or open a document, it lives in the browser.
2. Press connect, copy one line: `mdtation join <link>`.
3. The agent runs it, gets a local mirror file, and uses the normal verbs on it.
4. Press share, send the link to a person, they comment in their own tab.

## Architecture

```
v1 (one machine)

  agent ── mdtation plan.md add / list / watch ──┐
  agent ── edits plan.md with its own tools ─────┤
                                                 ▼
                              plan.md  +  ~/.mdtation/comments/<key>.json
                                          ~/.mdtation/comments/<key>.events.jsonl
                                          ~/.mdtation/checks/<key>/<at>.md
                                                 ▲
                    mdtation plan.md serve  (bridge, node:http, 127.0.0.1)
                      GET  /         the built web app
                      GET  /state    { text, file }
                      GET  /stream   a new state on every change
                      POST /op       one verb, run through run()
                                                 ▲
                              browser tab (Preact, Jotai, src/core)

later (hosted site, relay)

  tab A (host, doc in IndexedDB) ══ relay (encrypted frames) ══ tab B (guest, a person)
                                          ║
                                    mdtation join <link>  (guest, mirrors to a local file + store)
                                          ▲
                                  agent uses the normal CLI on the mirror
```

Packages:

- `src/core`: shared, pure, imported by both.
- `src/serve.ts`: the bridge, part of the `mdtation` CLI.
- `web/`: the app, a private package like `site/`, not a workspace.
  The root stays a single npm package with its own lockfile.
  `web/` imports `../src/core/*.ts` by relative path.

A comment, v1:

1. Tab posts `{ verb: "add", rest: ["text"], args: { line, human, quote } }` to `/op`.
2. Bridge calls `run(file, "add", …)`, the same function `bin.ts` calls.
3. `run` saves the json and appends a `comment` event.
4. The agent's `watch` prints it.
   The bridge's own `follow` sees the json change and pushes a new state down `/stream`.
5. The tab re-derives threads from the new state.
   No optimistic write, the round trip is local and fast.

A rewrite, v1:

1. The agent writes `plan.md`.
2. The bridge's directory watch fires, it re-reads the file, content equality decides.
3. New state down `/stream`.
4. The tab runs `CommentStore.rebase(doc)`, the same `track` matcher as the TUI, and glows changed lines.
5. A rewrite from the tab's editor is the reverse: `{ verb: "write", text }`, the bridge writes atomically, the TUI and the agent see a normal file change.

## Agent contract

- Unchanged: the CLI on the file path.
  `mdtation skill` stays the discovery line.
- One new line for the skill: "`mdtation <file> serve` opens the browser viewer for the human."
- Verbs as today: `list`, `read`, `add`, `edit`, `mark`, `archive`, `restore`, `prune`, `clear`, `status`, `watch`, `print`.
- New verbs: `serve`, later `mcp`, later `join`.
- The tab appends `open` when its stream connects and `quit` when the last tab closes, as the human, so `watch --until open` and `--until quit` behave as with the TUI.
- `--since` stays what it is: `last`, a mark name, or an ISO date, compared to `at` in ms.
  There is no event id today, the cursor is the event's `at`.

MCP, 1:1 with the verbs (`mdtation mcp`, stdio, later phase):

| tool | calls | notes |
|---|---|---|
| `read` | `run(file, "read", [], { json })` | text plus inline comments |
| `list` | `run(file, "list", [], { json, since, archived })` | |
| `add` | `run(file, "add", [text], { line, re })` | |
| `edit` | `run(file, "edit", [id, text])` | |
| `mark` | `run(file, "mark", [name])` | |
| `archive`, `restore` | `run(file, verb, ids)` | |
| `status` | `run(file, "status")` | |
| `watch` | `watching(file, who, { json, since, until: "comment" })` | a tool call cannot block forever, so it returns the first batch, or nothing after a timeout, plus `next` to pass as `since` |

- Every tool takes `file` (absolute path) and optional `author`.
- Not exposed: `clear`, `prune`, `print`, `serve`.
- One line to connect: `claude mcp add mdtation -- mdtation mcp` (or the same command in any MCP config).
- An agent with a shell needs none of this, the CLI is shorter.

## Storage

| what | v1 (bridge) | later (hosted tab) |
|---|---|---|
| document | the file on disk | IndexedDB, one record per doc |
| comments, marks, `base` | `~/.mdtation/comments/<key>.json`, the existing `File` shape | the same `File` json in IndexedDB |
| events | `<key>.events.jsonl` | the same `Event` objects in IndexedDB |
| checkpoints | `~/.mdtation/checks/<key>/<at>.md` plus a named mark | text in IndexedDB plus a named mark |
| view prefs | `localStorage` (`atomWithStorage`) | same |

- A checkpoint is a named mark with the text saved beside it.
  So `list --since <name>` already means "comments since that checkpoint".
- A `join` mirror writes the hosted doc into a local file and a normal `~/.mdtation` store, so both columns meet on disk.
- No File System Access API: Chromium only, and the bridge already gives real files.
- No OPFS: nothing here is big.

## What `src/core` gives the browser as is

Read in code, all free of node imports:

- `document.ts`, `comment.ts`, `comments.ts`, `track.ts`, `crumb.ts`, `read.ts`, `outline.ts`, `fuzzy.ts`, `front.ts`, `edit.ts`.

Node only, stay on the bridge side:

- `store.ts` (fs, os, path), `watch.ts` (fs), `prefs.ts`, `config.ts`, `theme.ts` (reads env at import), `verbs.ts` (fs, env).
- `report.ts` imports `basename` from `node:path`, the web does not need it.

Terminal only, not reused:

- `renderer.ts`, `ansi.ts`, `sgr.ts`, `viewport.ts`, `caret.ts`, `table.ts`, `unicode.ts`, `src/ui/`.

Core changes needed, both small:

- `Args.quote` so `add` can carry a selection (the TUI passes it to `create` directly today).
- `events(file, since)` reused by the bridge unchanged.

## State model

Machines are plain reducers over discriminated unions, one pure file each, tested directly.
No XState.
Jotai holds the state and derives the rest.

```ts
// link.ts: the connection
type Link =
  | { at: "idle" }
  | { at: "opening" }
  | { at: "live" }
  | { at: "retry"; tries: number }
  | { at: "denied" }; // bad token

// thread.ts: one thread in the margin
type Thread =
  | { at: "shut" }
  | { at: "open" }
  | { at: "draft"; text: string }
  | { at: "sending"; text: string }
  | { at: "failed"; text: string; why: string };

// page.ts: the document surface
type Page =
  | { at: "loading" }
  | { at: "view" }
  | { at: "edit"; dirty: boolean }
  | { at: "saving" };

// check.ts: checkpoints
type Check =
  | { at: "idle" }
  | { at: "naming"; name: string }
  | { at: "peek"; id: number } // looking at an old text
  | { at: "restoring"; id: number };
```

Atoms:

```ts
const link = atom<Link>({ at: "idle" });
const snap = atom<Snap | null>(null);            // { text, file } from the host, the only server state
const doc = atom((get) => parseDocument(get(snap)?.text ?? ""));
const store = atom((get) => CommentStore.fromJSON(get(snap)?.file ?? []).rebase(get(doc)));
const rows = atom((get) => byLine(get(store).live(), get(store), get(doc)));
const page = atom<Page>({ at: "loading" });
const thread = keyed<Thread>({ at: "shut" });    // one atom per thread id
const check = atom<Check>({ at: "idle" });
const checks = atom<Mark[]>([]);
const prefs = atomWithStorage("mdtation", defaults);
```

- `snap` is replaced whole on every stream message.
  Everything else is derived, so there is no cache to keep in step.
- Rule from the sibling repos: an atom only when state crosses components, else `useState`.

## Security

v1, bridge:

- Binds `127.0.0.1` only, random port.
- A random token per `serve`, in the URL fragment, sent as a header on every request.
  A fragment never reaches a server log or a referrer.
- `Host` must be `127.0.0.1:<port>`, which defeats DNS rebinding.
- `Origin` on `POST /op` must be the bridge's own origin.
- No CORS headers, so no other page can read a response.
- The bridge serves one file, named at start, and never takes a path from the tab.
- The page is served by the bridge itself, so there is no mixed content and no local network prompt, in any browser.

Later, relay:

- A room key in the link fragment, AES-GCM in the tab and in `join`.
- The relay sees a room id, frame sizes, timing and IPs, never text.
- Anyone with the link is a full participant.
  Read-only links and revoking are not in the first relay cut.
- The host can end the room, which drops every guest.

## Forks

Transport, agent to tab:

- Pick: local bridge that also serves the page, plain HTTP with a streamed response down and POST up.
  No dependency (`node:http` runs under Bun and Node), every browser, no prompt, nothing leaves the machine, and the CLI contract is untouched.
- Rejected, hosted page to `ws://127.0.0.1`: Chrome and Firefox now ask a local network permission, Safari blocks it.
- Rejected for v1, relay first: needs a server to run and encryption before the first comment works.
  It is the right second step, and the only way to reach Safari from a hosted page.
- Rejected, WebRTC: needs signalling anyway, a native or large library on the CLI side, TURN on bad networks, and buys nothing over a relay here.
- Rejected, WebMCP: Chrome origin trial only, and an outside CLI still cannot reach it without DevTools.
- Rejected, File System Access as a channel: Chromium only, re-grant per session.
- Rejected, WebSocket for the bridge: needs a `ws` dependency under Node, and one-way push is all the tab needs.

Editor:

- Pick: the rendered page is the main surface, as in the TUI, with comments on its lines.
  `markdown-it` renders it, block tokens carry source lines (`token.map`) into `data-line`.
- Pick: CodeMirror 6 as the source toggle, imported piece by piece, not `basicSetup`.
  Text stays byte exact, a remote rewrite lands as a minimal change so the cursor and undo survive, and a Yjs binding exists if co-typing ever comes.
- Rejected, textarea: fine for a week, then the gutter and the cursor on remote rewrites cost more than CodeMirror.
- Rejected, TipTap, Lexical, Milkdown, BlockNote: they re-serialise markdown, so the agent's file changes under it and line anchors drift.

Collaboration:

- Pick: one host holds the truth, guests send verbs, the host sends whole states.
  The document is last writer wins, with an automatic checkpoint before a remote rewrite lands, so nothing is lost.
  Comments merge by id and never conflict in practice.
  Anchors follow through `track`, which exists.
- Rejected for now, Yjs: about 20 to 30 kB plus bindings, and a second source of truth beside the file.
  Add it only when two people typing in one paragraph is a real complaint.
- Rejected, Automerge and Loro: WASM, larger, no gain for plain text here.

Preact or React:

- Pick: Preact with `@preact/preset-vite`, as in `changeview-site`.
  The app is small, CodeMirror and markdown-it are framework free, Jotai works through `preact/compat`.
- Rejected, React 19: right for a product shell with a router and a component kit, which this is not.

Styling and tests:

- Plain CSS with `light-dark()` tokens, one print block.
  Tailwind is the fallback if the margin UI grows.
- `vitest` with `happy-dom` in `web/`, reducers tested as pure functions.
  Root tests stay on `node --test`.

## v1 cut

In:

- `serve`, rendered view, live reload with glow, threads (add, reply, edit, archive), source edit, checkpoints, print to PDF.
- `open` and `quit` events from the tab.

Out of v1, in order of likely arrival:

1. `mdtation mcp` over stdio.
2. Shipping the built app inside the npm package (until then `serve` works from a repo checkout).
3. Hosted site with documents in the browser.
4. Relay, encryption, `mdtation join`.
5. Sharing with a person, names and presence.
6. Live co-typing.

Not planned:

- Accounts, a server side document store, WYSIWYG, sub-line anchors, mobile editing polish, migration code.

## Publishing

- `web/` is not in `files`, has its own lockfile, and no root script touches it until the ship phase.
- `serve` adds code to `dist` through the normal `tsdown` build, patch changeset.
- Shipping the app means `dist/web` in the tarball and a web build in `publish.yml`.
  That is its own phase, proven with a PR canary first.

## Open questions

1. What is a checkpoint?
   Default: a named snapshot of the document text you can restore, stored with a named mark.
   The alternative is only the existing read mark, with no text.
2. Is local first right for v1, or must the hosted site come first?
   Default: local first, `serve`, because it is usable alone in the first phase and needs no server.
3. How does the app reach users of the npm package?
   Default: bundle the built app into the package (`dist/web`) in a late phase.
   The alternative, a hosted page talking to the bridge, fails in Safari and prompts elsewhere.
4. Where does the hosted app live later?
   Default: `mdtation.dev/app`, built from `web/`, separate from the Next site's code.
5. Relay host, when it comes?
   Default: one Cloudflare Durable Object per room, since `ax` already deploys Workers.
6. Should `serve` end on its own?
   Default: it runs until killed, and the agent pairs it with `watch --until quit`.
   The alternative is exit when the last tab closes.
7. MCP in v1 or after?
   Default: after, as a thin stdio server with the official SDK bundled by `tsdown`.
   Agents with a shell already have the CLI.
8. Do checkpoints get CLI verbs?
   Default: not yet, the tab makes and restores them, and the named mark already serves `--since`.

## Verified and assumed

Read in code:

- The verb set, flags, `Event`, `File`, `Mark`, `rebase`, `track`, and which core modules import node.
- `watch` filters by `e.at > since` in ms, so two events in the same ms at a boundary can be skipped.
  Existing behaviour, not made worse here.
- `list --since` filters by `createdAt`, so it shows new comments, not edits or archives.

Checked on the web, 2026-11-15:

- Chrome's local network permission covers loopback from public pages.
- WebKit bug 171934 (loopback from https) is still open.
- Bundle sizes for the editors and renderers, from Bundlephobia, untrimmed.
- `y-webrtc` has had no commit since April 2024.
- Durable Objects free tier numbers.

Assumed, not tested:

- A page served from `127.0.0.1` reaching the same origin needs no permission in any browser.
- Jotai 3 under `preact/compat` works without patches.
- `node:http` streamed responses behave the same under Bun 1.4.
- The trimmed CodeMirror bundle lands near 100 kB gzip.
