# Morning report — review-1 (attempt 1)

Baseline inspected first: `npx vitest run` → **22 files / 211 tests pass**,
`npm run build` → **succeeds** (65.46 kB JS, 21.34 kB gzip, 11.31 kB CSS).
No `logs/review-1-*-verification.log` existed, so there was no earlier failed
check to resume; existing working code was not rewritten.

## A7 gap closed (the one unimplemented acceptance item)

`docs/STATUS.md` listed A7 as *unimplemented* (no piecewise construct, no
fallback). Now implemented test-first:

- `tests/review-piecewise.test.ts` — **16 new tests** (written before the
  feature; observed failing first).
- `src/ui/piecewise.ts` — new pure module: per-branch sampling that never
  bridges a discontinuity, exact unrounded one-sided coordinate rows, a
  mandatory fallback that withholds the sweep (`tones: []`) and speaks exact
  structure, plus a graph model with separate segments for drawing/scrubbing.
- `index.html` + `src/main.ts` — `graph-segments` layer, a keyboard-reachable
  "Piecewise example" button (`aria-pressed`, reset by the Reset button), and a
  guard **before `compileSeries`** so a piecewise document speaks the fallback
  instead of playing an implied slope. The shared coordinate table body renders
  the piecewise rows; the T announcement reports the actual row count.

Verification after the change: focused test file green, full suite green,
`tsc -b` clean, `npm run build` succeeds (captured in
`logs/review-1-1-verification.log`). No contract types, other streams' modules,
package manifests or network behaviour were changed.

## Status after this stream

- Now automated-verified: **A7** (unit level, as an implemented fallback).
- Already passing (unchanged): A1 (unit), A4–A6, A8 (unit), A10, A11, A15–A17,
  A19.
- Still PARTIAL (unit evidence only): A2, A3, A13, A14.
- Still NOTRUN / blocked here: **A9** (NVDA + JAWS in Firefox), **A12** (400 %
  zoom measurement), **A18** (console errors), **A20** (cold start), plus all
  screen-reader, vibration-hardware and human-user tests.

## Remaining blockers

1. No DOM/browser in this environment (Vitest 4 Node runner only) — the new
   piecewise button, SVG segments and live-region delivery were not exercised
   in a real browser.
2. A9 needs a declared browser + NVDA + JAWS pass/fail fixture; unavailable.
3. `docs/a11y.md` still shows A7 `AUTO PARTIAL`; that file is stream D's and was
   intentionally not edited.

## Verdict

Ready for human review of the automated criteria, with A7 moved from
unimplemented to unit-tested. No claim of completion: no screen-reader,
hardware, 400 % zoom, console-error, cold-start or user testing was run, and no
"first"/superiority claim is made anywhere.

## review-1 — attempt 2 (integration), actual changes

- Resumed attempt 1 (A7 piecewise fallback) and found its full suite was RED:
  `C-surface.test.ts` expected `coordinateTable(model.coefficients)`.
- Fixed in `src/main.ts` only: `renderCoordinates` now takes a narrowed
  `CoordinateModel` and calls `coordinateTable(model.coefficients)`; the call
  site supplies `coefficients ?? QUADRATIC_DEMO.coefficients`. Contract types
  untouched.
- New `tests/review-a13-authoring.test.ts` (3 tests) caught a real keyboard
  authoring crash: `scaffold()` in `src/ui/app.ts` returned the pre-insert tree
  for Sup/Sub/Root/Group/Func (`{ tree, focusId: add(...) }` evaluation order),
  so `focusNode` threw `unknown node: term-2`. Bugfixed by computing the child
  id before the return. No redesign.
- A13 evidence now covers a full authoring task (`x^2 = 4` from a blank
  document → MathML/LaTeX/alt text) through the documented keys and reducer.

### Verified this attempt

- `npx vitest run tests/review-a13-authoring.test.ts` → 3/3 pass.
- `npx vitest run tests/C-surface.test.ts tests/review-piecewise.test.ts` → 27/27 pass.
- `npx tsc -b` clean; `npm run build` succeeds (24 modules, ~69.8 kB JS / 22.8 kB gzip).

### Still NOTRUN / PARTIAL (not claimed)

- NOTRUN: A9 (NVDA + JAWS in Firefox), A12 (400 % zoom), A18 (console errors),
  A20 (cold start), screen-reader delivery, vibration hardware, user tests.
