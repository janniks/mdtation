# Web: mdtation in a browser tab

Status: draft, nothing built.
Plan: `.github/plans/web-DRAFT.md`.

## Principle

Static first, offline first, local first, built for agent connection.

- The app is static files.
  After the first load it works with no network: edit, comment, versions, checkpoints, PDF and markdown download.
- The browser copy is the truth.
  The network is a pipe, needed only for the agent and for sharing, and losing it loses nothing.
- The user owns the data: one plain bundle file out and in, readable by the `mdtation` CLI.
- The agent connection is the point, not an add-on: paste one prompt, the agent stays in the loop.
- The operator stores no user data, ever.

## Why

The user this is for: someone who works on a document with an AI, then downloads a PDF to hand to someone.

What the paste into chat, copy out, export loop gets wrong (assumed from the user's own interviews, not verified here):

- Feedback is a chat message about "the third paragraph", not a note on the line.
- Comments are lost: the chat scrolls, the document carries none of it.
- No versions: the AI's rewrite replaces the text, the old one is somewhere up the thread.
- No view of what the AI changed.
- Every round ends in copy, paste into an editor, export again.
- The PDF comes from whatever tool was nearest, with its chrome and page breaks.

What this fixes:

- Comment on the line, the agent answers in the thread or rewrites the document in place.
- Every change is a version, changed lines glow, any version can be restored or downloaded.
- One button gives a clean PDF of the current text or of any earlier version.

## User flow

1. Open the site, paste or drop a markdown document.
   It renders, and it is saved in the browser.
2. Press PDF.
   Useful already, with no agent.
3. Press Connect, copy the prompt, paste it into your agent.
4. Click a line or select text, write a comment.
5. The agent answers in the thread, or rewrites the document.
   Both land live, changed lines glow, a new version appears in the picker.
6. Edit the source yourself when you want.
7. Name a checkpoint ("sent to Anna").
8. Open the version picker, top right.
   Restore any version, or download it as markdown or PDF without restoring.
9. Download the bundle, or ask the agent to save it to `~/Downloads`.
10. Later: send the link to a person, they comment in their tab.

## Architecture

```
static host (files only)                     relay (forwards sealed frames, stores nothing)
        │                                              ║
        ▼                                              ║
  browser tab = host of the document  ═════════════════╬════════  mdtation '<link>' wait / read / add / put
    IndexedDB: doc, comments, events, versions         ║            (agent's shell, the npm package)
    src/core: parse, anchors, track, apply             ║
                                                       ╚════════  another browser (a person, later)
```

- `src/core`: shared and pure, used by the tab and the CLI.
- `web/`: the app, a private package like `site/`, not a workspace.
- `relay/`: one Cloudflare Worker with one Durable Object class, a private package.
- `src/remote.ts`: the CLI's remote mode, chosen when the first argument is a link.
- The root stays one npm package, its lockfile and publish flow untouched.

A comment:

1. The tab applies `add` through `apply` in `src/core/host.ts`, saves, appends an event with the next `seq`.
2. A waiting agent has a `wait` call open.
   The tab seals the reply and sends it through the relay.
3. The CLI prints the event as one JSON line and exits.
   The agent is re-invoked, acts, and waits again.

A rewrite by the agent:

1. The agent saves the text to a file, edits it with its own tools, runs `put <file>`.
2. The tab applies it: a new version by the agent, comments follow through `rebase` and `track`, changed lines glow.
3. The tab acks.
   Until it does, the CLI keeps the text and retries, so a reload or a closed lid loses nothing.

## The link

- `https://<site>/#<secret>`, the secret is 32 random bytes, base64url.
- `room = HKDF(secret, "room")`, sent to the relay.
- `key = HKDF(secret, "key")`, never sent anywhere.
- A fragment is not sent to the static host or the relay.
- One link per document, for the agent and for people.
  "New link" makes a new secret and drops everyone.

## Agent contract

Same paradigm as the CLI today, different address: a link instead of a file path.

| verb | does | prints |
|---|---|---|
| `read [--json]` | the document with comments inlined, as today | text, first line `version N` |
| `list [--json] [--since …]` | live comments | as today |
| `add "text" --line N` or `--re <id>` | comment or reply | the new id |
| `edit <id> "text"` | change a comment | the id |
| `archive`, `restore <id…>` | hide, bring back | count |
| `put <path>` | replace the document with a file | `version N` |
| `check [name]` | name the current version | `version N` |
| `versions [--json]` | list versions | n, at, by, name |
| `get [dir]` | save markdown, comments and the bundle locally | the paths |
| `wait [--for 100]` | block until others do something | one JSON line per event |
| `watch [--json] [--since …] [--until …]` | print events forever, for people | as today |
| `status` | host online, version, counts | lines |

- `--since` takes `last` (my cursor), a checkpoint name, or an ISO date.
- Every verb takes `--author`, default `$MDTATION_AUTHOR`, else `agent`.
- Exit codes: 0 done, 2 misuse, 3 host offline past the retry window.

### `wait`

Built from what the session transcripts show (see Evidence).

- One command that blocks and exits on the next event by someone else.
- Each line carries what is needed to act: ids, line, quote, text, the thread so far, the version.
- The cursor lives with the document, per author, as a `seq`.
  The CLI acks what it printed before it exits, and the tab moves the cursor on the ack.
  So an event that lands while the agent is replying is the first thing the next `wait` returns.
- Safe to restart at any time: an un-acked batch is returned again.
- `--for 100` (default) fits under the two minute cap on foreground commands.
  On silence it prints one `idle` line and exits 0, which means "run me again", never "stop".
- `--for 0` waits forever, for harnesses that run a command in the background and re-invoke the agent when it exits.
- Host offline is not an error for `wait`: it keeps waiting and says so once on stderr.

### Wire format of one event

```json
{"seq":42,"at":1794720000000,"event":"comment","what":"new","by":"jannik","id":"mwd9taaqhw","line":12,"quote":"within two weeks","text":"too soft, give a date","re":null,"thread":[],"version":7}
{"seq":43,"at":1794720031000,"event":"write","by":"jannik","version":8,"lines":[10,14]}
{"seq":44,"at":1794720060000,"event":"check","by":"jannik","version":8,"name":"sent to Anna"}
{"event":"idle","seq":44}
```

- A superset of today's `Event` (`at`, `event`, `by`, `id`, `what`), plus `seq`.
- `event` is `comment`, `write`, `check`, `open`, `quit`.
- A reply carries `re` and the `thread` (id, by, text of each earlier entry).

### The pasted prompt (draft)

````
You are connected to a document I have open in my browser, through mdtation.
I talk to you only through comments on its lines. Stay in this loop until I say stop.

Link (keep it secret, quote it):
  L='https://<site>/#<secret>'

Setup, once: if `mdtation --version` fails, run `npm i -g mdtation`.

Loop:
1. mdtation "$L" wait
   It blocks, then prints one JSON line per event and exits.
   - "comment": answer it. Reply with  mdtation "$L" add "text" --re <id>
     or, when the comment asks for a change to the document, rewrite it (below) and then reply in one line saying what you changed.
   - "write": I edited the document. Read it again before your next rewrite.
   - "idle": nothing happened. This is normal. Run wait again.
2. Go to 1. Never stop because it was quiet, and never ask me in the chat: I am reading the document, not this terminal.

If you can run a command in the background and be woken when it exits, run
  mdtation "$L" wait --for 0
that way instead, and do nothing while it runs.

To read:     mdtation "$L" read              (the text, comments inline with their ids)
To rewrite:  mdtation "$L" read --plain > doc.md, edit doc.md, then  mdtation "$L" put doc.md
To save a copy for me:  mdtation "$L" get ~/Downloads

Rules: keep replies short. Do not archive or edit my comments unless I ask. Do not paste the link anywhere else.
````

- The link is repeated in every command because shell state does not survive between an agent's tool calls.
- No `curl` variant: a sealed frame needs the key and AES-GCM, which `curl` cannot do.

### MCP, later

- `mdtation mcp '<link>'` over stdio, one tool per verb above, each a call to the same function in `src/remote.ts`.
- `wait` is the same long poll, returning events or `idle`.

## Storage

In the browser:

| what | where | shape |
|---|---|---|
| document | IndexedDB `docs` | `{ id, name, text, file, head, seq, seen, secret }` |
| comments, marks, base | inside the doc as `file` | the CLI's `File`, unchanged |
| versions | IndexedDB `versions`, key `[doc, n]` | `{ n, at, by, name?, from?, text }` |
| events | IndexedDB `events`, key `[doc, seq]` | the event above |
| view prefs, last open doc | `localStorage`, guarded | small json |

- IndexedDB, not `localStorage`: versions are whole texts, and `localStorage` caps near 5 MB and blocks the page.
- Not OPFS: nothing needs a file handle, and IndexedDB is everywhere.
- A small wrapper in `web/src/db.ts`, no library.
- `navigator.storage.persist()` is asked on the first checkpoint, so the browser does not evict.
- Offline: a hand-written service worker caches the built files, cache first.
  A manifest makes it installable.
  No plugin.

On the user's disk, on request:

- Download in the page: the markdown, a PDF, or the bundle.
- `mdtation '<link>' get <dir>`: the agent saves the same three things.
- The bundle is `<name>.mdtation.json`: `{ v: 1, name, text, file, versions, events }`.
- `mdtation unpack <bundle> [dir]` writes `<name>.md` and installs `file` as that path's store under `~/.mdtation`.
  From there the local CLI and the TUI work on it as on any file.
- Import in the page: drop a bundle, it becomes a document with its history.

## Versions

One abstraction.

- A version is the whole text plus `n`, `at`, `by`.
- Every change makes one: an agent `put` always, a human edit per burst.
- A burst: same author, the tip has no name, and its last touch was under 60 seconds ago.
  Then the tip is amended, else a new version is appended.
  So typing does not make one per keystroke.
- A checkpoint is a version with a `name`.
  Naming also writes a named mark into `file.marks`, so `--since <name>` works with the existing code.
- `head` points at the version on screen.
  Undo and redo move `head` down and up the list.
  They change nothing in the list.
- An edit while `head` is below the tip appends a new version at the tip.
  Nothing is ever cut off.
- Restore appends a copy of the old version at the tip, with `from`.
  It never deletes.
- Whole snapshots, no deltas.
  A document is tens of kilobytes, and a delta chain is code and a way to lose data.
- Kept: every named version, plus the newest 200 unnamed per document.
- Comments are one live set, not per version.
  Each move of `head` runs `rebase` through `track`, in either direction, as the TUI does on a rewrite.
- The picker, top right: newest first, checkpoints bold, author and time on each.
  Each row: peek, restore, download markdown, download PDF.
  Peek shows the old text with the lines that differ marked, and no threads.
- Inside the source editor, the usual undo key is the editor's own, per keystroke.

## PDF

- `window.print()` on the rendered page with a print stylesheet.
- What it gives: real selectable text, working links, the browser's own pagination, no bundle cost.
- Done well: `@page` size and margins, headings never last on a page, code blocks, tables and list items kept whole where they fit, long code wrapped, no app chrome, light colors, the document name (and checkpoint name) as the title so the suggested filename is right.
- An older version prints from a hidden print-only copy, so nothing is restored.
- What it cannot do: skip the print dialog, switch off the browser's own header and footer in every browser, promise identical pages across browsers, or write PDF bookmarks.
- A real PDF library would give one click and the same file everywhere.
  It costs a layout engine: either a large bundle with weaker type, or a raster image of the page with no selectable text.
- Recommendation: print CSS for v1, done carefully.
  Revisit only if the dialog step is what people complain about.

## State model

Reducers over discriminated unions, one pure file each with its test beside it.
No XState.

```ts
// link.ts: the pipe to the relay
type Link =
  | { at: "off" }               // never connected, the default
  | { at: "opening" }
  | { at: "live"; peers: number }
  | { at: "retry"; tries: number };

// thread.ts: one thread in the margin
type Thread =
  | { at: "shut" }
  | { at: "open" }
  | { at: "draft"; text: string };

// page.ts: the surface
type Page =
  | { at: "empty" }             // paste or drop
  | { at: "view" }
  | { at: "edit" }
  | { at: "peek"; n: number };  // an old version, read only
```

```ts
const doc = atom<Doc | null>(null);              // the stored record, the one truth
const text = atom((get) => parseDocument(get(doc)?.text ?? ""));
const store = atom((get) => CommentStore.fromJSON(get(doc)?.file ?? []).rebase(get(text)));
const rows = atom((get) => byLine(get(store).live(), get(store), get(text)));
const versions = atom<Version[]>([]);
const page = atom<Page>({ at: "empty" });
const link = atom<Link>({ at: "off" });
const thread = keyed<Thread>({ at: "shut" });    // one per thread id
```

- Every change, from the UI or from the pipe, is one op through `apply(doc, op)` in `src/core/host.ts`.
  It returns the next doc, the events and the reply, and the tab saves them in one transaction.
- So a comment made by click and one made by the agent take the same path.
- An atom only when state crosses components, else `useState`.
- A second tab on the same document takes no lock (`navigator.locks`) and says "open in another tab".

## Transport

One seam: `pipe` with `send(frame)` and `on(frame)`, one module in the tab (`web/src/pipe.ts`) and one in the CLI (`src/pipe.ts`).
Nothing else knows what carries the frames.

v1: a relay that forwards and forgets.

- One Worker, one Durable Object per room, WebSocket for the tab and for the CLI.
  Node 22 and Bun both have a WebSocket client built in, so no dependency.
- On a message it sends the same bytes to the other sockets in the room.
  That is the whole logic.
- No storage API calls, no payload logs, the room is gone when the last socket closes.
- Hibernating sockets, so an idle room costs nothing.
- Frames are sealed in the tab and in the CLI: AES-GCM, key from the link, a fresh nonce per frame.
  About forty lines with WebCrypto, shared in `src/core/seal.ts`.
  Kept in v1: it is cheap, and it is what makes "the operator holds no user data" true.

Inside a sealed frame:

```ts
type Frame =
  | { id: string; by: string; op: Op }          // a call
  | { re: string; ok: true; data: unknown }     // its reply
  | { re: string; ok: false; why: string }
  | { ack: number; by: string };                // cursor moved
```

When the tab is closed:

- The browser is the store, so nothing answers.
- `wait` keeps waiting.
- A write (`add`, `put`) is held by the CLI and retried until the tab acks or 60 seconds pass, then exit 3 with "host offline, nothing was lost, run it again".
- Nothing is queued on the relay.

Is direct possible?

- Not in a way worth building now.
- Tab to a local port: Chrome and Firefox ask a local network permission, Safari blocks it from an https page.
- WebRTC: the agent side is a shell, so it needs a native library in the npm package, signalling still needs a third party, and some networks need TURN.
- Since frames are sealed, direct would buy latency, not privacy.

Parked for a later phase, operator runs nothing:

- The likely shape is the same sealed frames over public Nostr relays, with a relay list the user can change.
  The CLI can speak it with a plain WebSocket and no native build.
- Trystero style WebRTC over public trackers has the native library problem on the CLI side.
- Not researched beyond that, on the user's call to ship the simple relay first.
  None of this paragraph is verified.
- "Bring your own relay" comes free with the seam: the relay address is a setting, and the Worker is one file anyone can deploy.

Rejected:

- Local bridge first (`mdtation serve`): the user must run something, and the file on disk becomes the truth. Possible later as another pipe.
- Long polling over HTTP for the agent: holds the Durable Object awake and bills for the wait.
- A mailbox on the relay: it is storage on the operator's side.
- `curl` only: cannot open sealed frames.
- WebMCP, File System Access as a channel: one browser family only.

## Security

- The static host sees a page load and nothing else.
- The relay sees the room id, IPs, timing, frame sizes and how many sockets are in the room.
  It never sees text, comments, names or which verb ran.
- Anyone with the link can read and write the document.
  There are no read-only links in v1.
- A room id without the key can only inject frames that fail to open, and those are dropped.
- Replies carry the id of the call they answer, so a replayed frame does nothing.
- The link is shown once in the Connect panel, with "new link" beside it.
- Rendered markdown is sanitised: no raw HTML, no script URLs.
  An agent writes this text.
- The page loads nothing from a third party, and sets a strict content security policy.
- Relay limits: 8 sockets per room, 1 MB per frame, a message rate cap per socket, browser upgrades only from the site's origin.
- Operator exposure: the free tier stops at its daily limits.
  Then Connect says "relay busy", and the app keeps working offline.

## Stack and style

Bound to the owner's recent repos:

- Preact, Vite, `@preact/preset-vite`, strict tsconfig with `allowImportingTsExtensions`: as `changeview-site/vite.config.ts` and `tsconfig.json`.
- File layout as `changeview-site/src`: `main.tsx`, `App.tsx`, PascalCase components, lowercase single-word modules.
- One `styles.css` with `light-dark()` tokens, as `changeview-site/src/styles.css` lines 1 to 62, plus `print.css`.
- Jotai, with a small keyed map in place of `atomFamily`, as `portallist-new/apps/web/src/state/keyed-atoms.ts`.
- Pure module with its test beside it, as `changeview/packages/shell/src/theme.ts` and `theme.test.ts`.
- Guarded, namespaced `localStorage`, as `changeview/packages/shell/src/theme.ts`.
- Download by object URL, as `changeview/apps/try/src/main.ts` lines 149 to 155.
- `vitest` in `web/` and `relay/`.
  Root tests stay on `node --test`, which also covers `src/core/host.ts` and `seal.ts`.
- The Worker has no precedent in the owner's own code.
  Plain `wrangler.jsonc`, one `worker.ts`.

Editor, unchanged from the first draft:

- The rendered page is the main surface: `markdown-it`, block tokens carry source lines into `data-line`.
- CodeMirror 6 as a lazy source toggle, imported piece by piece.
- Rejected: textarea (gutter and cursor on remote rewrites), TipTap, Lexical, Milkdown, BlockNote (they re-serialise markdown, so anchors drift).

Collaboration, unchanged:

- One host holds the truth, others send ops.
  Last writer wins on the text, and every write is a version, so nothing is lost.
- No CRDT: Yjs is a second truth beside the text and about 20 to 30 kB, and versions plus `track` already cover two people taking turns.

## What `src/core` gives

Pure, read in code, usable in the browser as is:

- `document.ts`, `comment.ts`, `comments.ts`, `track.ts`, `crumb.ts`, `read.ts`, `outline.ts`, `fuzzy.ts`, `front.ts`, `edit.ts`.

New, pure, shared:

- `host.ts`: `apply(doc, op)`.
- `seal.ts`: `keys(secret)`, `seal`, `open`.
- `wire.ts`: the `Op`, `Frame` and event types.

Node only, not used by the web: `store.ts`, `watch.ts`, `prefs.ts`, `config.ts`, `theme.ts`, `verbs.ts`.

## v1 cut

In:

- Paste, drop, render, persist, offline.
- PDF and markdown download, of now and of any version.
- Source edit, versions, undo and redo, checkpoints, restore.
- Threads.
- Connect: the prompt, the relay, sealed frames, `wait`, `read`, `add`, `put`, and the other verbs in the table.
- Bundle out and in, `get`, `unpack`.

Out, on purpose:

- Sharing with a person (the room already allows it, the UI for names and presence does not exist).
- MCP.
- The operator-runs-nothing transport, bring your own relay as a setting, direct connections.
- Read-only links, accounts, co-typing, a PDF library, WYSIWYG, sub-line anchors, a local bridge, migration code.

## Publishing

- `web/` and `relay/` are private packages outside `files`, with their own lockfiles.
- Remote mode adds code to `dist` through the normal build, one patch changeset per phase that changes the CLI.
- No workflow changes.
  The site and the relay deploy by hand until that hurts.

## Open questions

1. Is installing `mdtation` on the agent's side acceptable?
   Default: yes, the prompt installs it when missing.
   Sealed frames rule out `curl`.
2. Where do the app and the relay live?
   Default: static files on Cloudflare Pages at `app.mdtation.dev`, the relay as a Worker at `relay.mdtation.dev`, both on the free plan.
3. PDF through the print dialog, or a real PDF file?
   Default: print dialog in v1.
4. Version limits?
   Default: bursts close after 60 seconds, every checkpoint kept, newest 200 unnamed kept.
5. One link for the agent and for people, or one each?
   Default: one link, with "new link" to revoke.
6. When the tab is closed, should anything wait on the relay?
   Default: no, the CLI retries and then says "host offline".

## Evidence for the wait loop

Read in this repo:

- `src/verbs.ts`: `watch` starts from `Date.now()` unless `--since` is given, and prints the comment block without its id.
- `.github/specs/skill-DRAFT.md`, "Two ways to work": the loop is `watch --since last --until comment`, then `list --json --since last`, then `mark`, then `add --re`.
  Four commands and two cursors to keep in step.

Grepped in the session transcripts (`~/.claude/projects/-Users-jannik-…-mdtation/12d251dd-…/subagents/`, patterns `watch --`, `timeout 100 bun`, `missed`, `silent timeout`):

- `agent-af9553ac56d60343a.jsonl`: 26 runs of `timeout 100 bun src/bin.ts $F watch --since=last --until=comment; … list --since=last --json`.
  It worked, live, in one call under the two minute cap.
  Its brief had to add "run `list --since=last --json` once more so a comment that arrived while you were replying is not missed" and "a silent watch timeout is normal: just loop again".
  Its report: about 17 silent cycles over 40 minutes, then it stopped short of the 45 asked for.
- `agent-a71d6c6fa516e209c.jsonl`: "It did not print the comment id, so I got the id from `list --since=last --json`", and "I missed one comment … because it arrived while I was handling another".
  Also `watch --until=quit` under `timeout` exited 124 and never reported `quit`.

What that decides:

- One command, not four.
- The cursor is kept with the document and moved by ack, not by a separate `mark`.
- Ids and the thread are in the output.
- Silence exits 0 with an explicit `idle` line.
- A background form exists for harnesses that wake the agent on exit.

## Verified and assumed

Read in code: the verbs, `Event`, `File`, `Mark`, `rebase`, `track`, which core modules are pure, the transcript lines above, the sibling repo files named above (through a subagent).

Checked on the web in the first round, 2026-11-15: Chrome's local network permission covers loopback, WebKit bug 171934 is open, bundle sizes, Durable Objects free tier numbers and that hibernated sockets bill no duration.

Assumed, not tested:

- Node 22's built-in WebSocket client is good enough for the CLI.
- A hibernating Durable Object can forward between sockets with no state in memory.
- Chrome and Safari take the suggested PDF filename from the page title.
- Jotai works under `preact/compat`.
- The 1 MB frame limit, which caps a document near 700 kB of text.
- Everything in the parked zero-operator paragraph.
- The user pains in "Why".
