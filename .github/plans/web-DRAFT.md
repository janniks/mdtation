# Web

Spec: `.github/specs/web-DRAFT.md`.
Status: draft, waits on the spec's open questions.
Questions 2 and 3 block phase 1, question 1 blocks phase 4, question 7 places phase 6.
Until phase 7, `serve` reads the built app from `web/dist` in a repo checkout.

## Rules for every phase

- One phase, one agent, one commit, patch changeset only when the npm package changes.
- Reuse `src/core`, never copy it into `web/`.
- `web/` is a private package with its own `package.json` and lockfile, like `site/`.
  No root script, CI step or `files` entry touches it before phase 7.
- Single-word names, one sentence per line in docs, no migration code.
- Root checks stay green: `npm run lint`, `fmt:check`, `typecheck`, `test`, `build`.
- Web checks: `npm run typecheck`, `npm test`, `npm run build` inside `web/`.

## Order

```
1 ─┬─ 2 ─┬─ 4 ── 7
   ├─ 3 ─┘
   └─ 5
6 (any time, touches no web file)
8 ── 9 ── 10 ── 11   (after v1, each needs a yes)
```

- After phase 1, phases 2, 3 and 5 can run at once by separate agents.
  They meet only in `web/src/app.tsx` and `web/src/styles.css`, keep those edits small.
- Phase 6 can run beside anything.
- v1 is phases 1 to 5.

## Phase 1: a live page

The file, rendered in a tab, following every change on disk.
Usable alone as a live preview of what the agent writes.

Files:

- `src/serve.ts`: `serve(file, opts)` on `node:http`, `127.0.0.1`, random port and token.
  Routes: `/` and assets from the built app, `GET /state`, `GET /stream`.
  Uses `follow` from `src/core/watch.ts` on the document's directory and on the comments directory, as the TUI does.
- `src/verbs.ts`, `src/bin.ts`: the `serve` verb, prints the link to stderr, opens the browser.
- `web/package.json`, `web/vite.config.ts`, `web/tsconfig.json`, `web/index.html`.
- `web/src/main.tsx`, `web/src/app.tsx`, `web/src/styles.css`.
- `web/src/link.ts`: the connection reducer and the stream reader (`fetch`, token header).
- `web/src/atoms.ts`: `link`, `snap`, `doc`, `store`.
- `web/src/render.ts`: `markdown-it` with `data-line` from `token.map`.
- `test/serve.test.ts`, `web/src/link.test.ts`, `web/src/render.test.ts`.

Accept:

- [ ] `bun src/bin.ts test/tour.md serve` opens a tab that shows the rendered tour.
- [ ] Saving the file in an editor updates the tab inside half a second, no reload, scroll position kept.
- [ ] Lines that changed glow once.
- [ ] A request without the token, or with a foreign `Host`, gets 403.
- [ ] The bridge serves only the file it was started with.
- [ ] Killing and restarting the bridge moves the tab through `retry` to `denied` (new token), with a plain message.
- [ ] `web/` builds, root checks stay green, the npm tarball is unchanged apart from `dist` code (`npm pack --dry-run`).

## Phase 2: threads

Comment in the tab, the agent sees it and answers live.

Files:

- `src/core/comment.ts`, `src/verbs.ts`: `Args.quote` passed through `add` to `create`.
- `src/serve.ts`: `POST /op` runs `run(file, verb, rest, args, who)` for `add`, `edit`, `archive`, `restore`, `mark`.
  Appends `open` on the first stream, `quit` when the last one closes.
- `web/src/thread.ts`: the thread reducer.
- `web/src/margin.tsx`: threads beside their lines, draft box, reply, edit, archive.
- `web/src/atoms.ts`: `rows`, keyed `thread` atoms.
- `test/serve.test.ts`, `web/src/thread.test.ts`.

Accept:

- [ ] Click a line, type, submit: `mdtation <file> list` prints it with the right `Line N`.
- [ ] Select text first: the quote is in the reference.
- [ ] `mdtation <file> watch` prints the comment as it lands, by the human's name.
- [ ] `mdtation <file> add "x" --re <id>` shows as a reply in the tab at once, styled as an agent.
- [ ] A comment made in the TUI shows in the tab, and the reverse.
- [ ] After the agent rewrites the file, threads sit on the tracked lines, lost ones are marked.
- [ ] `watch --until quit` returns when the tab closes.
- [ ] A failed post keeps the draft and says why.

## Phase 3: source edit

Toggle to the markdown source, type, the file follows.

Files:

- `src/serve.ts`: op `write` (text), saved with `atomic` from `src/core/store.ts`.
- `web/src/page.ts`: the page reducer (`view`, `edit`, `saving`).
- `web/src/source.tsx`: CodeMirror 6 from `@codemirror/state`, `view`, `commands`, and markdown highlighting.
  A gutter mark on lines with threads.
- `web/src/patch.ts`: common prefix and suffix, so a remote text lands as one small change.
- `web/src/page.test.ts`, `web/src/patch.test.ts`.

Accept:

- [ ] Typing saves to disk after a short pause, and the TUI on the same file reloads.
- [ ] The agent rewriting the file while the editor is open keeps the cursor on its line and undo intact.
- [ ] Comments stay on their lines through the tab's own edits.
- [ ] The file's bytes are exactly what was typed, no reformatting.
- [ ] The editor chunk loads only when the toggle is first used.

## Phase 4: checkpoints

Name a moment, come back to it.
Needs phase 3 for restore.

Files:

- `src/core/store.ts`: `checks(file)`, `check(file, name, text)`, text at `checks/<key>/<at>.md`.
- `src/serve.ts`: ops `check` and `revert`, `GET /check/<at>`.
  `check` also writes a named mark, so `list --since <name>` works.
- `web/src/check.ts`: the reducer.
- `web/src/checks.tsx`: the list, peek (old text rendered, changed lines marked through `track`), restore.
- `test/store.test.ts`, `web/src/check.test.ts`.

Accept:

- [ ] Checkpoint, edit, restore: the file is byte equal to the checkpoint.
- [ ] Restore makes a checkpoint of the current text first.
- [ ] `mdtation <file> list --since <name>` prints only comments after it.
- [ ] `mdtation <file> status` shows the mark by name.
- [ ] Peek changes nothing on disk.

## Phase 5: PDF

Files:

- `web/src/styles.css`: one `@media print` block with `@page` margins.
  The margin, toolbar and glow are hidden, code blocks and tables avoid page breaks.
- `web/src/app.tsx`: a PDF button calling `window.print()`, and a "with comments" option that prints threads as footnotes.

Accept:

- [ ] Chrome, Firefox and Safari save `test/tour.md` as a PDF with selectable text and working links.
- [ ] No app chrome on the page.
- [ ] Light colors in print whatever the theme.

## Phase 6: MCP

Files:

- `src/mcp.ts`: stdio server, one tool per verb, each a call to `run` or `watching` (table in the spec).
- `src/bin.ts`: `mdtation mcp`.
- `src/core/skill.ts`: one line on `serve`, one on `mcp`.
- `test/mcp.test.ts`.

Accept:

- [ ] `claude mcp add mdtation -- mdtation mcp` lists the tools.
- [ ] Each tool's output equals the CLI's `--json` output for the same arguments.
- [ ] `watch` returns the first batch, or empty after its timeout, with `next`.
  Calling again with `since: next` misses nothing and repeats nothing.
- [ ] The SDK is bundled by `tsdown`, `dependencies` in `package.json` are unchanged.

## Phase 7: ship in the package

Touches publishing, so it stands alone.

Files:

- `package.json`: `build` also builds `web/` into `dist/web`.
- `.github/workflows/ci.yml`, `publish.yml`: install and check `web/`.
- `README.md`: a short Web section.
- `.changeset/*.md`: patch.

Accept:

- [ ] A PR canary (`npx mdtation@<canary> test/tour.md serve`) works on a clean machine.
- [ ] The tarball grows by the app only, size noted in the PR.
- [ ] `publish.yml` still keys on `chore: version packages` and nothing else.

## After v1

Each is a spec pass of its own before any code.

### Phase 8: documents in the browser

- A `host` module in the tab: the same ops applied with `src/core` to IndexedDB, the same `Snap` out.
- Open, paste, drop a file, download the markdown.
- Hosted build of `web/`.
- Accept: the app works with no bridge, and every v1 acceptance line for threads and checkpoints holds against IndexedDB.

### Phase 9: relay and `join`

- A relay that fans out opaque frames per room.
- AES-GCM with the key from the link fragment, in the tab and in the CLI.
- `mdtation join <link> [file]`: mirrors text and store to disk, turns local changes into ops (`changes` from `src/core/comment.ts`, and file writes).
- Accept: an agent on another machine runs the normal verbs on the mirror, `watch` and `--since` included, and the relay log shows no plain text.

### Phase 10: share with a person

- A guest tab over the same relay, a name per person, who is here.
- Accept: two browsers comment on one document, a rewrite by one lands in the other with an automatic checkpoint first.

### Phase 11: co-typing

- Only on a real complaint.
- Yjs with `y-codemirror.next` over the relay, the file still written from the host.

## Log

| date | phase | commit | note |
|---|---|---|---|