- PARTIAL: A2, A3, A14; A13 is reducer-level only (browser task not run).

**Status: ready for human review** for everything automatable here. No
"first"/superiority claims. After 16 Dec 18:00 UTC this stream is bugfix-only.

## review-2 (integration) — attempt 1, actual changes

Baseline inspected first: `npx vitest run` → **24 files / 230 tests pass**,
`npm run build` → succeeds (69.89 kB JS). No `logs/review-2-*-verification.log`
existed, so there was no failed independent check to resume; working code was
not rewritten. Historically passed work (A1, A4–A8, A10, A11, A15–A17, A19,
A7 piecewise fallback) was not repeated.

### Highest-priority unresolved item picked: A3 (all 16 node kinds render)

`docs/STATUS.md` recorded A3 as PARTIAL backed only by a *static read* of the
renderer switch. Now tested at module level, test-first:

- `tests/review-2-a3-render.test.ts` (**8 new tests**, written before running;
  observed 2 failing first) installs a deliberately small document stub and
  drives the **real** `renderMath` (`src/ui/math.ts`) over
  `buildKindShowcase()`, `buildQuadratic()` and hand-built fixtures. It asserts
  one element per node for all 16 `NODE_KINDS`, the accessible label per kind,
  fraction reading order (numerator → bar → denominator, bar `aria-hidden`),
  nested children preserved, selection marking, and the read-only mirror
  variant. It is **not** browser rendering; that stays NOTRUN.

### Real bug found and fixed (bugfix only)

`src/ui/math.ts` token branch (`Term`, `Op`, `Delim`, `Greek`, `Charge`,
`Arrow`, `State`, `Vector`, default) set `el.textContent = value || kind`,
which wiped the children content-rendered a moment before. Consequence on the
demo document: `x^2` lost its exponent and `5x` lost its fraction — **9 of 13
nodes were drawn**, and the instructor mirror received the same lossy surface.
Fix: append the token text node and then the rendered children (same pattern
already used by `Func`). No contract types, other streams' logic, package
manifests or network behaviour touched.

### Test results actually run this attempt

- `npx vitest run tests/review-2-a3-render.test.ts` → 8/8 pass (after the fix;
  2 of 8 failed before it).
- `npx vitest run` → **25 files / 238 tests pass**.
- `npx tsc -b` clean via `npm run build` → succeeds, 24 modules,
  69.94 kB JS (22.83 kB gzip), 11.31 kB CSS.

### Status after this stream

- PASS: A1 (unit), A3 (module, new), A4, A5, A6, A7, A8 (unit), A10, A11,
  A15, A16, A17, A19.
- PARTIAL: A2, A13 (reducer level), A14.
- NOTRUN (blocked here, not claimed): **A9** NVDA + JAWS in Firefox, **A12**
  400 % zoom, **A18** console errors, **A20** cold start, screen-reader
  delivery, vibration hardware, and all human-user testing.

### Remaining blockers

1. No browser/DOM in this environment (Vitest Node runner; dependencies fixed,
   no jsdom) — the stub test verifies tree-to-element structure only, so real
   layout, CSS, motion and live-region behaviour are unverified.
2. A9 needs a declared browser + NVDA + JAWS pass/fail fixture; unavailable.
3. A12/A18/A20 need a real browser session and a declared demo machine.

**Verdict: ready for human review** of the automated criteria — no claim of
completion, no "first"/superiority claim, and nothing was purchased, submitted
or sent over the network. After 16 Dec 18:00 UTC this stream is bugfix-only.

## review-3 (integration) — attempt 1, actual changes

Resumed with no failed independent check to inspect (`logs/review-3-1..3` are
gateway 503s only; no `logs/review-3-*-verification.log` existed). Baseline
re-measured: **25 files / 238 tests pass**, build succeeds. Nothing working was
rewritten and no contract type was touched.

### Items worked (both previously unmeasured)

- **A2** — new `tests/review-3-a2-nav.test.ts` (11 tests) exhaustively searches
  the eight documented cursor commands over four fixtures. Every node is
  reachable, every cursor state is tree-consistent and announced with depth and
  path, and the demo stays exactly at the published depth bound of 4 (a deeper
  document yields an accessible `depth-beyond-bound` warning). Measured worst
  case in the demo: **6 keys**, for exactly one node (`num`, the fraction
  numerator); the other 12 nodes are ≤ 5. The literal 5-key claim is therefore
  not met, and the test asserts the honest bounds rather than the literal one.
