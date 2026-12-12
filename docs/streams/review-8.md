# Review 8 — interaction sweep (A18 coverage)

## Scope
New test file only: `tests/review-8-interactions.test.ts` (11 tests).

No product source was changed this stream. Rationale: the sweep found no
product defect that a Node-level assertion could confirm; every failure seen
during development traced back to the stub harness (missing `select()`, no
`preventDefault`/`target` on synthetic events, and an asynchronous speech queue
read synchronously), not to `src/`.

## What is covered
Reuses the real-shell stub harness from `tests/review-7-a14-mirror-speech.test.ts`
and drives `bootShell()` through:

- structural keys (arrows, Enter, Tab/Shift+Tab, Escape) at the boundary nodes,
- all 16 insert kinds via the toolbar/command paths,
- value edit + value removal through the real `<form>` submit path,
- MathML / LaTeX / plain-text export and copy-to-clipboard, with `select()`,
- pack switching, piecewise toggle and graph scrub,
- settings (haptics, reduced motion), help open/close,
- mirror fallback when no popup is available,
- validation failure, reset, and the mirror heartbeat.

Every case asserts `b.errors` is empty, so a thrown handler or rejected promise
inside a real interaction path fails the test. That is the module-level analogue
of A18 ("zero console errors"), which still needs a browser session to close.

## Results
- `npx vitest run tests/review-8-interactions.test.ts` — 11/11 pass.
- `npx vitest run` — 33 files, 287 tests pass.
- `npm run build` — 24 modules; 70.08 kB JS (22.88 kB gzip), 11.31 kB CSS
  (3.14 kB gzip), 13.51 kB HTML.

## Status corrections this stream confirms
- **A7**: `src/ui/piecewise.ts` and the `PiecewiseSpec` / `piecewiseFallback` /
  `piecewiseGraphModel` / `togglePiecewise` path in `src/main.ts` exist and are
  exercised here, so the older "NOTRUN — no piecewise construct exists" row in
  `docs/STATUS.md` is stale. A7 is implemented; it remains module-tested only
  (no screen-reader session).
- **A18**: upgraded from "NOTRUN, no evidence" to "PARTIAL (module)". Handler
  exceptions across the interaction sweep are now observable; real console
  output in Firefox/Chrome is still NOTRUN.

## Still NOTRUN
A9 (NVDA/JAWS reading exported MathML), A12 (400 % zoom measurement), A20
(browser cold start), A2/A13 (full keyboard-only authoring task in a browser),
and all hardware/haptic/screen-reader/user testing.
