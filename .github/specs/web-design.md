# Web app design brief

Source: a read of `site/`, the `design/website-studies` worktree, `src/core/theme.ts`, and the owner's design feedback in past sessions (2026-11-15).
The live site on `main` is the chosen direction; the worktrees hold rejected and still-open explorations.
The site has no app-like UI, so toolbars, panels, popovers and print are new design in the same spirit.

## Base

- Plain CSS, variables as tokens, `light-dark()` layout as in `changeview-site/src/styles.css` lines 1 to 62.
- Light is the default; dark must work but is secondary.
- UI text is Inter; code and keys use `ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace`.
- No serif, nothing thin; weights 400, 500 and 600; headings 600 with tight tracking.
- One green accent, amber for comment marks.
- Easing `cubic-bezier(.2,.7,.2,1)`; durations 200 ms (hover), 300 ms (crossfade), 500 ms (sliding thumb).
- Motion uses transform and opacity only and honors `prefers-reduced-motion`.

## Shell tokens (from `site/app/globals.css`, light then dark)

- background: `oklch(0.985 0.005 85)`, `oklch(0.15 0.005 80)`.
- foreground: `oklch(0.2 0.01 60)`, `oklch(0.94 0.005 85)`.
- card: `oklch(1 0 0)`, `oklch(0.19 0.005 80)`.
- primary (green): `oklch(0.5 0.11 155)`, `oklch(0.82 0.13 150)`.
- muted fill: `oklch(0.95 0.006 85)`, `oklch(0.24 0.005 80)`.
- muted text: `oklch(0.5 0.01 60)`, `oklch(0.66 0.008 80)`.
- border: `oklch(0.9 0.008 80)`, `oklch(1 0 0 / 10%)`.
- destructive: `oklch(0.58 0.22 27)`, `oklch(0.7 0.19 22)`.
- mark (amber): `oklch(0.62 0.14 65)`, `oklch(0.82 0.13 80)`.
- ring: `oklch(0.6 0.1 155)`.
- Shadow ink is `rgba(20,22,28,a)`; active pill shadow `0 1px 2px rgba(20,22,28,0.08)`.
- Soft fill is ink at 3% to 5% (`color-mix(in oklab, var(--foreground) 4%, transparent)`).
- Radius base `0.625rem`; scale about 6, 8, 10, 14, 18, 22 px; nested radii must be concentric.

## Document tokens (from `src/core/theme.ts`, light then dark)

- page: `#f7f7f2`, `#1b1d1b`.
- text: `#293127`, `#e8e6df`.
- muted: `#66705f`, `#8a8f8a`.
- hint: `#586451`, `#b3b7b1`.
- panel: `#f1f3ed`, `#1f211f`.
- input: `#e5e9e0`, `#2a2d2a`.
- active: `#d6e3cf`, `#34402f`.
- border: `#818a7d`, `#5c615c`.
- heading 2: `#28736a`, `#9fdcd4`.
- agent blue: `#35658c`, `#9ec5e8`.
- badge green: `#547b48`, `#6f9e68`.
- warn and mark: `#806215`, `#e9d28a`.
- cursor line slab: `#edf0e8`, `#252725`.
- comment slab: `#e5ebdf`, `#303330`.
- fresh glow: `#e3efd9` to `#cfe2c3`, `#27332a` to `#3b4a38`.
- The change glow is the product's signature: up in 200 ms, hold 500 ms, fade over 1300 ms with smoothstep.

## Type

- UI small text 13 px; wordmark 15 px, weight 500, tight tracking.
- Body 14 px with relaxed leading in app chrome; the document column sets its own reading size.
- Section titles 24 to 30 px, weight 600, tight tracking.
- Inline code: muted fill, small radius, mono at 0.85em.

## Patterns

- Toolbar: a quiet top bar on the paper, no box, no shadow; pebble and wordmark left; 13 px muted labels.
- Pebble logo: a 15 by 18 px shape, `border-radius: 60% 45% 50% 35%`, rotated -20 degrees, sage `#708574`; SVGs in `.github/media/`.
- Buttons: soft chips, `rounded-xl`, 3% to 5% ink fill, no border or a 6% black border; no solid primary buttons.
- Feedback words ("Copied", "Saved") crossfade in place; size never changes.
- Show one or two actions plus a menu, never a row of many buttons.
- Segmented switch: full-round track at 5% ink with a white thumb and small shadow that slides in 500 ms.
- Links: no underline, muted text that moves to foreground in 200 ms.
- Cards: no borders, soft fill at 3%, two lines of text at most.
- Document page: a centered column of about 760 to 880 px on the document page color.
- Version picker, top right: soft pill; the popover is a soft-fill list with an active fill; rows for named checkpoints with restore and download.
- Comment threads: borderless soft-filled cards modelled on the TUI comment popup (mono header "comment, Ln 13", body, hint footer); agent replies in agent blue; fresh replies glow then settle.
- Connect panel: one short sentence plus the mono prompt chip with "Copied" in place; connection state and the relay note as one quiet muted line.
- Empty state: a soft panel with one title and one action; never a dashed drop box or placeholder text.
- Print: light colors, no app chrome, ink on white, Inter for text, mono for code.

## Voice

- Sentence-case titles, short plain sentences, second person, keys in backticks.
- Examples from the site: "Comment on the plan, not the chat", "Chat scrolls away. Documents don't.", "Try it on your next plan".
- No "once" or "the one" phrasing.

## Rules from the owner

- Never `·` or `|` as separators.
- One or two things per block, never three; no hairline section labels or kickers.
- "super clean, super minimal", "soft subtle cute", "zen".
- Buttons "low contrast, soft, not thin".
- No layout shift: nothing grows on click or hover; hover-only detail sits in reserved space.
- No sharp corners; full rounds only on small pills and switches.
- Never one-sided borders; fewer borders, smaller and lower contrast is the safe direction.
- Hover and selection never change font weight.
- Motion has a job; no pulsing dots or ripple status lights.
- No odd arrows such as ↗, no loud call-to-action buttons, no decorative images, no empty placeholder panels.
- Mockups and document styling stay close to the real terminal tool.

## Not settled

- The logo: the pebble is the current pick, not final.
- Dark mode exists as tokens on the site but its toggle is hidden.