- **A14** — new `tests/review-3-a14-mirror.test.ts` (5 tests) measures the real
  `BroadcastChannel` path (Node 22) with two `MirrorBridge` instances driven by
  genuine `reduce()` transitions: publish→receive is well inside 100 ms, five
  consecutive changes all arrive in order, the final state is never coalesced
  away, the projection shows the post-action state, and the wire message carries
  no network primitive. Same-process only — cross-window browser latency NOTRUN.

### Results actually run

- `npx vitest run tests/review-3-a2-nav.test.ts tests/review-3-a14-mirror.test.ts` → 16/16 pass.
- `npx vitest run` → **27 files / 254 tests pass**.
- `npm run build` → succeeds, 24 modules, 69.94 kB JS (22.83 kB gzip), 11.31 kB CSS.
- No product source file needed changing; the only fixes were in my own new
  tests (`validateDepthBound` returns a report object; `CursorState` lives in
  `core/types`).

### Remaining blockers

- NOTRUN: A9 (NVDA + JAWS in Firefox), A12 (400 % zoom), A18 (console errors),
  A20 (cold start), cross-window mirror latency, screen-reader delivery,
  vibration hardware, human-user tests — no browser/DOM in this sandbox.
- A2 literal 5-key bound fails on one demo node (measured 6); closing it needs
  new cursor semantics in stream A, not an integration edit.
- Fidelity note for stream C: the mirror's “Haptic class” field shows the last
  cue that fired, so it can look stale after moving to a plain term.

**Verdict: ready for human review** of the automated criteria. No claim of
completion, no “first”/superiority claim; nothing purchased, submitted or sent
over the network. Bugfix-only after 16 Dec 18:00 UTC.

## review-4 (integration) — attempt 1, actual changes

Resumed after inspecting `docs/STATUS.md` and the current code. `logs/review-4-1..3`
are gateway 503s only and no `logs/review-4-*-verification.log` existed, so there
was no failed independent check to resume. Baseline re-measured before any edit:
**27 files / 254 tests pass**, `npm run build` succeeds. No working code was
rewritten and no contract type was touched (`git status` shows the only new
source-tree file is the new test below).

### Highest-priority unresolved item picked: A18 (zero console errors)

A18 was `NOTRUN` and never executed by any test — the 963-line shell boot was
only grepped as text. New `tests/review-4-a18-boot.test.ts` (**5 tests**) boots
the **real** `src/main.ts` against a small stub document whose id table is parsed
from the shipped `index.html` (so a missing markup id fails the test), spies
`console.error/warn/log` across the whole boot, stubs the timers to capture the
800 ms mirror heartbeat, and listens on a real `BroadcastChannel`.

Measured results: student boot throws nothing and logs nothing; `#expression`
gets `role="group"` + arrow-key label with rendered content; palette and
coordinate table render; the kind select holds `INSERTABLE_KINDS.length` options;
help-table action cells equal `helpRows()`; `#announcer`/`#status` are both
`aria-live="off"` in the default instrument mode (one owner per channel);
`documentElement.dataset.reducedMotion === "false"`; exactly one 800 ms heartbeat
is registered and publishes a schema-valid message with no `url`; the
`?mirror=1` window boots read-only without throwing. The shell passed on the
first honest run — all three failures met were in my own test (read-only stub
`id` field, a wrong `tr/th/td` element-count expectation, and a `.ts` dynamic
import extension that `tsc -b` rejects).

### Test results actually run this attempt

- `npx vitest run tests/review-4-a18-boot.test.ts` → 5/5 pass.
- `npx vitest run` → **28 files / 259 tests pass**.
- `npm run build` → succeeds, 24 modules, 69.94 kB JS (22.83 kB gzip), 11.31 kB CSS.

### Status after this stream

- A18: NOTRUN → **PARTIAL (module)** — the integrated boot path runs clean under
  the stub surface; a real browser console is still unmeasured.
- Unchanged, not repeated: A1, A2 (measured), A3, A4–A8, A10, A11, A13 (reducer
  level), A14 (same-process), A15–A17, A19.

### Remaining blockers (unchanged, not claimed)

1. No browser/DOM library/network here (Vitest 4 Node runner, fixed deps) — real
   paint, layout, `<dialog>`, speech delivery and console output stay NOTRUN.
