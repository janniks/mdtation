# Web: a document you revise with your agent

Status: draft, nothing built.
Plan: `.github/plans/web-DRAFT.md`.

## Principle

Static first, offline first, local first, built for agent connection.

- The app is static files.
  After the first load it works with no network: edit, comment, versions, checkpoints, PDF and markdown download.
- The page is the host, almost self hosted: the tab holds all state and all logic, and the relay is a dumb pipe.
  The same build runs from any static host or a local file server.
- It is session shaped.
  The data lives while the document is open, the agent connection lives while the tab is open, and closing the tab ends the session.
  That is accepted, not a gap to fill: no sync, no accounts, no devices, no library of documents.
- Keeping something is an explicit act: download markdown, PDF or the bundle, or have the agent save files.
- The network is needed only for the agent, and losing it loses nothing.
- The user owns the data: plain markdown, PDF, and one bundle file out and in.
- The agent needs nothing installed: a URL and `curl`.
- The operator stores no user data, ever.
- It is its own product.
  It borrows code from mdtation and changes nothing in the `mdtation` npm package.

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
9. Download the bundle, or ask the agent to save the document and threads to `~/Downloads`.

## Architecture

```
static host (files only)

browser tab: all logic, all data
  one IndexedDB record: doc, comments, events, versions, cursors
  apply(doc, op): threads, anchors, track, versions, event log
        ║ one WebSocket, the tab dials out
        ║
relay: one Worker, forwards a request to the tab and the tab's answer back, keeps nothing
        ▲
        │ plain HTTPS                       │ MCP over HTTP (same calls, later)
  agent with a shell: curl            (MCP for chat apps, later)
```

- `web/`: the app, a private package like `site/`, not a workspace, with its own version.
- `relay/`: one Cloudflare Worker with one Durable Object class, a private package.
- Borrowed code: `web/` imports the pure modules from `../src/core/*.ts` at build time, so they are compiled into the bundle.
  One source of truth, no copy, and no release coupling: nothing in the root package changes, and `web/` tests catch a core change that breaks it.
- The root package, its lockfile, changesets and publish flow are untouched.

A comment:

1. The tab runs `apply` with an `add` op, saves, appends an event with the next `seq`.
2. The agent has a `GET …/wait` open.
   The relay had passed it to the tab as a request with an id.
3. The tab answers that id with the event, the relay returns it as the HTTP response.
4. The agent acts and calls `wait` again.

A rewrite by the agent:

1. The agent fetches the text, edits it with its own tools, sends it back with `PUT …/doc`.
2. The tab applies it: a new version by the agent, comments follow through `rebase` and `track`, changed lines glow.
3. The tab answers with the new version number.
   No answer means nothing was applied, and the agent sends it again.

## Agent interface

Base: `https://<relay>/r/<token>`.
The paradigm is mdtation's, the shape is HTTP.

| call | does | mdtation idea |
|---|---|---|
| `GET /wait` | block until someone else does something, return the events | `watch`, `--since last` |
| `GET /doc` | the markdown, as text | `print` |
| `GET /doc?comments=1` | the markdown with comments inlined and their ids | `read` |
| `PUT /doc` | replace the document, body is markdown | the agent rewriting the file |
| `GET /threads` | live threads as json, `?since=<checkpoint or date>` | `list`, `--since` |
| `POST /threads/<id>` | reply, body is the text | `add --re` |
| `POST /threads?line=N` | new comment on a line, body is the text | `add --line` |

- Bodies in are plain text, so `curl --data-binary` needs no json quoting.
- Answers are json, except `GET /doc`.
- `?by=<name>` names the agent, default `agent`.
- Status: 200 done, 204 nothing new, 400 misuse, 404 no such thread, 503 host offline, 504 the tab did not answer in time.
- Later, cheap to add: `DELETE /threads/<id>` (archive), `POST /checkpoint?name=`, `GET /versions`, `GET /versions/<n>`.

### `wait`

Built from what the session transcripts show (see Evidence).

- One call that blocks and returns on the next event by someone else.
- The answer carries what is needed to act: ids, line, quote, text, the thread so far, the version.
- The cursor is held by the tab, per agent name, as a `seq`.
- The answer ends with a `next` URL that carries the ack.
  Calling `next` moves the cursor.
  Calling plain `/wait` returns the unacked events again, so a restart is safe and nothing is lost.
- An event that lands while the agent is replying is the first thing the next call returns.
- Silence: after 90 seconds the answer is 204 with no body, which means "call again".
  That fits under the two minute cap on foreground commands.
  `?for=<seconds>` shortens it.
- Host offline: 503 at once, with a plain line.
  The shell loop below retries.

### Wire format

