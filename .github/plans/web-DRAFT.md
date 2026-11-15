# Web

Spec: `.github/specs/web-DRAFT.md`.
Status: draft, waits on the spec's open questions.
Question 3 shapes phase 1, question 4 phase 2, questions 1, 2 and 5 phases 4 and 5.

## Rules for every phase

- One phase, one agent, one commit.
- A patch changeset only when the CLI changes (phases 5, 6, 7).
- Reuse `src/core`, never copy it.
- `web/` and `relay/` are private packages with their own lockfiles, like `site/`.
  No root script, workflow or `files` entry touches them.
- Layout as `changeview-site/src`: PascalCase components, lowercase single-word modules, tests beside the source.
- Single-word names, one sentence per line in docs, no migration code.
- Root checks stay green: `npm run lint`, `fmt:check`, `typecheck`, `test`, `build`.
- In `web/` and `relay/`: `npm run typecheck`, `npm test`, `npm run build`.

## Order

```
1 ─┬─ 2 ─┬─ 6 ── 7
   └─ 3 ─┤
4 ───────┴─ 5
```

- Phase 1 alone is something to use and show: paste, read, PDF.
- Phases 2 and 3 run at once after 1.
  They meet in `web/src/App.tsx`, `atoms.ts` and `styles.css`, keep those edits small.
- Phase 4 runs beside anything from the start, it touches no web file.
- Phase 5 needs 3 and 4.
- Phase 6 needs 2 and 5.
- Phase 7 needs 6.
- v1 is phases 1 to 7.

## Phase 1: paste, read, PDF

A static page that turns pasted markdown into a clean document and a good PDF, and keeps it offline.

Files:

- `web/package.json`, `web/vite.config.ts`, `web/tsconfig.json`, `web/index.html`.
- `web/src/main.tsx`, `web/src/App.tsx`, `web/src/ui.tsx`.
- `web/src/Page.tsx`: the rendered document, or the paste and drop target when empty.
- `web/src/render.ts`: `markdown-it`, `data-line` from `token.map`, no raw HTML.
- `web/src/db.ts`: the IndexedDB wrapper (`docs`, `versions`, `events`).
- `web/src/atoms.ts`: `doc`, `text`, `page`.
- `web/src/page.ts`: the page reducer.
- `web/src/styles.css`, `web/src/print.css`.
- `web/src/save.ts`: download by object URL.
- `web/public/sw.js`, `web/public/manifest.json`.
- Tests: `render.test.ts`, `db.test.ts`, `page.test.ts`.

Accept:

- [ ] Paste or drop `test/tour.md`: it renders, headings, lists, tables, code, task boxes.
- [ ] Reload: the document is still there.
- [ ] With the network off after one load, the app opens and works.
- [ ] PDF in Chrome, Firefox and Safari: selectable text, working links, no app chrome, light colors.
- [ ] No heading is the last line of a page, and code blocks and tables that fit are not split.
- [ ] The suggested filename is the document's name.
- [ ] Download markdown gives back the pasted bytes.
- [ ] A `<script>` or a `javascript:` link in the markdown does nothing.
- [ ] Nothing is loaded from another origin.

## Phase 2: edit and versions

Change the text, and never lose an earlier one.

Files:

- `src/core/host.ts`: `apply(doc, op)` for `write`, `check`, `undo`, `redo`, `restore`, with the burst rule.
- `src/core/wire.ts`: `Op`, `Version` and event types.
- `test/host.test.ts`.
- `web/src/Source.tsx`: CodeMirror 6, loaded on first use.
- `web/src/patch.ts`: common prefix and suffix, so an outside change lands as one small edit.
- `web/src/Versions.tsx`: the picker, top right.
- `web/src/atoms.ts`: `versions`.
- Tests: `patch.test.ts`.

Accept:

- [ ] Typing for a minute makes one version, not hundreds.
- [ ] Undo and redo walk the versions and change none of them.
- [ ] An edit after undo appends at the tip, the undone versions are still in the picker.
- [ ] Checkpoint with a name: bold in the picker, and a named mark is in `file.marks`.
- [ ] Restore appends a copy and leaves every later version in place.
- [ ] Peek shows an old text with changed lines marked, and changes nothing.
- [ ] Any row downloads as markdown and as PDF without restoring.
- [ ] With 250 unnamed versions, 200 remain, and every named one remains.
- [ ] The text in the store is byte equal to what was typed.

## Phase 3: threads

Comment on lines, alone, with no agent yet.

Files:

- `src/core/host.ts`: `apply` for `add`, `edit`, `archive`, `restore`, each appending an event with the next `seq`.
- `test/host.test.ts`.
- `web/src/Margin.tsx`: threads beside their lines, draft, reply, edit, archive.
- `web/src/thread.ts`: the thread reducer.
- `web/src/atoms.ts`: `store`, `rows`, keyed `thread`.
- Tests: `thread.test.ts`.

Accept:

