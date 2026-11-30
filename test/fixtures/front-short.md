---
name: surgical
description: Keep changes narrow, small, and simple for human review and maintainability. Use when asked to be surgical or to aim for a surgical change, small diff, minimal diff, low LoC, low complexity, or human-reviewable work.
---

# surgical

Aim for few lines and low complexity together. Both exist so a human can review the diff by hand and maintain what remains.

Try to change only what the request asks for, leaving surrounding parts and others' work alone. The diff should touch as few files and lines as the task allows, without nearby reformatting, renaming, cleanup, or refactoring. When one aspect needs to change, avoid rewriting the whole.

A reader going line by line should be able to follow each diff on its own. A change should not spread past what fits a review by hand, and saving lines should not make the result harder to read.

Notes and descriptions around a change should stay as brief as the change itself.

Add a code comment only when the code would otherwise surprise a reader. Explain why, never what.