```json
{
  "events": [
    {"seq":42,"at":1794720000000,"event":"comment","what":"new","by":"jannik","id":"mwd9taaqhw","line":12,"quote":"within two weeks","text":"too soft, give a date","re":null,"thread":[],"version":7},
    {"seq":43,"at":1794720031000,"event":"write","by":"jannik","version":8,"lines":[10,14]}
  ],
  "next": "https://<relay>/r/<token>/wait?ack=43"
}
```

- An event is a superset of mdtation's `Event` (`at`, `event`, `by`, `id`, `what`), plus `seq`.
- `event` is `comment`, `write`, `check`.
- A reply carries `re` and the `thread` (id, by, text of each earlier entry).

### The pasted prompt (draft)

One line, so it never goes stale:

```
You are reviewing a document with me in my browser. Run `curl -s https://<relay>/r/<token>` and follow what it prints. Keep going until I say stop.
```

- The room URL describes itself: a `GET` on it returns the instructions below, with the URL filled in and the current state at the end.
- The tab writes that answer from `web/src/agent.txt`, so the instructions are versioned with the app and the relay still holds no logic.
- The same text, without a room, is served as a static file at `https://<site>/agent.txt`.
- Tab closed: the relay answers 503 "the document is not open, ask the user to open it".

### The instructions (draft of `agent.txt`)

````
# Reviewing a document with a person

The person has a markdown document open in their browser.
They write comments on its lines. You answer in the threads and rewrite the document when asked.
They read the document, not your terminal. Stay in the loop until they say stop.

R={room}      (secret, do not share it)

## Loop

1. Wait:
     curl -s --max-time 100 "$R/wait"
   It blocks, then prints json with "events" and a "next" URL.
   Empty output means nothing happened. That is normal: run it again.
2. For each "comment" event, answer in its thread:
     curl -s --data-binary 'your reply' "$R/threads/<id>"
   If it asks for a change, rewrite the document first, then reply in one line saying what you changed.
3. A "write" event means the person edited the document. Fetch it again before your next rewrite.
4. Wait again, using the "next" URL from the last answer. Go to 2.

Never stop because it was quiet. Never ask the person in the chat.

## If you can run background commands

Run this in the background and do nothing until it exits. It exits on the next event.
     until r=$(curl -sf "<next, or $R/wait>") && [ -n "$r" ]; do sleep 2; done; echo "$r"

## Calls

  GET  $R/doc                 the markdown
  GET  $R/doc?comments=1      the markdown with comments inline and their ids
  PUT  $R/doc                 replace the document, body is markdown     curl -s -T doc.md "$R/doc"
  GET  $R/threads             open threads as json
  POST $R/threads/<id>        reply, body is the text
  POST $R/threads?line=N      new comment on line N, body is the text
  GET  $R/wait                block for the next events

503 means the person closed the page. Keep trying every few seconds, nothing is lost.

## Manners

- Keep replies short.
- Change only what a comment asks for.
- To rewrite: save the document to a file, edit the file, send it back whole.
- If asked to save a copy:  curl -s "$R/doc" -o ~/Downloads/{name}.md

## Now

{name}, version {version}, {open} open threads.
Start with step 1.
````

- `{room}`, `{name}`, `{version}` and `{open}` are filled in by the tab.
- The URL is spelled out in each command because shell state does not survive between an agent's tool calls.
- The background loop repeats only on silence or on a closed page, so its URL stays valid.

### Long poll, not a socket or a stream

- `curl` cannot hold a WebSocket in any useful way.
- A stream (`curl -N` on server-sent events) needs extra shell to stop at the first event, and some proxies hold the bytes back.
- A long poll is one request and one answer.
  It works the same from `curl`, from an MCP tool call and from a fetch tool, and a harness that wakes the agent when a command exits gets its wake-up for free.

### Clients

| client | path | limit |
|---|---|---|
| Shell agents: Claude Code, Codex CLI, Cursor agent and the like | `curl`, `wait` in the foreground under the two minute cap, or the background loop | none, this is the full experience |
| Chat apps with no shell: Claude Desktop, claude.ai, ChatGPT | not in v1, MCP later (below) | would act only when the person sends a message |
| Tools that can only fetch a URL | `GET /doc`, `GET /threads`, `GET /wait` | read only |

- Chat apps have no background loop, with or without MCP.
  A `wait` tool could hold for part of one turn, then the turn ends and the person nudges it ("check the document").
- The page shows which case it is: "agent listening" while a `wait` is open, "agent away" when none is.
  A comment made while the agent is away says "waiting, send your agent a message".
- No writes by `GET`.
  Link previews, prefetchers and caches fetch URLs on their own, so a reply or a rewrite could fire twice or without anyone meaning it.
  Fetch-only tools can read, and that is all.

### MCP, explored later

- Not in v1.
  `curl` over HTTP is the first path.