- [ ] Click a line, type, submit: the thread sits beside that line after a reload.
- [ ] Select text first: the quote is stored.
- [ ] Reply, edit and archive work, archived threads leave the page.
- [ ] After the text changes, threads sit on the tracked lines, and lost ones are marked.
- [ ] The comment json equals what the CLI's `CommentStore.toJSON()` writes for the same actions.
- [ ] The PDF has no threads in it.

## Phase 4: relay and seal

The pipe, with no product on it yet.

Files:

- `relay/package.json`, `relay/wrangler.jsonc`, `relay/tsconfig.json`.
- `relay/src/worker.ts`: route `/r/<room>` to a Durable Object, forward each message to the other sockets, limits.
- `relay/src/worker.test.ts`.
- `src/core/seal.ts`: `keys(secret)`, `seal`, `open`, with WebCrypto.
- `test/seal.test.ts`.
- `src/pipe.ts`: the CLI side, `send` and `on` over the built-in WebSocket, reconnect with backoff.
- `web/src/pipe.ts`: the tab side, same interface.

Accept:

- [ ] Two sockets in one room get each other's bytes unchanged, a third room gets nothing.
- [ ] A frame sealed in Node opens in the browser and the reverse.
- [ ] A frame with a wrong key or a changed byte fails to open.
- [ ] The Worker makes no storage call and logs no payload (read in code, and in a test with a spy).
- [ ] A ninth socket, a frame over 1 MB, and a flood are refused.
- [ ] A browser upgrade from another origin is refused.
- [ ] `wrangler dev` runs it locally.

## Phase 5: connect

Paste the prompt, the agent answers comments live.

Files:

- `web/src/host.ts`: opens frames, runs `apply`, saves, seals the reply, holds `wait` calls, moves the cursor on ack.
- `web/src/link.ts`: the link reducer.
- `web/src/Connect.tsx`: the panel with the prompt, copy, "new link", and who is connected.
- `src/core/host.ts`: `apply` for `read`, `list`, `wait`.
- `src/remote.ts`: `read`, `add`, `wait`, `status`, with retry until ack.
- `src/bin.ts`: a first argument starting with `https://` goes to `remote.ts`.
- `src/core/skill.ts`: a short remote section.
- Tests: `test/remote.test.ts` against an in-memory pipe, `link.test.ts`.

Accept:

- [ ] Copy the prompt into Claude Code: a comment in the tab gets a reply in its thread with no further typing in the terminal.
- [ ] `wait` prints one JSON line per event with id, line, quote, text and thread.
- [ ] A comment made while the agent is replying is returned by the very next `wait`.
- [ ] A `wait` killed before its ack returns the same events again.
- [ ] Silence gives `{"event":"idle"}` and exit 0 inside 100 seconds.
- [ ] `wait --for 0` in the background exits on the first comment.
- [ ] An agent left alone for an hour of silence is still looping (a recorded run).
- [ ] Tab closed: `wait` keeps waiting, `add` retries, then exits 3 with a plain message, and works on the next try once the tab is back.
- [ ] Tab reloaded mid-reply: the reply arrives once.
- [ ] The relay's traffic shows no plain text (captured in the test).
- [ ] The app with Connect never pressed makes no network request.

## Phase 6: rewrite and the rest

The agent changes the document, and has the full verb set.

Files:

- `src/remote.ts`: `put`, `list`, `edit`, `archive`, `restore`, `check`, `versions`, `watch`, `read --plain`.
- `web/src/host.ts`: the same ops routed to `apply`.
- `web/src/Page.tsx`: glow on lines changed by someone else.
- `web/src/Versions.tsx`: the author on each row.
- Tests: `test/remote.test.ts`.

Accept:

- [ ] `put doc.md` makes a version by the agent, the page updates, changed lines glow.
- [ ] Threads stay on their lines through the rewrite.
- [ ] A `put` while the human is typing in the source keeps the cursor on its line, and the human's text is a version in the picker.
- [ ] `list --since <checkpoint name>` prints only later comments.
- [ ] Each verb's output matches the local CLI's for the same state.
- [ ] A human edit shows up in `wait` as a `write` event.

## Phase 7: take it with you

Files:

- `web/src/bundle.ts`: export and import of `<name>.mdtation.json`.
- `src/remote.ts`: `get [dir]`.
- `src/verbs.ts`, `src/bin.ts`: `unpack <bundle> [dir]`.
- Tests: `bundle.test.ts`, `test/verbs.test.ts`.

Accept:

- [ ] Export, clear the site data, import: text, threads and every version are back.
- [ ] `mdtation '<link>' get ~/Downloads` writes the markdown and the bundle.
- [ ] After `unpack`, `mdtation <name>.md list` prints the same comments, and the TUI shows them.
- [ ] A bundle from a newer `v` is refused with a plain message.

## After v1

Each gets its own spec pass first.

- Share with a person: a guest tab on the same room, a name per person, who is here.
- MCP: `mdtation mcp '<link>'`, one tool per verb.
- Operator runs nothing: the same sealed frames over public relays, behind `pipe`, plus a relay address setting.
- Site and relay deploys in CI.
- Only on a real complaint: a PDF library, read-only links, co-typing, a local bridge, direct connections.

## Log

| date | phase | commit | note |
|---|---|---|---|
