# Stream INTEGRATION — report

Scope: wire streams A–D into one running app without changing the shared
contract in `src/core/CONTRACT.md`, verify the whole, and record honest status.
Ownership exception: integration may edit project files to connect A–D output.

## What this stream changed

1. `tests/integration.test.ts` (new, 17 tests, written before wiring) — covers:
   quadratic demo + fraction traversal under the depth bound, export bundle
   (MathML/LaTeX/alt), export panel markup + button wiring, 400–1400 Hz
   playback band, exact coordinate speech + table parity, scrub bounds,
   accessible mechanics warning via the shared summary, reduced-motion parity,
   keyboard map, mirror snapshot/publish with a no-network grep.
2. `index.html` — export panel (`export-panel`, `-mathml-button`,
   `-latex-button`, `-alt-button`, `-copy-button`, read-only `export-output`
   textarea, `export-status`) and the on-demand `validation-speak` button.
3. `src/main.ts` — imported `exportTree`; element handles for the export
   panel; `exportBundle`/`refreshExport`/`showExport`/`copyExport` (clipboard
   with a select-the-text fallback); refresh on every `render()`; bound the four
   export buttons and `validation-speak` to `validationSummary(reportFor(...))`
   through the single existing live region.
4. `src/style.css` — `.export-output` / `.export-note` styles consistent with
   the fixed palette; no new motion.
5. Docs: `docs/STATUS.md` (A1–A20 with evidence), `docs/DEMO.md` (2:52 script),
   `docs/SUBMISSION.md` (claims, AI disclosure, video limit, no-submit note).

## Verification (actually run)

- `npx vitest run tests/integration.test.ts` → 17/17 pass.
- `npm test` → 22 files, 211 tests pass.
- `npm run build` → `tsc -b && vite build` succeeds; 65.46 kB JS
  (21.34 kB gzip), 11.31 kB CSS.

Nothing was submitted, published, purchased or sent over the network.

## Test-first note

The integration suite was written first; its initial run was 13 pass / 4 fail
(traversal assumption, missing export markup, missing export wiring, missing
`validation-speak` binding). Each failure was fixed in the owned wiring, then
the suite was green before the full run.

## Preserved stream contributions

No stream file logic was rewritten. A–D reports were read first; the only
changes to their outputs are wiring points (imports, element ids, listeners)
and the export panel markup/CSS. The contract's public types are untouched.

## Gaps and blocked items (recorded, not worked around)

- **A7 piecewise:** no piecewise construct or fallback exists in `src/`
  (grep for `piecewise` returns nothing). This is a real missing feature, not
  an unverified one.
- **A9 / A12 / A18 / A20:** need a real browser (and NVDA + JAWS for A9); the
  Vitest 4 environment here has no DOM and no browser. Recorded as `NOTRUN` in
  `docs/STATUS.md` rather than claimed.
- **A2 / A3 / A13 / A14:** unit-level evidence exists, literal browser-level
  conditions were not measured; recorded as `PARTIAL`.
- **Haptics:** tested as logic only; no device vibration was fired.
