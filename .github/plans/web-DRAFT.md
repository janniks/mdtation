# Web

Spec: `.github/specs/web-DRAFT.md`.
Status: draft, waits on the spec's open questions.
Question 3 shapes phase 1, question 4 phase 2, questions 1 and 2 phases 4 and 5.

## Rules for every phase

- One phase, one agent, one commit.
- No changeset: nothing in the `mdtation` npm package changes.
  `src/`, `bin/`, root `package.json` and the workflows are read only for this plan.
- Borrow from `src/core` by import (`../../src/core/x.ts`), never by copy.
- `web/` and `relay/` are private packages with their own lockfiles, like `site/`.
- Layout as `changeview-site/src`: PascalCase components, lowercase single-word modules, tests beside the source.
- Single-word names, one sentence per line in docs, no migration code.
- Decide by numbers.
  At a fork, measure both sides (size, lines, time, a trial count) and write the figure into the spec's "Decided by" table, or record the assumption in `.github/UNSURE.md`.
- Pure core, effects at the edge: `apply` and every step are pure and take `now` and `id` as arguments.
  Only `db.ts`, `pipe.ts` and a machine's `run` touch the outside.
- Parse at the two trust edges (agent requests, the stored record and bundles), trust types past them.
- Every `switch` over a union ends in `never(x)`.
- Throw inside, catch at the edge: a status and one line for the agent, a toast for the person, the document untouched.
- Stay inside the budgets: 60 kB gzip first load, 130 kB for the editor chunk.
  Each phase records the built sizes in its log row.
- No Effect, XState, schema library or Connect unless a spike's number says so.
- Root checks stay green: `npm run lint`, `fmt:check`, `typecheck`, `test`, `build`.
- In `web/` and `relay/`: `npm run typecheck`, `npm test`, `npm run build`.

## Order

```
0 (beside 1 and 4, its results gate the phase named in each spike)
1 ─┬─ 2 ─┬─ 5
   ├─ 3 ─┤
   └─────┴─ 6
4 ───────── 5
```

- Phase 1 alone is something to use and show: paste, read, PDF.
- Phases 2 and 3 run at once after 1.
  They meet in `web/src/App.tsx`, `apply.ts`, `atoms.ts` and `styles.css`, keep those edits small.
- Phase 4 runs beside anything from the start, it touches no web file.
- Phase 5 needs 2, 3 and 4.
- Phase 6 needs 2 and 3, and runs beside 4 and 5.
- v1 is phases 1 to 6.

## Phase 0: spikes

Small experiments in a throwaway folder outside the repo, half a day each at most.
Each ends with a number in the spec's "Decided by" table and a row in the log here.
Nothing from a spike is committed except those two lines.
Spikes 1, 5 and 6 gate phase 1 and 2, spikes 2 and 3 gate phase 5, spike 4 gates phase 4, spike 7 gates the prompt text in phase 5.

1. Stack and size.
   - Build: Preact, Jotai through `preact/compat`, `markdown-it`, one atom, `test/tour.md` rendered.
     Then add a trimmed CodeMirror as a lazy chunk.
   - Pass: Jotai works with no patch, first load at most 60 kB gzip, editor chunk at most 130 kB.
   - Feeds: UI library, source editor.
   - If it fails: React for the compat problem, a textarea for the editor size.
2. Connection machine, built twice.
   - Build: the table in the spec as a reducer with `machine`, and as XState 5.
     The same ten test cases for both.
   - Record: gzip added, lines of code, lines of test, and whether backoff is tested without real time.
   - Pass for reducers: no more than 1.5 times the lines of the XState version, and every case tested without a timer.
   - Feeds: machines.
   - If it fails: XState for the connection only.
3. Parsing and the relay client, built twice.
   - Build: the request and record parsers by hand and with Valibot.
     The relay client (dial, prove, backoff, held waits) plain and with Effect.
   - Record: gzip added after tree shaking, lines, and how a bad input reads in the error.
   - Pass for plain: Valibot or Effect saves less than a third of the lines, or costs more than 5 kB (Valibot) or 20 kB (Effect).
   - Feeds: schema, Effect.
   - If it fails: adopt the one that won, in that module only.
4. Relay limits.
   - Build: a twenty line Worker with a Durable Object, deployed to a free account.
   - Measure: is a `GET` held for 100 seconds answered, over ten tries.
     Billed duration for one hour of a held wait.
     Does the object hibernate with only the host socket open, and wake on a request.
   - Pass: ten of ten held, and a day of free duration covers at least 20 hours of waiting.
   - Feeds: agent wait, relay cost.
   - If it fails: a shorter poll (25 seconds), and the cost limit written into the spec before phase 4.
5. Print quality.
   - Build: one print stylesheet and a fixture with long tables, long code, nested lists, images and headings near page ends.
   - Measure, in Chrome, Safari and Firefox: headings stranded at a page end, split code blocks and tables that would fit, app chrome on the page, the suggested filename, the browser's header and footer.
   - Pass: none stranded, none split, no chrome, the right filename in at least Chrome and Safari.
   - Feeds: PDF.
   - If it fails: note which browser, and price a PDF library for that case only.
