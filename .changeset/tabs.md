---
"mdtation": patch
---

Several files open as tabs: `mdtation a.md b.md`. `t` and `T` switch, `3t` goes to the third, `x` closes one.

A strip of tab names under the menu bar; a dot marks a tab that changed in the background or has unsaved edits.

`O` opens files: one list of the open tabs and the files next to the page, with fuzzy matching; folders can be walked. `mdtation docs/`, or no argument, starts there.

`gt`, `gT` and `3gt` work as in vim; `:n`, `:p`, `:e`, `:b`, `:d` as in `less` and vim.

A `+` after the last tab opens the opener on click.

The opener finds markdown files in subfolders too, matching on the path (`spsea` finds `specs/search.md`); in a git repo it follows `.gitignore`.

Each tab keeps its own place, search hit, unsaved edits and new-comment notice; closing one with unsaved edits asks twice (`x`, or `:d`), and quitting says how many tabs have them.

A file and a link to it are one tab. A click outside a popup closes it as escape does.

A mistyped verb after the files (`mdtation a.md lsit`) is named as such, and the first file that cannot be read is the one reported.