- What it would be: `https://<relay>/r/<token>/mcp`, streamable HTTP, stateless, five tools (`wait`, `read`, `write`, `threads`, `reply`), each one of the calls above passed to the tab.
- The session problem: a connector is set up once in the client, but the room is new every session.
  So the person would re-add a URL each time, which is worse than pasting one line.
- What an answer could look like:
  - One fixed URL, `https://<relay>/mcp`, with a `join(room)` tool the model calls first with the URL the person pastes in the chat.
    The room then travels as an argument of every later call, so the server keeps no session.
  - Or a room the person keeps across sessions, which brings back identity and so is against the session shape.
- The first is the one to try, and only after the HTTP path is proven with real people.

### Connect RPC, considered

Decision: not in v1, and nothing to adopt now.

What it is: a protocol where a unary call is `POST /<package>.<Service>/<Method>` with a json body, defined in a proto schema, with generated TypeScript clients and servers.

The same two calls in both styles:

```sh
# wait, as drafted
curl -s --max-time 100 "$R/wait"
# wait, as Connect (unary long poll, POST)
curl -s --max-time 100 -H 'Content-Type: application/json' -d '{}' "$R/doc.v1.Doc/Wait"
# wait, as Connect GET (allowed for calls marked side-effect free)
curl -s --max-time 100 "$R/doc.v1.Doc/Wait?connect=v1&encoding=json&message=%7B%7D"

# rewrite, as drafted: the file is the body
curl -s -T doc.md "$R/doc"
# rewrite, as Connect: the document must become one escaped json string
curl -s -H 'Content-Type: application/json' -d "{\"text\": $(jq -Rs . doc.md)}" "$R/doc.v1.Doc/Write"
```

The seven calls would be `Wait`, `Read`, `ReadWithComments`, `Write`, `Threads`, `Reply`, `Comment`.

Agent leg:

- Unary calls stay within reach of `curl`, but every line grows a header and a json body.
- The rewrite is the real cost: a whole document as an escaped json string needs `jq` or careful quoting, where today it is `curl -T`.
  That is exactly where an agent slips.
- `wait` would stay a unary long poll.
  Connect streaming wraps each message in a five byte envelope, which `curl` output cannot be read from plainly.
- The one-line prompt is unchanged, the instructions get longer and harder to follow.

Relay leg:

- Unchanged.
  Connect has no story for a browser acting as the server, and the tab cannot accept calls.
- The clean pattern is the one already drafted: the relay forwards method, path and body without knowing them, and the tab maps a path to an op in `serve.ts`.
  A schema would live only in the tab.

Runtime fit:

- The official server adapters are for Node (`connect-node`, Fastify, Express, Next).
  A Worker would use the generic handlers, which the docs do not list as supported.
- In v1 the Worker would not run Connect at all, since it only forwards.
- Tab side: `@bufbuild/protobuf` is about 28 kB gzip, `@connectrpc/connect-web` about 2 kB plus `@connectrpc/connect`, and the web package is a client, not a server.
- It brings `buf` and `protoc-gen-es` into a repo that has no code generation.
- Schema only, with hand-written handlers, is possible, but then it is a document, not a tool.

What it would buy, and when:

- A typed contract and generated clients.
  Today the only client is an agent reading plain text, and the server and its types are the same `web/src` code.
- Worth a second look if a typed client appears: a browser guest when sharing comes, an SDK, or a second app.

Others in the niche:

- Plain HTTP as drafted: shortest `curl` lines, text bodies, nothing to install. Chosen.
- JSON-RPC 2.0: what MCP speaks, one envelope for both, but the same json quoting cost for `curl`.
- tRPC: TypeScript clients only, no gain for a shell.
- OpenAPI: a description file for the drafted calls, cheap to add later if someone wants generated docs.

Kept compatible for later:

- The relay forwards any path, so a Connect or JSON-RPC surface can be added in `serve.ts` beside the plain one, mapping to the same ops, with no relay change.
- Every call is already one op in and one answer out, which is the unary shape.

## Storage

One document at a time, one record.

| what | where | shape |
|---|---|---|
| the session | IndexedDB, one record | `{ v, name, text, file, versions, head, events, seq, seen, secret }` |
| view prefs | `localStorage`, guarded | small json |

- The job of storage is to survive a reload or a crashed tab, nothing more.
- IndexedDB, written whole after each change, debounced.
  One `get` on load, one `put` on change, about twenty lines in `web/src/db.ts`, no library.
- Not `sessionStorage` or `localStorage`: both cap near 5 MB of text, and fifty whole-text versions of a large document pass that.
- `file` is what `CommentStore.toJSON()` gives, `seen` is the cursor per agent name.
- Opening another document replaces the session, after offering the bundle.
- No `navigator.storage.persist()`, no quota handling beyond a plain message if a write fails.
- Offline: one small hand-written service worker caches the built files, so a reload without network still opens.
  No manifest, no install prompt, no plugin.

