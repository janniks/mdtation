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
- Root checks stay green: `npm run lint`, `fmt:check`, `typecheck`, `test`, `build`.
- In `web/` and `relay/`: `npm run typecheck`, `npm test`, `npm run build`.

## Order

```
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

## Phase 1: paste, read, PDF

A static page that turns pasted markdown into a clean document and a good PDF, and keeps it offline.

Files:

- `web/package.json`, `web/vite.config.ts`, `web/tsconfig.json`, `web/index.html`.
- `web/src/main.tsx`, `web/src/App.tsx`, `web/src/ui.tsx`.
- `web/src/Page.tsx`: the rendered document, or the paste and drop target when empty.
- `web/src/render.ts`: `markdown-it`, `data-line` from `token.map`, no raw HTML.
- `web/src/db.ts`: one IndexedDB record for the session, `load` and `save`.
- `web/src/atoms.ts`: `doc`, `text`, `page`.
- `web/src/page.ts`: the page reducer.
- `web/src/styles.css`, `web/src/print.css`.
- `web/src/save.ts`: download by object URL.
- `web/public/sw.js`.
- Tests: `render.test.ts`, `db.test.ts`, `page.test.ts`.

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
- [ ] A `<script>` or a `javascript:` link in the markdown does nothing.
- [ ] The app makes no network request after load.
- [ ] `parseDocument` is imported from `src/core`, and the root package is unchanged (`git status` shows only `web/`).

## Phase 2: edit and versions

Change the text, and never lose an earlier one.

Files:

- `web/src/apply.ts`: `apply(doc, op)` for `write`, `check`, `undo`, `redo`, `restore`, with the burst rule and the keep rule.
- `web/src/apply.test.ts`.
- `web/src/Source.tsx`: CodeMirror 6, loaded on first use.
- `web/src/patch.ts`: common prefix and suffix, so an outside change lands as one small edit.
- `web/src/Versions.tsx`: the picker, top right.
- `web/src/atoms.ts`: `versions`.
- Tests: `patch.test.ts`.

Accept:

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
- `web/src/thread.ts`: the thread reducer.
- `web/src/atoms.ts`: `store`, `rows`, keyed `thread`.
- Tests: `thread.test.ts`.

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
- `web/src/link.ts`: the link reducer.
- `web/src/agent.txt`: the instructions, also copied to the site root as `agent.txt`.
  `serve.ts` answers a `GET` on the room URL with it, filled in.
- `web/src/Connect.tsx`: the one-line prompt, copy, "new link", "agent listening" or "agent away", the plain-at-relay notice.
- `web/src/Page.tsx`: glow on lines changed by someone else.
- Tests: `serve.test.ts` against an in-memory pipe, `link.test.ts`.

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
