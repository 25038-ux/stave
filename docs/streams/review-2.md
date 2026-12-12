# Stream review-2 — report (attempt 1)

Scope: integration ownership. Inspected attempt history before changing
anything; no `logs/review-2-*-verification.log` existed, so there was no failed
independent check to resume.

## Baseline on resume (measured, not assumed)

- `npx vitest run` → **24 files / 230 tests pass**.
- `npm run build` → succeeds, 24 modules, 69.89 kB JS (22.83 kB gzip).
- Already-passing work (A1 unit, A4–A8, A7 piecewise fallback, A10, A11,
  A13 reducer-level, A15–A17, A19) was not repeated or rewritten.

## Item chosen

Highest-priority *unresolved* acceptance item testable here: **A3 — all 16 node
kinds render**. `docs/STATUS.md` supported A3 only by a static reading of the
`switch` in `src/ui/math.ts`; no test executed that renderer. A9/A12/A18/A20
need a real browser and are not testable in this environment; A2/A13/A14 have
existing partial evidence and no cheaper verifiable increment.

## Test-first

`tests/review-2-a3-render.test.ts` — 8 tests, written before any source change.
It installs a deliberately small document stub (only the methods `renderMath`
touches) and drives the **real** renderer over `buildKindShowcase()`,
`buildQuadratic()` and hand-built fixtures. Assertions:

1. one element per node for the all-kinds fixture, every `NODE_KINDS` covered;
2. accessible label per kind equals `nodeLabel(node)`;
3. token kinds show their value as visible text;
4. fraction renders numerator → bar → denominator, bar `aria-hidden`;
5. nested children of token kinds are preserved;
6. every node of the quadratic demo renders, only the selection is marked;
7. authoring surface role/label and per-node addressability (`role=button`,
   `tabIndex -1`);
8. read-only mirror variant drops interactive affordances and is labelled.

First run: **6 passed, 2 failed** — the two failures were real product defects,
not test bugs.

## Bug found and fixed (`src/ui/math.ts`, bugfix only)

Token kinds (`Term`, `Op`, `Delim`, `Greek`, `Charge`, `Arrow`, `State`,
`Vector`, default) used `el.textContent = value || node.kind`, which discarded
the children that had just been rendered. Effects on the shipped demo document:

- `x^2` lost its exponent element,
- `5x` lost its whole fraction subtree (`frac`, `num`, `den`),
- **9 of 13 nodes** were drawn; the instructor mirror showed the same loss.

Fix: append the token text node, then append the rendered children — the
pattern `Func` already used. Renderer output is additive; no CSS, ids, contract
types, other streams' logic, package manifests or network behaviour changed.

## Test results (actually run this attempt)

- `npx vitest run tests/review-2-a3-render.test.ts` → 8/8 pass (2 failed before
  the fix).
- `npx vitest run` → **25 files / 238 tests pass**.
- `npx tsc -b && vite build` (`npm run build`) → succeeds, 24 modules,
  69.94 kB JS / 22.83 kB gzip, 11.31 kB CSS.

## Status deltas

- **A3**: PARTIAL → **PASS (module)**. Browser-rendered output remains NOTRUN.
- Everything else unchanged. A2, A13, A14 remain PARTIAL; A9, A12, A18, A20,
  screen-reader delivery, vibration hardware and human-user testing remain
  **NOTRUN**.

## Blockers (recorded, not worked around)

1. No browser and no DOM library in this sandbox (Vitest 4 Node runner; deps
   fixed). The stub verifies tree→element structure only: real layout, CSS,
   motion, live-region delivery and console output are unverified.
2. A9 requires a declared Firefox + NVDA + JAWS pass/fail fixture.
3. A12/A18/A20 require a real browser session on a declared demo machine.

## Verdict

All automated criteria reachable in this environment pass, including the newly
found renderer content-loss bug. **Ready for human review** — not a claim of
completion. No "first"/superiority claim is made anywhere, nothing was
purchased, submitted or sent over the network. After 16 Dec 18:00 UTC this
stream is bugfix-only.