6. Storage.
   - Build: one IndexedDB record with 50 versions of a 200 kB text (10.3 MB as json, measured), written whole.
   - Measure: write and read time in Chrome, Safari and Firefox, and typing while a write runs.
   - Pass: a write under 100 ms and no dropped keystroke.
   - Feeds: storage, version keep.
   - If it fails: versions as their own records, or keep 20.
7. Agents and the prompt.
   - Build: a fake relay on localhost that scripts comments and silences, and logs every call.
   - Run: the one-line prompt in at least two harnesses (Claude Code, Codex CLI), ten trials each.
   - Record: how often the agent starts the loop, follows `next`, is still looping after ten silent waits, and misses an event sent while it was replying.
     The same with the background loop, and how long each form keeps answering.
   - Pass: starts 9 of 10, follows `next` 9 of 10, survives ten silences 8 of 10, misses none.
   - Feeds: prompt, foreground or background, cursor by ack.
   - If it fails: move the cursor when the answer is sent, and put the failing instruction into the prompt line itself.

## Phase 1: paste, read, PDF

A static page that turns pasted markdown into a clean document and a good PDF, and keeps it offline.

Files:

- `web/package.json`, `web/vite.config.ts`, `web/tsconfig.json`, `web/index.html`.
- `web/src/main.tsx`, `web/src/App.tsx`, `web/src/ui.tsx`.
- `web/src/Page.tsx`: the rendered document, or the paste and drop target when empty.
- `web/src/render.ts`: `markdown-it`, `data-line` from `token.map`, no raw HTML.
- `web/src/db.ts`: one IndexedDB record for the session, `load` and `save`.
- `web/src/atoms.ts`: `doc`, `text`, `page`.
- `web/src/styles.css`, `web/src/print.css`.
- `web/src/save.ts`: download by object URL.
- `web/public/sw.js`.
- Tests: `render.test.ts`, `db.test.ts`.

Accept:

- [ ] Paste or drop `test/tour.md`: it renders, headings, lists, tables, code, task boxes.
- [ ] Reload, or kill and reopen the tab: the document is still there.
- [ ] Pasting a second document offers the bundle first, then replaces the session.
- [ ] The built `dist` works from `python3 -m http.server` as well as from the host.
- [ ] With the network off after one load, the app opens and works.
- [ ] PDF in Chrome, Firefox and Safari: selectable text, working links, no app chrome, light colors.
- [ ] No heading is the last line of a page, and code blocks and tables that fit are not split.
- [ ] The suggested filename is the document's name.
- [ ] Download markdown gives back the pasted bytes.
- [ ] A fixture of known injection attempts renders as text: `<script>`, `javascript:` links, event attributes, raw HTML.
- [ ] First load is at most 60 kB gzip, recorded in the log.
- [ ] `j`, `k`, `/` and `?` work as in the TUI, and every control is reachable by keyboard.
- [ ] The app makes no network request after load.
- [ ] `parseDocument` is imported from `src/core`, and the root package is unchanged (`git status` shows only `web/`).

## Phase 2: edit and versions

Change the text, and never lose an earlier one.

Files:

- `web/src/apply.ts`: `apply(doc, op, now, id)` for `edit`, `put`, `check`, `undo`, `redo`, `restore`, as the versions table in the spec.
- `web/src/apply.test.ts`.
- `web/src/Source.tsx`: CodeMirror 6, loaded on first use.
- `web/src/patch.ts`: common prefix and suffix, so an outside change lands as one small edit.
- `web/src/Versions.tsx`: the picker, top right.
- `web/src/atoms.ts`: `versions`.
- Tests: `patch.test.ts`.

Accept:

- [ ] Every row of the versions table is a test, with `now` passed in and no waiting.
- [ ] Typing for a minute makes one version, not hundreds.
- [ ] Undo and redo walk the versions and change none of them.
- [ ] An edit after undo appends at the tip, the undone versions are still in the picker.
- [ ] Checkpoint with a name: bold in the picker.
- [ ] Restore appends a copy and leaves every later version in place.
- [ ] Peek shows an old text with changed lines marked, and changes nothing.
- [ ] Any row downloads as markdown and as PDF without restoring.
- [ ] With 60 unnamed versions, 50 remain, and every named one remains.
- [ ] The stored text is byte equal to what was typed.

## Phase 3: threads

Comment on lines, alone, with no agent yet.

Files:

- `web/src/apply.ts`: `add`, `edit`, `archive`, `restore`, each appending an event with the next `seq`.
- `web/src/apply.test.ts`.
- `web/src/Margin.tsx`: threads beside their lines, draft, reply, edit, archive.
- `web/src/atoms.ts`: `store`, `rows`, keyed `thread`.

Accept:

- [ ] Click a line, type, submit: the thread sits beside that line after a reload.
- [ ] Select text first: the quote is stored.
- [ ] Reply, edit and archive work, archived threads leave the page.
- [ ] After the text changes, threads sit on the tracked lines, and lost ones are marked.
- [ ] Anchors come from `CommentStore.rebase` in `src/core`, not from new code.
- [ ] The PDF has no threads in it.

## Phase 4: relay

Requests in, the tab's answers out, nothing kept.

Files:

- `relay/package.json`, `relay/wrangler.jsonc`, `relay/tsconfig.json`.
- `relay/src/worker.ts`: route `/r/<token>/…` to a Durable Object.
  Host socket with the secret check, request ids, timeouts, limits.
- `relay/src/worker.test.ts`, with a fake tab on the socket.

Accept:

- [ ] A request reaches the fake tab as `{ id, method, path, query, body }`, and its answer comes back as the HTTP response with the same status and body.
- [ ] No tab: 503 at once.
- [ ] The tab drops mid-request: 503.
- [ ] A silent tab: 504 after 10 seconds, and 204 after 100 on `/wait`.
- [ ] A host socket with the wrong secret is refused, so a token holder cannot pose as the tab.
- [ ] A ninth pending call, a body over 1 MB, and call 121 in a minute are refused.
- [ ] No storage call and no log of a URL or a body (read in code, and a spy in the test).
- [ ] No CORS headers on any answer.
- [ ] `wrangler dev` runs it locally.

## Phase 5: connect

Paste the prompt, the agent answers comments and rewrites the document, live.

Files:

- `web/src/pipe.ts`: the socket to the relay, `on(request)` and `answer(id, reply)`, reconnect with backoff.
- `web/src/serve.ts`: maps each call to an op and each answer to a status and body, holds open waits, moves the cursor on ack.
- `web/src/apply.ts`: `read`, `list`, `wait`.
- `web/src/machine.ts`: `machine` and `never`.
- `web/src/link.ts`: the connection step, as the table in the spec, with its `run`.
- `web/src/parse.ts`: requests and the stored record, checked by hand.
- `web/src/agent.txt`: the instructions, also copied to the site root as `agent.txt`.
  `serve.ts` answers a `GET` on the room URL with it, filled in.
- `web/src/Connect.tsx`: the one-line prompt, copy, "new link", "agent listening" or "agent away", the plain-at-relay notice.
- `web/src/Page.tsx`: glow on lines changed by someone else.
- Tests: `serve.test.ts` against an in-memory pipe, `link.test.ts` with no real timer, `parse.test.ts`, a property test that the cursor never loses or repeats an event.

Accept:

- [ ] `curl <room URL>` prints the instructions with the URL, the name, the version and the open thread count filled in.
- [ ] Paste the one-line prompt into Claude Code and into Codex CLI: a comment in the tab gets a reply in its thread with no further typing in the terminal.
- [ ] The panel shows "agent listening" while a `wait` is open and "agent away" otherwise, and a comment made while away says so.
- [ ] No `GET` changes anything.
- [ ] `GET /wait` answers with events that carry id, line, quote, text and thread, and a `next` URL.
- [ ] A comment made while the agent is replying is in the very next answer.
- [ ] Plain `/wait` again, without the ack, returns the same events.
- [ ] Silence gives an empty 204 inside 100 seconds.
- [ ] The background loop from the prompt exits on the first comment.
- [ ] An agent left alone for an hour of silence is still looping (a recorded run).
- [ ] `PUT /doc` makes a version by the agent, the page updates, changed lines glow, threads stay on their lines.
- [ ] A `PUT` while the human types in the source keeps the cursor on its line, and the human's text is a version in the picker.
- [ ] A human edit shows up in `wait` as a `write` event.
- [ ] `GET /threads?since=<checkpoint name>` gives only later comments.
- [ ] Tab closed: every call gets 503, and the same calls work once the tab is back.
- [ ] "New link": the old token gets 503 from then on.
- [ ] With Connect never pressed, the app still makes no network request.

## Phase 6: take it with you

Files:

- `web/src/bundle.ts`: export and import of `<name>.bundle.json`.
- `web/src/App.tsx`: the menu entries, and drop of a bundle.
- Tests: `bundle.test.ts`.

Accept:

- [ ] Export, clear the site data, import: text, threads and every version are back.
- [ ] A bundle with a newer `v` is refused with a plain message.
- [ ] An agent following the prompt saves the document to `~/Downloads` with one `curl`.

## After that

Each gets its own spec pass first.

- Calls for archive, checkpoint and versions.
- MCP for chat apps: one fixed URL with a `join(room)` tool, tried only after the HTTP path is proven.
- Share with a person, with frames sealed between browsers.
- A relay address setting, so anyone can run the Worker themselves.
- The operator-runs-nothing transport, behind `pipe`.
- Site and relay deploys in CI.
- Only on a real complaint: a PDF library, read-only tokens, a sealing helper for the agent path, co-typing.

## Log

| date | phase | commit | note |
|---|---|---|---|
