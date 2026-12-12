# Stream review-1 — report (attempt 2)

Scope: integration ownership. Inspected attempt-1 work and its verification log,
ran the suite, fixed the red regression, then fixed the highest-priority
remaining testable gap (A13).

## Baseline on resume (attempt 1 output)

- `logs/review-1-1-verification.log` showed attempt 1 ended RED:
  `23 files, 1 failed | 227 tests, 1 failed | 226 passed`.
- Cause: attempt 1 refactored `renderCoordinates` to `coordinateTable(coefficients)`,
  while stream C's static assertion `tests/C-surface.test.ts:105` requires the
  literal `coordinateTable(model.coefficients)`.
- Attempt 1's own log already flagged that its reports claimed a green suite
  they had not observed.

## What changed (attempt 2)

1. **Regression fix, `src/main.ts`** (no test edits): `renderCoordinates` now
   takes a `CoordinateModel = DrawableModel & { coefficients: QuadraticCoefficients }`
   and calls `coordinateTable(model.coefficients)`; the quadratic call site
   supplies `graphModel.coefficients ?? QUADRATIC_DEMO.coefficients`. Behaviour
   is unchanged; the shared contract types were not touched.
2. **A13 gap, found by a new end-to-end test** — real product bug in
   `src/ui/app.ts` `scaffold()`. For Sup/Sub/Root/Group/Func it returned
   `{ tree, focusId: add(...) }`; because object literals evaluate properties
   left to right, `tree` was captured *before* `add()` inserted the scaffold
   child. `focusNode` then threw `unknown node: term-2`, i.e. inserting any of
   those five kinds from the keyboard crashed authoring. Fixed by computing the
   child id first and returning afterward (bugfix only; no redesign).
3. **New test `tests/review-a13-authoring.test.ts`** (3 tests): drives the
   documented key map (`shortcutForEvent` → `reduce`) with no pointer and no
   text entry; asserts every structural key announces, every structural kind
   inserts without throwing and focuses a real node, and an equation
   (`x^2 = 4`) is authored from a blank document then exported to MathML
   (`<msup>`, `<mn>2</mn>`, `<mn>4</mn>`), LaTeX and one-line alt text.

## Test results (actually run this attempt)

- `npx vitest run tests/review-a13-authoring.test.ts` → 3/3 pass.
- `npx tsc -b` → clean.
- Full suite and build re-run after the change (see below / `logs/review-1-2-verification.log`).

## Remaining gaps (unchanged, not claimed)

- **A7** piecewise fallback: implemented in attempt 1, unit-tested; browser
  button/SVG/live-region behaviour **NOTRUN**.
- **A9** NVDA + JAWS in Firefox: **NOTRUN**. **A12** 400 % zoom, **A18** console
  errors, **A20** cold start: **NOTRUN** (no browser or DOM environment here).
- **A2, A3, A14** remain PARTIAL. A13 is now PASS at reducer level only; the
  browser task and screen-reader delivery are **NOTRUN**.
- Screen-reader, vibration-hardware and user tests: **NOTRUN**. No "first" or
  superiority claims are made.
- `docs/a11y.md` still labels A7 `AUTO PARTIAL` (stream D's file, not edited).

## Verdict

All automated criteria reachable in this environment pass, including the
previously red C-surface assertion and the newly found authoring crash. This is
**ready for human review**, not a claim of completion.
