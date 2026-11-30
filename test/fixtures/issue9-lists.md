## Not done yet

2. **Push the branches** (all local, tests green):
   - `fix/stack-follow` 84a385a7: stacked PRs follow their parent; a merged parent rebases the child
     and retargets the PR. Fixes what broke the stacked PRs. ([stack-follow-fix.md](notes/stack-follow-fix.md))
   - `fix/queue-order` a8078ccd: conflict resolves and almost-done runs go before new issues; `limits.sessions`
     caps model turns. Pick: default 2, not 4, since agents also build inside sessions. ([queue-order-build.md](notes/queue-order-build.md))
   Say "push all three". The loops keep running main until then.
3. **Explorer #8/#10, 3 behavior changes**: both rebased and pushed (#8 5539d1dd, #10 a31b8325; backups
   `backup/proj-5`, `-6-`), mergeable.
4. **Naming, 7 open questions**: posted with my picks as defaults
   ([comment](https://github.com/example/repo/issues/209#issuecomment-1)). Overrule any.
