---
"mdtation": patch
---

Changed: `/` now finds in the file, as in less and vim, and the command palette moved to `:`; `:42` still goes to line 42. Every match is highlighted; lowercase ignores case, a capital makes it exact. `n` and `N` step to the next and previous match and wrap at the ends; Escape puts the highlight away. The find prompt sits on the status row and searches as you type, with a count; Escape goes back to where you were.