Taking it out:

- In the page: download markdown, PDF, or the bundle `<name>.bundle.json` (the session record minus `secret`, plus `v: 1`).
- Drop a bundle on the page: the session is back, history included.
- The agent saves files itself with `curl -o`, the document and the threads.
- No promise of `~/.mdtation` compatibility.
  The comments happen to be in mdtation's shape, because the same `CommentStore` writes them.

## Versions

One abstraction.

- A version is the whole text plus `n`, `at`, `by`.
- Every change makes one: an agent rewrite always, a human edit per burst.
- A burst: same author, the tip has no name, and its last touch was under 60 seconds ago.
  Then the tip is amended, else a new version is appended.
  So typing does not make one per keystroke.
- A checkpoint is a version with a `name`.
  `?since=<name>` on `/threads` resolves to that version's time.
- `head` points at the version on screen.
  Undo and redo move `head` down and up the list.
  They change nothing in the list.
- An edit while `head` is below the tip appends a new version at the tip.
  Nothing is ever cut off.
- Restore appends a copy of the old version at the tip, with `from`.
  It never deletes.
- Whole snapshots, no deltas.
  A document is tens of kilobytes, and a delta chain is code and a way to lose data.
- Kept: every named version, plus the newest 50 unnamed.
  A session is hours, not months.
- Comments are one live set, not per version.
  Each move of `head` runs `rebase` through `track`, in either direction.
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

## State machines

Decision: reducers over discriminated unions, plus two small helpers.
No XState, no Effect.

Where a machine earns its place:

- Connection: yes, it has real async (dial, prove, backoff, held waits).
- Versions: yes, the rules are easy to get wrong, but it needs no timer.
  The burst rule compares two times, and the time is passed in.
- Page surface: a four-value union, no events worth a reducer.
- Thread: no machine.
  It is data (the comments) plus one open flag and a draft string in `useState`.

The helpers, in `web/src/machine.ts`:

```ts
// A step is pure: state and event in, next state and commands out.
type Step<S, E, C> = (state: S, event: E) => [S, C[]];

// Wire a step to Jotai: the write atom runs the step, stores the state, hands commands to `run`.
function machine<S, E, C>(start: S, step: Step<S, E, C>, run: (cmd: C, send: (e: E) => void) => void) {
  const base = atom(start);
  const self = atom(
    (get) => get(base),
    (get, set, event: E) => {
      const [next, cmds] = step(get(base), event);
      set(base, next);
      for (const c of cmds) run(c, (e) => set(self, e));
    },
  );
  return self;
}

// Exhaustive switch guard.
function never(x: never): never {
  throw new Error(`unhandled ${JSON.stringify(x)}`);
}
```

- Commands are data (`{ do: "dial" }`, `{ do: "timer", ms }`), the same shape as the `Effect` union in `amoled-buddy/packages/content-schema/src/runtime/reducer.ts`.
- So a test feeds events and reads states and commands, with no socket, no clock and no component.
- `run` is the only place that touches a socket or a timer.

### Connection (`web/src/link.ts`)

```ts
type Link =
  | { at: "off" }
  | { at: "dialing"; tries: number }
  | { at: "proving"; tries: number }          // socket open, secret sent
  | { at: "live"; waits: string[] }            // ids of held wait calls, "agent listening" when not empty
  | { at: "backoff"; tries: number }
  | { at: "dead"; why: "refused" | "replaced" };
```

| state | event | next | commands |
|---|---|---|---|
| off | connect | dialing 0 | dial |
| dialing | opened | proving | prove |
| dialing, proving | closed | backoff tries+1 | timer (1 s doubled per try, cap 30 s, jitter passed in) |
| proving | proved | live, no waits | none |
| proving | refused | dead refused | hang up |
| live | wait id | live, id added | none |
| live | answered id | live, id removed | none |
| live | closed | backoff 1 | timer |
| backoff | tick | dialing | dial |
| live | replaced | dead replaced | hang up |
| any | disconnect | off | hang up |
| any | renew | dialing 0 | hang up, new secret, dial |

- Requests are not in this machine.
  `serve.ts` answers them, and only tells the machine when a wait opens or closes.
- Illegal states are out by shape: there are no waits unless live, no retry count unless dialing or backing off.

### Versions (`web/src/versions.ts`)

State is `{ versions, head }`, the tip is the last entry, and `head` is a version's number, not an index.
Every event carries `now` and `by`, passed in.

