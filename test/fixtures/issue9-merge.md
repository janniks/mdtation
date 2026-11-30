## Needs you now

1. **Merge engine PRs**:
   - [#18](https://github.com/example/repo/pull/18) env git through readGit, Sam approved
   - [#17](https://github.com/example/repo/pull/17) derived Graph type, Sam approved
   - [#19](https://github.com/example/repo/pull/19) one stored-run reader
   - then in order: [#14](https://github.com/example/repo/pull/14) stack follow, [#15](https://github.com/example/repo/pull/15) queue order, [#16](https://github.com/example/repo/pull/16) on-event.
     The three merged together pass the full check (2456 tests). After that I start cleanup slices 4 to 15.
   - Sam's [#3](https://github.com/example/repo/pull/3) last. I checked by applying its diff:
     #17 to #19 don't touch it, but #14, #15 and #16 each conflict with it (github.ts, tracker.ts, follow.ts, main.ts,
     services.ts). #3 is not ready (checks red, store migration, no approval), ours are. Pick: ours first, then
     Sam rebases #3 once, split in three. Plan posted on #3, plus the fix replies on #14 to #16.
2. **Clicks**: re-review to clear stale changes-requested on kit #147, #192, #191, #161, #163 and viewer #7 (threads
   are answered). Submit your pending review on kit #158. Retitle kit #153 to `test(client): cover account network
   mismatches and bare-key nonce address`, squash-merge, stop its stuck run. Redeploy the host for kit #265, #176, #155.
   Close viewer #2 (`/agent:stop` first). Merge viewer and third stacks bottom-up with merge commits.

## Review queue, most mergeable first