2. **A9** NVDA + JAWS in Firefox needs the real AT matrix; **A12** 400 % zoom /
   320 CSS px reflow, **A18** real console, **A20** cold start need a browser
   session and a declared demo machine; **A2**'s literal 5-key bound still fails
   on one demo node (`num`, measured 6) and needs stream A cursor semantics;
   cross-window mirror latency, vibration hardware and all human-user tests
   remain unrun.

**Verdict: ready for human review** of the automated criteria. No claim of
completion, no “first”/superiority claim, nothing purchased or sent over the
network. Bugfix-only after 16 Dec 18:00 UTC.

## review-5 — A1 at integration level (attempt 1)
- Added `tests/review-5-a1-announce.test.ts`: drives the real keydown -> reduce -> Presenter
  path with a recording speech synthesizer. Verified one utterance per move, coalescing of
  rapid moves with the final node always announced, single-owner live region in screen-reader
  mode, silence in off mode, and `R` repeat with no stale text. No production code needed
  changes; the existing wiring passed.
- Verification: focused test 5/5; full suite 29 files / 264 tests passed; `npm run build` OK.
- Still NOTRUN (claim nothing more): screen-reader/hardware/user tests, real browser behaviour.
- Remaining: A2's literal 5-press reach (6 minimum in the demo tree) needs cursor-stream
  semantics; bounded alternative is already implemented. Details in `docs/streams/review-5.md`.

## review-7 (integration) — attempt 1, actual changes

Resumed with no failed independent check to inspect: `logs/review-7-1..3` are gateway 503s only
and no `logs/review-7-*-verification.log` existed. Baseline re-measured before any edit:
**31 files / 271 tests pass**, `npm run build` succeeds. Nothing working was rewritten, no
contract type or package manifest was touched, and review-6's in-tree A14 haptic-class fix was
verified as already green rather than redone.

### Item picked: A14 mirror speech-line fidelity

BUILD-SPEC-v1 §10 requires the mirror to show "the current speech line as text". `state.speechLine`
was only written by tree transitions, so every imperative announcement — `S` exact coordinates,
the vertex cue, `T` coordinate table, the piecewise fallback, stop/play notices, the mirror-preview
toggle — was spoken while the mirror kept showing the last structural sentence. This is the same
defect class as the sticky haptic class fixed in review-6.

New `tests/review-7-a14-mirror-speech.test.ts` (**5 tests**) boots the real `src/main.ts` against a
stub document whose ids are parsed from the shipped `index.html`, dispatches genuine keydown/click
events and listens on a real `BroadcastChannel`. It failed 4 of 5 first (one failure was my own
stub missing `scrollIntoView`; the other three were the real defect).

Fix, `src/main.ts` only:
- `announce()` sets `state.speechLine` before speaking, so the mirror follows every line.
- `publishMirror()` refreshes the inline preview and publishes only when the payload changed
  (`lastMirrorPayload`), so `announce()` + `render()` cannot double-post one change.

### Test results actually run this attempt

- `npx vitest run tests/review-7-a14-mirror-speech.test.ts` → 5/5 pass (after the fix).
- `npx vitest run` → **32 files / 276 tests pass**.
- `npm run build` → succeeds (see the log for exact sizes).

### Status after this stream

- A14 remains **PARTIAL**: publish/heartbeat, haptic class and speech line are covered at module
  level; the 100 ms latency figure and a real second viewport were not measured in a browser.
- Unchanged, not repeated: A1, A2 (measured), A3, A4–A8 (incl. A7 fallback), A10, A11, A13
  (reducer level), A15–A17, A18 (module), A19.
- **NOTRUN, not claimed:** A9 (NVDA + JAWS in Firefox), A12 (400 % zoom / 320 CSS px reflow),
  A18 (real browser console), A20 (cold start), cross-window mirror latency, vibration hardware,
  and all screen-reader and human-user testing.

### Remaining blockers

1. No browser/DOM library/network in this sandbox — stub-surface evidence only.
2. A9 needs the declared AT matrix; A12/A18/A20 need a browser session and a demo machine.
3. A2's literal 5-key bound fails on one demo node (`num`, measured 6) and needs stream A's
   cursor semantics. `docs/a11y.md` (stream D) still carries the older A14 wording.

**Verdict: ready for human review** of the automated criteria. No claim of completion, no
"first"/superiority claim, nothing purchased, submitted or sent over the network. Bugfix-only
after 16 Dec 18:00 UTC.