| event | guard | effect |
|---|---|---|
| edit | head is tip, tip unnamed, same author, `now - tip.at < 60 s` | amend the tip |
| edit | otherwise | append, head to tip |
| put (agent) | always | append, head to tip |
| check name | always | name the head version |
| undo | head above the first | head down one |
| redo | head below the tip | head up one |
| restore n | always | append a copy of n with `from`, head to tip |
| after any append | more than 50 unnamed | drop the oldest unnamed that is not the head |

- No timer and no state beyond the list and `head`.
- After every event the comments are rebased onto the text at `head`.

### Atoms

```ts
const doc = atom<Doc | null>(null);              // the session record, the one truth
const text = atom((get) => parseDocument(get(doc)?.text ?? ""));
const store = atom((get) => CommentStore.fromJSON(get(doc)?.file ?? []).rebase(get(text)));
const rows = atom((get) => byLine(get(store).live(), get(store), get(text)));
const versions = atom((get) => get(doc)?.versions ?? []);
const page = atom<Page>({ at: "empty" });       // empty, view, edit, peek n
const link = machine<Link, Event, Command>({ at: "off" }, step, run);
```

- Every change, from the UI or from the relay, is one op through `apply(doc, op, ctx)` in `web/src/apply.ts`, where `ctx` carries the time, the author and the id maker.
  It returns the next doc and the events, and the tab saves them.
- The exact types and signatures are in the plan under Seams.
- So a comment made by click and one made by the agent take the same path.
- `web/src/serve.ts` is the only code that knows about requests: it maps a call to an op and an answer to a status and body.
- An atom only when state crosses components, else `useState`.
- A second tab takes no lock (`navigator.locks`) and says "already open in another tab".

Compared:

| option | gzip, whole package | verdict |
|---|---|---|
| reducers plus `machine` and `never` | 0, about 20 lines | chosen: pure, the owner's habit, sits in Jotai |
| `atomWithReducer` (Jotai) | 0 extra | fine for state, has no place for commands |
| Robot 1.4.0 | 1.3 kB | small, but guards and async are its own vocabulary |
| `@xstate/store` 4.3.0 | 4.1 kB | a second store beside Jotai |
| XState 5.33.4, with `jotai-xstate` 0.8 kB | 14.5 kB | charts and actors, more than two machines need |
| Zag | per component | built for widgets, not for a connection |
| Effect machine and actor pieces | needs Effect | see below |

- What would change this: a third machine with timers, or a machine nobody can follow from its table.
  Then XState for that one machine.

## Relay

One seam on the tab side: `web/src/pipe.ts`, with `on(request)` and `answer(id, reply)`.
Nothing else in the app knows what carries requests, so another transport can replace it.

- The tab dials `wss://<relay>/r/<token>/host` and proves it owns the room (see Security).
- An agent request arrives at the Worker, which passes it to the room's Durable Object.
- The object gives it an id and sends `{ id, method, path, query, body }` down the tab's socket.
- The tab answers `{ id, status, type, body }`, the object returns that as the HTTP response.
- The pending ids live in the object's memory and nowhere else.

Timeouts:

- `wait`: the tab answers within 90 seconds, the relay gives up at 100 with 204.
- Every other call: 10 seconds, then 504.
- No tab on the room: 503 "host offline" at once, for every call.
- The tab's socket closes: every pending call gets 503.

When the tab is closed:

- The browser is the store, so there is nothing to answer with.
- The agent's loop gets 503 and tries again every two seconds.
- A rewrite or a reply that got no 200 was not applied, and the agent still has the text.
- Nothing waits on the relay.

Is direct possible?

- Not in a way worth building now.
- Tab to a local port: Chrome and Firefox ask a local network permission, Safari blocks it from an https page.
- WebRTC: the agent side is a shell with nothing installed, so it cannot speak it at all.
- With nothing installed on the agent's side, something reachable by plain HTTPS has to sit in the middle.

Parked for a later phase, operator runs nothing:

- The idea: the same requests over infrastructure someone else runs, or a relay the user deploys (the Worker is one file).
- A shell with only `curl` cannot join a peer network, so this likely needs the optional helper below, or bring your own relay.
- Not researched, on the user's call to ship the simple relay first.

Rejected:

- A remote mode in the `mdtation` CLI: the agent would have to install something.
- Local bridge (`mdtation serve`): the user must run something.
- A mailbox or queue on the relay: it is storage on the operator's side.
- WebMCP, File System Access as a channel: one browser family only.

## Security

What the operator runs and sees in v1:

- A free static host for the files.
  It sees page loads.
- One Worker.
  It sees the room token, IPs, timing and sizes, and the content of each request and answer passes through its memory in plain form.
  It stores nothing and logs no URLs or bodies.

Why plain at the relay:

- An agent with only `curl` cannot encrypt or decrypt.
- So between agent and relay it is TLS, between relay and tab it is TLS, and inside the Worker it is plain for the moment it is forwarded.

Options:

- a) Accept that for v1 and say it in the Connect panel: "passes through our relay, not stored".
- b) When sharing between browsers comes, seal those frames end to end with a key in the link fragment.
  The agent path stays as in a).
- c) Later, an optional small helper for people who want the agent path sealed too.
- Recommendation: a) now, b) with sharing, c) only if asked.
  Risk stated plainly: a compromised or dishonest relay could read documents in transit.
  The Worker is one short file in the public repo, and anyone can deploy their own.

Tokens:

- The tab makes a random 32 byte `secret` and keeps it.
- `token` is the first 32 hex characters of SHA-256 of the secret.
  The agent gets only the token.
- To host a room, the tab sends the secret on its socket, and the relay checks the hash.
  So someone holding the token can use the document, but cannot pose as the tab.
- "New link" makes a new secret: the old room closes, the old token answers 503 for ever.
- Anyone with the token can read and write the document.
  There is no read-only token in v1.
- The token lands in the agent's transcript and shell history.
  The panel says so, next to "new link".

Limits on the relay:

- One host socket per room, 8 calls pending per room, 1 MB per body, 120 calls a minute per room.
- No CORS headers, so no web page can call the API from a browser.
- Operator cost: a held `wait` keeps the room's object awake, which is billed as duration.
  On the free plan that is roughly a day of total waiting per day across all rooms, then calls fail until the next day.
  The app keeps working offline, and Connect says "relay busy".

In the app:

- Rendered markdown is sanitised: no raw HTML, no script URLs.
  An agent writes this text.
- The page loads nothing from a third party and sets a strict content security policy.
- With Connect never pressed, the app makes no network request.

## Stack and style

Bound to the owner's recent repos:

- Preact, Vite, `@preact/preset-vite`, strict tsconfig with `allowImportingTsExtensions`: as `changeview-site/vite.config.ts` and `tsconfig.json`.
- File layout as `changeview-site/src`: `main.tsx`, `App.tsx`, PascalCase components, lowercase single-word modules.
- One `styles.css` with `light-dark()` tokens, as `changeview-site/src/styles.css` lines 1 to 62, plus `print.css`.
- Jotai, with a small keyed map in place of `atomFamily`, as `portallist-new/apps/web/src/state/keyed-atoms.ts`.
- Pure module with its test beside it, as `changeview/packages/shell/src/theme.ts` and `theme.test.ts`.
- Steps that return commands as data, as `amoled-buddy/packages/content-schema/src/runtime/reducer.ts`.
- Guarded, namespaced `localStorage`, as the same `theme.ts`.
- Download by object URL, as `changeview/apps/try/src/main.ts` lines 149 to 155.
- `vitest` in `web/` and `relay/`.
- The Worker has no precedent in the owner's own code.
  Plain `wrangler.jsonc`, one `worker.ts`.

Editor:

- The rendered page is the main surface: `markdown-it`, block tokens carry source lines into `data-line`.
- CodeMirror 6 as a lazy source toggle, imported piece by piece.
- Rejected: textarea (gutter and cursor on outside rewrites), TipTap, Lexical, Milkdown, BlockNote (they re-serialise markdown, so anchors drift).

Collaboration:

- One tab holds the truth.
  Last writer wins on the text, and every write is a version, so nothing is lost.
- No CRDT: a second truth beside the text, about 20 to 30 kB, and versions plus `track` already cover people and agents taking turns.

## Borrowed from `src/core`

Pure, read in code, imported as is:

- `document.ts`, `comment.ts`, `comments.ts`, `track.ts`, `crumb.ts`, `read.ts`.
- Maybe later: `outline.ts`, `fuzzy.ts`, `front.ts`, `edit.ts`.

Not used: everything that imports node (`store.ts`, `watch.ts`, `prefs.ts`, `config.ts`, `theme.ts`, `verbs.ts`) and everything for the terminal.

New code lives in `web/src` and `relay/src` only.

## Effect, considered

Decision: not in v1, in the tab or in the Worker.

The owner's habit, counted in the sibling repos:

- `portallist-new` uses Effect in about 265 files, almost all on the server side (`apps/server` 90, `packages/sim` 98, `packages/bots` 35, `packages/db` 24) and in 4 files of `apps/web`.
- No `errore`, `neverthrow`, XState or Robot in any package.json.
- `zod` in `miso`, `lamp-press` and one lab file of `changeview-site`.
- `changeview` and `changeview-site`, the Preact repos, use none of them and throw.
- So: Effect where there is a server with layers of services, plain TypeScript in the small front ends.

Per area:

| area | with Effect | verdict |
|---|---|---|
| `apply` | already a pure function, nothing to gain | no |
| relay client (dial, retry, backoff, timeouts) | `Schedule` and `Stream` fit well | no for now: the connection table above is about 60 lines and tested without a clock |
| Worker | a forwarder of about 100 lines | no |
| parsing requests and the stored record | Effect Schema | hand checks in `web/src/parse.ts` for now, measured against three libraries in spike 3 |
| errors | typed failures | no: see Practices |

- The `effect` package is 267 kB gzip whole (4.1.4).
  That is the wrong measure: nobody ships the whole package, and the tree-shaken cost is unmeasured.
  Spike 3 in the plan records two figures against the 60 kB first load: Schema alone on our shapes, and the relay client written with Effect.
  Until then "no" is a default, not a finding.
- Spike code lives in `research/spikes/`, which is git-ignored, and each spike's figures are kept in `.github/specs/web/spike-<n>.md`.
- It runs on Workers and next to Preact as far as I know, that is not the obstacle.
- Schema libraries, whole package gzip: Zod 4.6.7 88.9 kB, ArkType 2.2.9 46.8 kB, Valibot 1.5.0 14.7 kB, hand checks 0.
  These are the wrong measure too: a tree-shaken build ships a part of each, and Zod 4 has a tree-shakable entry, `zod/mini` (verified: `./mini` is in the exports of `zod` 4.6.7 on the npm registry).
- No fallback is chosen before the spike.
  Spike 3 builds the same shapes four ways: hand checks, Valibot, `zod/mini`, Effect Schema.
  It records built gzip over the baseline bundle, lines of code, and the error text for a bad agent request.
- Tie-break is the owner's existing use: zod in three repos, Effect on the server side of one, Valibot in none.
  Within about 3 kB of the smallest library, zod wins.
- Hand checks stay only if no library saves a third of the lines or gives clearly better errors.
- What would change this later: the relay grows real services, or the parsed shapes pass about ten.

## Practices

- Pure core, effects at the edge: `apply` and every step are pure, as `src/core` already is.
  `db.ts`, `pipe.ts` and `run` are the only code with side effects.
- Ops in, events out: every change is an op, every op appends events, views derive from the record.
- Parse at the two trust edges: agent requests in `serve.ts`, and the stored record and imported bundles in `parse.ts`.
  Past them, types are trusted.
- Exhaustive `switch` ending in `never(x)`.
  No boolean pairs for what is one state.
- Time and ids are passed in (`now`, `id`), so versions, cursors and backoff are tested without waiting.
- Tests: table tests for `apply` and each step, golden tests for `rebase` across versions, a property test that the wait cursor never loses or repeats an event, a fake pipe for `serve.ts`, one browser test for print.
- Errors: throw inside, catch at the edge, as the Preact sibling repos do.
  A request error becomes a status and one plain line.
  A UI error becomes a toast and leaves the document as it was.
  No error ever replaces the page.
- Logging: `console` in development only, nothing sent anywhere.
- Keys as in the TUI where they make sense: `j` `k` move, `c` comment, `e` edit, `[` `]` previous and next comment, `/` palette, `?` help.
  Everything reachable by keyboard, visible focus, labels on icon buttons.
- Budgets: first load at most 60 kB gzip of script, the editor chunk loaded on demand at most 130 kB, a 200 kB document renders in under 300 ms, an op applies in under 16 ms.
- Rendered text is an injection path: `markdown-it` with `html: false`, link schemes limited to `http`, `https` and `mailto`, plus the content security policy.
  A fixture of known attacks is a test.

## Decided by

Every fork, the number or experiment that decides it, and where it stands.
Looked up means a registry or size API, measured means run here, spike means the plan's phase 0.
Safety is the socket.dev check the plan requires before a package is added: scores and alerts go in this column, with the version and date.
No package has been checked yet, because nothing has been installed by this spec.

| fork | choice | decided by | status | safety |
|---|---|---|---|---|
| UI library | Preact 11.2.0, 5.0 kB | size, and that Jotai works under `preact/compat` | size looked up, compat waits on spike 1 | `preact`, `@preact/preset-vite`, `vite`: check waits on phase 1's install |
| state | Jotai 3.0.2, 3.3 kB | owner's habit, size | looked up | `jotai`: check waits on phase 1's install |
| machines | reducers plus two helpers | lines and size against XState 14.5 kB, Robot 1.3 kB | sizes looked up, clarity waits on spike 2 | none added; `xstate` checked only if spike 2 picks it |
| Effect | no, as a default | tree-shaken gzip of Schema alone and of the relay client with Effect, against a 60 kB budget (the 267 kB is the whole package, not the measure) | waits on spike 3 | none added; `effect` checked in spike 3 |
| schema | hand checks, no fallback chosen | built gzip, lines and error text for hand checks, Valibot, `zod/mini`, Effect Schema; zod wins within about 3 kB | waits on spike 3, whole-package sizes looked up but not the measure | none added; `valibot`, `zod` checked in spike 3 |
| renderer | `markdown-it`, 41 kB | source lines on block tokens, `marked` (15 kB) has none | looked up | `markdown-it`: check waits on phase 1's install |
| source editor | CodeMirror 6, lazy | trimmed chunk size against 130 kB | whole package 119 kB looked up, trimmed waits on spike 1 | `@codemirror/*`, `@lezer/markdown`: check waits on spike 1 |
| borrowed core | import six modules | 646 lines, no node imports | measured (`wc -l`, grep) | no package |
| storage | one IndexedDB record | 50 versions of a 200 kB text are 10.3 MB, over the 5 MB of `localStorage` | size measured (node script), browser write time waits on spike 6 | no package |
| version keep | 50 unnamed | the same 10.3 MB and its write time | waits on spike 6 | no package |
| PDF | print CSS | page quality on three browsers, against jsPDF 130 kB, html2pdf 264 kB, paged.js 93 kB | sizes looked up, quality waits on spike 5 | none added |
| agent wait | long poll, 90 s | 26 runs under a 100 s timeout worked in one transcript | measured once, Cloudflare side waits on spike 4 | no package |
| prompt | one line plus fetched text | how often agents start and keep the loop | waits on spike 7 | no package |
| foreground or background wait | both offered | which keeps an agent answering longer | waits on spike 7 | no package |
| API shape | plain HTTP | curl line length and the rewrite call against Connect | compared on paper | no package |
| relay | forward only, plain | nothing installed on the agent side | by constraint | `wrangler` (dev only): check waits on phase 4 |

## v1 cut

In:

- Paste, drop, render, persist, offline.
- PDF and markdown download, of now and of any version.
- Source edit, versions, undo and redo, checkpoints, restore.
- Threads.
- Connect: the prompt, the relay, the seven calls.
- Bundle out and in.

Out, on purpose:

- MCP and chat apps without a shell (explored later).
- More than one document, a document library, sync, accounts, install as an app.
- Sharing with a person, and with it sealed frames between browsers.
- Archive, checkpoint and version calls for the agent.
- The operator-runs-nothing transport, a relay address setting, a sealing helper, direct connections.
- Read-only tokens, accounts, co-typing, a PDF library, WYSIWYG, sub-line anchors, any change to the `mdtation` CLI, migration code.

## Open questions

1. Is plain text passing through the relay's memory acceptable for v1, if the panel says so?
   Default: yes, with sealing between browsers when sharing comes.
2. Where do the app and the relay live?
   Default: Cloudflare Pages and a Worker on the free plan, on subdomains of `mdtation.dev`.
3. PDF through the print dialog, or a real PDF file?
   Default: print dialog in v1.
4. Version limits?
   Default: bursts close after 60 seconds, every checkpoint kept, newest 50 unnamed kept.
5. One document at a time?
   Default: yes, a new one replaces the session after offering the bundle.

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

What that decides:

- One call, not four.
- The cursor is kept with the document and moved by ack, not by a separate `mark`.
- Ids and the thread are in the answer.
- Silence is an empty answer that the prompt names as normal.
- A background form exists for harnesses that wake the agent on exit.

## Verified and assumed

Read in code: `Event`, `File`, `CommentStore`, `rebase`, `track`, which core modules are pure, the transcript lines above, the sibling repo files named above (through a subagent).

Checked on the web for Connect, 2026-11-15: the unary POST and GET forms, the streaming envelope, the Node-only adapter list (connectrpc.com docs), and package sizes (Bundlephobia).
From memory: that the generic Connect handlers can run on a Worker.

Checked on the web in the first round, 2026-11-15: Chrome's local network permission covers loopback, WebKit bug 171934 is open, bundle sizes, Durable Objects free tier numbers.

Measured or looked up for this round, 2026-11-15: package sizes from the Bundlephobia API (`effect`, `xstate`, `@xstate/store`, `robot3`, `jotai-xstate`, `zod`, `valibot`, `arktype`, `jotai`, `preact`, `dompurify`), library use in the sibling repos by grep, 646 lines of borrowed core by `wc -l`, and a node script that built a session record with 50 versions of a 200 kB text (10.3 MB as json, 18.5 ms to stringify, 3.8 ms to clone, Node 24).

Assumed, not tested:

- Cloudflare holds an HTTP request open for 100 seconds while the client stays connected.
- The free plan arithmetic for held waits.
- Chrome and Safari take the suggested PDF filename from the page title.
- Jotai works under `preact/compat`.
- Everything in "MCP, explored later".
- Agents run the one-line prompt's `curl` and follow fetched instructions without being asked twice.
- Agents follow the `next` URL reliably.
  If not, the fallback is to move the cursor when the answer is sent.
- The user pains in "Why".
