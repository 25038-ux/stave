# STAVE status — acceptance tests A1–A20

> **RESTORE NOTE (pass 39).** This file was accidentally overwritten while appending
> the review-40 addendum; no copy existed in the repo, `logs/` or `/tmp`, and there is
> no VCS checkout to restore from. The table below was re-typed from the verbatim
> read of the file made earlier in the same session. The row for **A20 was not in
> that read and could not be recovered** — it is flagged below and must be
> re-established from the tests. The per-review addenda for reviews 12–38 were also
> lost; only review-40 survives. Treat the evidence cells as a faithful but
> unverified transcription until they are re-checked against `tests/`.

Evidence base (as of the last full run, pass 188): `npm test` → 171 files, 1346
tests passing; `npm run build` → `tsc -b && vite build` succeeds (172.76 kB JS /
54.91 kB gzip, 30.80 kB CSS / 7.01 kB gzip); `sh /control/gate.sh` → cold 70 ms,
no page errors, no external requests, no axe findings (the gate needs `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`
in this sandbox, where the browsers are not in Playwright's default cache).
The three-minute demo script's key sequence is pinned by
`tests/review-43-demo-path.test.ts` and `tests/review-67-demo-commit-return.test.ts`,
which drive the reducer and also fail if `docs/DEMO.md` stops naming the keys that
reach the denominator.
Statuses are deliberately conservative. Anything that requires a real browser,
a real screen reader, or real hardware is `NOTRUN`, even where the underlying
logic is unit-tested.

| ID  | Verdict | Evidence |
|-----|---------|----------|
| A1  | PASS (unit) | Every structural move announces: `tests/C-app.test.ts` “announces every structural move and never leaves the tree”, `tests/A-cursor.test.ts` “announces node, depth and path as deterministic data”. Live screen-reader delivery not run. |
| A2  | PARTIAL (measured) | Review-3 measured it exhaustively (`tests/review-3-a2-nav.test.ts`, BFS over the 8 structural commands, 4 fixtures): every node reachable, no trap, worst case in the demo fixture **6 keys** for exactly one node (`num`, the fraction numerator); 12 of 13 demo nodes ≤ 5. Review-10 adds an additive operand scan (`N` / `Shift+N`; `tests/review-10-a2-operand-scan.test.ts`) and reruns the exhaustive BFS over all 8 commands **plus** both scans on the same 4 fixtures: every node still reachable, no trap, and **all 13 demo nodes ≤ 5 keys** (worst case 4; `num` is 3). The arrows-only cost map is pinned in the test at 6 keys for `num`, so the fixed fixture and existing navigation were not retuned. What exists: O(1) `focusNode` direct access (`tests/A-cursor.test.ts` “supports bounded direct focus…”), DFS reachability of every fixture node (`tests/integration.test.ts` “reaches every demo node…”), and a published depth bound `DEMO_MAX_DEPTH = 4` announced when exceeded (`tests/A-validate.test.ts`). Keyboard-only/AT walkthrough remains MANUAL NOTRUN. Pass 121 re-measured the same BFS through `shortcutForEvent` + `reduce` on all four fixtures with the reduced key set (arrows, Enter, Shift+Enter, Escape, Tab/Shift+Tab, `n`, `N`, Home): every node reachable, no trap, depth always correct; on the quadratic `num` is **1** key and the worst node **3** (`tests/review-121-home-form-controls.test.ts`), so the six-key route is gone and the fixture is unchanged. The same pass released `Home` on form controls (radio, select, range, checkbox): it used to reset the cursor and pull focus to the equation while the control's value stayed put. Pass 145 re-ran the same route in headless Chromium on the built document: from the root `Shift+Enter` lands on `num` (depth 4) in one press with focus still on `#expression`, and the fixture is untouched. Pass 169 re-measured the same route and pinned it as a regression: `tests/review-169-a2-quadratic-route.test.ts` BFSes `shortcutForEvent` + `reduce` over the help table's documented keys (arrows, Enter, Shift+Enter, Escape, Tab/Shift+Tab, `n`, `N`, Home) on all four fixtures and asserts `num` = 1 key, the worst quadratic node (`plus`) = 3 keys, the arrows-only `num` = 6 keys and the 13-node fixture unchanged; removing the `deepest` route fails 4 of its 9 tests. Measured worst cases elsewhere, recorded not required: chemistry 6 (`chem-water-o`), mechanics 4, showcase 15 (`k-state`) — on a wide tree `deepest` only descends and Home only returns, so those bounds match the arrows-only route. Keyboard-only/AT walkthrough is still MANUAL NOTRUN. |
| A3  | PASS (module) | All 16 `NODE_KINDS` render through the real renderer: `tests/review-2-a3-render.test.ts` (8 tests) asserts one element per node of the all-kinds fixture, the accessible label per kind, fraction numerator/bar/denominator order, nested children preserved, and the read-only mirror variant. All three speech registers cover all 16 kinds (`tests/B-speech.test.ts`). Real browser visual output is **NOTRUN** (no DOM/browser here; the test uses a minimal document stub). |
| A4  | PASS (unit) | Prosody queue with 90 ms structural gaps: `tests/B-speech.test.ts` (queue FIFO, gap, coalescing, cancellation). Audible output not listened to. |
| A5  | PASS | Inclusive 400–1400 Hz band: `tests/B-sonify.test.ts` “uses an inclusive 400-1400 Hz hard limit”; `tests/integration.test.ts` “keeps every sonification tone inside the 400-1400 Hz band”. |
| A6  | PASS | Exact coordinates spoken, not sonified approximations: `tests/B-sonify.test.ts` “speaks exact values rather than sonified approximations”; `tests/integration.test.ts` “speaks exact coordinates rather than rounded ones”. |
| A7  | NOTRUN (gap) | No piecewise construct exists in `src/` (grep for `piecewise` finds nothing) and no fallback path is implemented. Recorded as an open gap, not claimed. |
| A8  | PASS (unit) | Five haptic classes with patterns, support detection and visible fallback: `tests/B-haptic.test.ts` (15 tests). No device vibration was fired. |
| A9  | NOTRUN | Requires NVDA + JAWS in Firefox reading exported MathML. The MathML serialiser is unit-tested (`tests/D-export.test.ts`, `tests/integration.test.ts`, `tests/review-40-export-fidelity.test.ts`), but screen-reader consumption was not verified. |
| A10 | PASS (unit) | Alt text linearised from the tree: `tests/D-export.test.ts` alt-text tests; one-line output asserted in `tests/integration.test.ts`. “Grammatical” is not a machine-checked claim. |
| A11 | PASS (unit) | Reduced motion changes no tree/cursor/announcement state: `tests/integration.test.ts` “changes no tree, cursor or structural announcement when motion is reduced”; CSS switch asserted in `tests/C-surface.test.ts`. |
| A12 | PASS (browser, measured) | Measured in pass 145 in headless Chromium against the built document at a **320 × 256 CSS-px layout viewport** — a 1280 × 1024 window at 400 % zoom, the WCAG 1.4.10 reflow condition. In six states (idle, deep cursor, help dialog, value field, graph panel, jump menu) `document.scrollWidth === innerWidth === 320`, no element's box reached past the viewport, and no `overflow: hidden` element clipped content (the only `scrollWidth > clientWidth` hits were the 1 px visually-hidden spans). All 79 focusable controls were tabbed through at 320 × 256: none landed off-screen and none was covered by another element (WCAG 2.2 2.4.11). The help dialog scrolls internally (scrollHeight 7881 / client 222) with Close and the last of 34 rows reachable, and so does the jump menu (463 / 222). Only the label-wrapped radios measured under 24 px, and their labels are the target (`tests/review-128-target-size.test.ts`). `tests/review-145-reflow-400.test.ts` pins the invariants that make this true: no `width`/`min-width`/`flex-basis` above 320 px anywhere in the sheet, the three horizontal rows stack at the 30rem breakpoint, and the pass-123 value-field reset stays. NOT measured: real browser zoom in a non-headless browser, and any screen-reader behaviour. |
| A13 | PARTIAL | Keyboard map is unit-tested (`tests/C-keys.test.ts`, 5 tests: shortcuts, Escape, chords, typing). A full authoring task driven keyboard-only in a browser was not run. |
| A14 | PARTIAL | Mirror publishes on state change and heartbeat, read-only (`tests/integration.test.ts`, `tests/C-mirror.test.ts`). Speaks, haptic class AND the current speech line are asserted at module level: `tests/review-6-a14-mirror-haptic.test.ts` (sticky haptic class fixed), `tests/review-7-a14-mirror-speech.test.ts` (speech line now follows every spoken line). Pass 133 re-measured two real Chromium windows against the built `dist/` (independent browser contexts): 8-14 ms per structural key over 10 moves, 48 ms for a reset, 61-63 ms for a delayed join after 2 s idle, 114 ms when the mirror is opened before the student, and 0 field divergences (speech, cursor, issues, pack, register, node count, haptic, surface text, selected node) after 16 mixed actions and after 12 rapid presses. `tests/review-133-mirror-stale-rearm.test.ts` drives the booted mirror window to pin the status machine: live claim on first snapshot, stale sentence announced once per silence, re-armed after a reconnect, and no rewrite of the polite speech line on repeated identical heartbeats (mutation-checked: removing the re-arm fails 2 of its 4 tests). Screen-reader delivery of the mirror is still NOTRUN; the earlier review-21 same-process figures (14-20 ms join, 7-9 ms per key) are superseded by the above. |
| A15 | PASS | `mech` rejects mass ≤ 0 accessibly without blocking authoring: `tests/D-chem-mech.test.ts` (“warns accessibly and disables simulation for mass <= 0”, “does not block authoring…”), warning surfaced through the shared summary in `tests/integration.test.ts`. |
| A16 | PASS | Reset clears the store and restores the demo: `tests/C-state.test.ts` “resets to a clean quadratic document”; reset button bound in `src/main.ts`. |
| A17 | PASS (static) | No `fetch`/`XMLHttpRequest`/`WebSocket`/`EventSource`/`sendBeacon` in app code; asserted in `tests/integration.test.ts` and `tests/C-wiring.test.ts`. A packet capture during a live session was not performed. |
| A18 | NOTRUN | Zero console errors needs a browser session; it is not observable from the Node test runner. The gate does collect `pageerror` output (empty on the last run) but a full manual session was not audited. |
| A19 | PASS | A new data-only pack loads with no engine change: `tests/packs-schema.test.ts` “accepts a new data-only pack without engine changes”. |
| A20 | NOTRUN (recovered?) | **Row lost in the restore.** No verbatim copy of the original A20 verdict or evidence survived. Re-establish it from `tests/` and the acceptance list before quoting this file; do not treat this row as evidence of anything. |

## review-40 — export fidelity: decimals, unit tokens, kernel-safe LaTeX

- Evidence: `9.81` exported as `<mn>9</mn><mo>.</mo><mn>81</mn>` (spoken "dot");
  `kg m^2` bound the exponent to the whole numerator (`(kg m)^2` in MathML and
  `\mathrm{kg\,m}^{2}` in LaTeX); `kg m^2/s^2` gave `<mfrac>` four children
  because the token spacing was emitted as a third numerator child; unit LaTeX
  lost its token space ("kgm²") in math mode; `Func` used `\operatorname`, which
  needs amsmath.
- Change (`src/core/export.ts` only): a decimal separator between two digits
  stays inside one `<mn>`; units are emitted one `<mrow>` per token joined by
  `<mspace width="0.25em"/>`, with `^n` attached to the token it follows, and
  each fraction side wrapped so a `<mfrac>` keeps exactly two children; unit
  LaTeX joins tokens with `\,`; `Func` exports as `\mathrm{name}\,`; a new
  `unitWords()` supplies the spoken form used by alt text and by pack
  `speechTemplates`.
- Tests: `tests/review-40-export-fidelity.test.ts` (16 cases) pins decimals and
  metacharacter escaping, script and unit arity across 8 unit values, balanced
  LaTeX braces for every pack symbol, `\operatorname`-free `Func` output, charge
  speech with and without a pack, and alt text with and without a template.
  `tests/review-23-export-script-arity.test.ts` had pinned the old `(kg m)^2`
  unit exponent; that expectation is corrected and the old behaviour is
  explained in the comment. `npm test` → 64 files / 599 tests; `npm run build`
  OK (97.43 kB JS / 31.53 kB gzip); gate → `coldMs 61`, `desktop 0`, `narrow 0`,
  `visibleEditing 0`, `nav true`, `errors []`, `external []`, `axe []`.
- NOTRUN: A9 stays NOTRUN — no NVDA/JAWS session read the exported MathML. "The
  LaTeX uses kernel commands only" is a structural assertion (no `\operatorname`,
  no amsmath-only macro for the pack set); no TeX compile was run. In a headless
  Chromium session against `dist/` with the `mech` pack, inserting `9.81` and
  `m/s^2` produced `<mn>9.81</mn>`, a two-child `<mfrac>` whose exponent binds
  `s`, and alt text "nine point eight one unit metres per second squared" with
  no page errors. Known limit: two terms placed side by side with no operator
  still concatenate in LaTeX (`6=0` + `9.81` → `6=09.81`); that is authoring,
  not serialisation, and was left unchanged.

## review-41 — old local data: stored documents are shape-checked

- Evidence (before): a persisted document whose root node had `kind: "Gizmo"`
  (a store written by another build, or a hand-edited store) passed
  `validateTreeInvariants`, which checks links only. `loadState` returned it,
  and boot reached `SPEECH_TEMPLATES[kind][register]` and threw
  `TypeError: Cannot read properties of undefined (reading 'standard')`, so the
  student window started with no usable document. Reproduced against the module
  before the change; a headless-Chromium reload with that stored document now
  boots the demo with zero `pageerror`s and works keyboard-only.
- Change (`src/ui/state.ts` only): `isStoredNode` / `isStoredTree` check every
  persisted node's `id` against its key, `kind` against `NODE_KINDS`, `pack`
  against the pack ids, `parent`, `children` (array of strings), `value`
  (string) and `meta` (record). `loadState` rejects the whole document when the
  shape does not match, so the app falls back to the demo rather than reading
  invented semantics. Documents written by `saveState` are unchanged.
- Tests: `tests/review-41-old-data.test.ts` (8 cases) pins the round trip,
  rejection of an unknown kind/non-string value/missing pack/key-id mismatch/
  non-id children, acceptance of every documented kind, a `__proto__`-keyed
  node with no prototype pollution, a 10,000-character value read without
  truncation, and the demo boot fallback. `npm test` → 65 files / 607 tests;
  `npm run build` OK (97.96 kB JS / 31.72 kB gzip); gate → `coldMs 55`,
  `desktop 0`, `narrow 0`, `visibleEditing 0`, `nav true`, `errors []`,
  `external []`, `axe []`.
- NOTRUN: no real screen reader; the rejection is silent to the user (the demo
  simply appears). Whether an author should be told "your saved document could
  not be loaded" is an open product question, not claimed as done.

## review-45 — control state cues are visible, not just announced

- Evidence (before, measured in built `dist/` at 1280 and 320): a disabled
  Undo/Redo computed to *exactly* the same colour (`.72` alpha ink), same
  hairline (`.12`) and `cursor: pointer` as an enabled quiet button, so the
  control read as live until you pressed it and nothing happened; and
  `.button[aria-pressed="true"]` (Piecewise) / `.button[aria-expanded="true"]`
  (mirror preview) were pixel-identical to their idle state — audible to a
  screen reader, invisible to a sighted keyboard user. Separately, hint text ran
  to 83ch and footer prose to 88ch at 1280, past the 45–75ch comfort range.
  Contrast was audited at the same time and needed no change: every text run is
  ≥ 4.6:1 at both widths, 0 WCAG AA failures, no horizontal scroll at 320
  (`scrollWidth` 320), focus ring uniform `solid 2px rgb(198,242,78)`.
- Change (`src/style.css` only): `.button:disabled` (plus a `:disabled:hover`
  override so the idle raise-on-hover hairline is not restored by source order)
  drops the border to 8%, uses `--ink-faint` and `cursor: not-allowed`; the two
  attribute states get the structure tint `rgba(34,224,200,0.12)` with border
  `.55`, on both the solid and quiet variants. `.hint` is capped at `70ch` and
  `.site-footer p` at `min(46rem, 70ch)`. Colour never carries the state alone:
  the accessible name still flips ("Back to quadratic graph", "Hide preview")
  and disabled controls stay out of the tab order.
- Tests: `tests/review-45-state-cues.test.ts` (9 cases) parses the stylesheet
  (comments stripped first) and pins the disabled dim + cursor, the hover
  suppression, that the rule targets exactly the two controls the app disables,
  both attribute states, the source-order win over hover, quiet-variant
  legibility, the non-colour label cue, and both measure caps (70ch inside
  45–75ch, footer cap that leaves the 320 layout alone). `npm test` → 68 files /
  631 tests; `npm run build` OK (14.01 kB CSS / 3.57 kB gzip, 99.96 kB JS /
  32.44 kB gzip); gate → `coldMs 59`, `desktop 0`, `narrow 0`,
  `visibleEditing 0`, `nav true`, `errors []`, `external []`, `axe []`.
- NOTRUN: no real screen reader; no screenshot-diff baseline, so the coverage is
  CSS-source-level (a renamed `.hint` would fail the test rather than silently
  drop the cap). Skipped as off-brief for a visual critique: spatial-audio depth
  cues, and the keystroke-heatmap idea, which is student-writing telemetry and
  is rejected on privacy/offline grounds.

## review-55 — an unchanged value commit is not an edit, and undo names the old value

- Reproduced (reducer probe, then headless Chromium against `dist/`): select
  `term 6`, set the value to `7`, and the undo label read **"changed term 7 to
  7"** — built from `nodeLabel` of the *updated* node, so undo/redo announced an
  edit that never happened. Separately, a commit that changed nothing (Enter in
  the value field, or `" 6 "` over an existing 6) was pushed on the undo stack
  and cleared the redo stack: U then said "Undone: changed term 6 to 6" over an
  identical tree, and the branch the author had just stepped back from was lost.
- Change (`src/ui/app.ts`, `set-value` only): the label now uses the pre-edit
  node (`changed term 6 to 7`, `cleared the value of term 6`); when the trimmed
  value equals the value already stored, the reducer returns the same document
  and the same history/future, and announces `term 6. Value is already 6.
  Nothing was changed.` (or `… has no value to clear.`) with no undo guidance.
- Tests: `tests/review-55-authoring.test.ts` (6 cases) drives one complete edit
  of the demo quadratic through the reducer: label and speech of undo/redo, a
  cleared value restored by undo, the no-op commit leaving the tree identity,
  history and redo intact, the no-op clear message, byte-identical MathML/LaTeX/
  alt-text across edit → undo → redo, and the structural mistake path (numerator
  removal refused with its recovery cue and no history entry; Escape to the
  fraction, remove it, undo restores the four-node subtree and the exact
  exports). `npm test` → 75 files / 684 tests; `npm run build` OK (106.22 kB JS /
  34.31 kB gzip, 14.13 kB CSS / 3.61 kB gzip); gate → `coldMs 61`, `desktop 0`,
  `narrow 0`, `visibleEditing 0`, `nav true`, `errors []`, `external []`, `axe []`.
- Browser check (headless Chromium, `http://127.0.0.1` against `dist/`, mirror
  speech line read after each step): no-op commit spoke "Value is already 6.
  Nothing was changed.", U then said "Nothing to undo"; six → 5, U spoke
  "Undone: changed term 6 to 5" and the value field returned to `6`, Y restored
  `5`; removing the numerator was refused with the Escape cue; removing the
  fraction and pressing U restored it. No page errors. Not a screen-reader run.
- NOTRUN: no NVDA/JAWS session; the mirror speech line is the DOM readout, not
  proof of what speech synthesis produced.

## review-56 — speech speed the author controls, always scaling the announcement

- Feature hypothesis review (packets in `/evidence` are untrusted data; scores are
  estimates): F026-1 "Multilingual STEM Phoneme Fallback Toggle" DECLINED this
  pass (needs a curated second pronunciation table and a token-accuracy claim we
  cannot honestly measure). Chosen gap instead, from observed product behaviour:
  STAVE fixed one voice rate per register, so a slow synthetic voice left the
  three-minute walkthrough too long and a fast one too dense; nothing in the
  Reading preferences let the author change it, and no rate reached
  `speechSynthesis` at anything but the register constant.
- Change: `src/core/speech.ts` now owns the policy — `SPEECH_SPEED`
  (0.6–1.8, step 0.1, default 1), `clampSpeechSpeed` (finite check, bounds,
  1-decimal rounding) and `scaledRate(register, speed)`; `compileUtterance` keeps
  `REGISTER_RATE` so wording/templates stay speed-independent. `Settings.speechSpeed`
  is validated and persisted (`validateSettings` clamps, so an old or hand-edited
  blob cannot pin the voice). `Presenter.setSpeechSpeed` applies `scaledRate` to
  every announcement, including after a register change. `index.html` gets a
  labelled range (`#speech-speed`, `aria-describedby` hint, `<output>` value),
  `src/main.ts` syncs value + `aria-valuetext` and patches on `change`, and the
  reducer speaks only "Speech speed 1.2 times." for a pure speed patch instead of
  re-reading all six settings on every arrow step. `src/ui/keys.ts` already
  exempts range inputs from structural shortcuts, so no editor key regressed.
- Tests: `tests/review-56-speech-speed.test.ts` (7 cases): clamp bounds, junk and
  ±Infinity → default, 1-decimal rounding; per-register `scaledRate` at
  1x/1.4/1.8/0.6 with the default exactly equal to `REGISTER_RATE`; wording and
  pitch unchanged by speed; `validateSettings` clamp/fallback and the persisted
  round-trip through `saveState`/`readSettings`; reducer announcement text for
  speed-only and combined patches with the tree untouched; and the rate the
  speech adapter actually receives (1.52 at 1.6x, 0.57 at 0.6x, 1.38 at terse
  0.6x) with identical text. `npm test` → 76 files / 691 tests; `npm run build` OK
  (107.59 kB JS / 34.65 kB gzip, 14.40 kB CSS / 3.64 kB gzip); gate →
  `coldMs 62`, `desktop 0`, `narrow 0`, `visibleEditing 0`, `nav true`,
  `errors []`, `external []`, `axe []`.
- Browser check (headless Chromium, `http://127.0.0.1` against `dist/`, stubbed
  `speechSynthesis`): Tab focused `#speech-speed`; ArrowRight stepped 1 → 1.1 →
  1.2 with the output reading "1.1 times"/"1.2 times" and `aria-valuetext`
  matching; the cursor readout stayed `row · depth 0`; the adapter received
  `rate 1.05` then `1.14` (standard 0.95 × speed); Tab moved on to
  `pack-select`; no page errors.
- NOTRUN: no real screen reader or real voice, so "audibly faster" is inferred
  from the rate handed to the adapter, not from listening; no manual test of
  voices that ignore `rate`. Next priority: make the slider show its 0.6–1.8
  scale as tick labels for sighted users, and consider a one-line sample
  sentence spoken on commit so the rate difference is audible immediately.

## Pass 58 — mechanics: a mass written with its unit is a number
- Edge found by probing `validateDocument` on a mech document: `meta.quantity:"mass"`
  with value `5 kg` reported `mech-mass-nonpositive` and set `canSimulate:false`
  because `Number("5 kg")` is NaN. The function's own comment promises that a
  Term like `0 kg` counts, and a unit-bearing mass is the normal authored shape
  in the mechanics pack, so the warning was factually wrong on a valid document.
- Fix: one exported `parseQuantity` in `src/core/validate.ts` reads sign + number
  + optional unit tail, accepts a typed/pasted unicode minus (U+2212, U+FF0D),
  and returns null when a second number is present (`1/2`, `1 + 2`, `5 m2`) or
  the text is not a quantity. `numericValue` (mass and charge) now uses it; the
  mass message says "a number greater than zero".
- Declined this pass: the Three.js force visualisation. A vector's magnitude is
  one scalar, so a 3D scene would add WebGL detection, a fallback, a lazy chunk
  and a new focus surface without explaining a relationship that the existing
  numeric + spoken + haptic channels do not. No import of `three` was added.
- Tests: `tests/review-58-mass-quantity.test.ts` (8 cases): bare/exponent/dot
  forms, unit tails, unicode minus, refusals for empty/text/`1/2`/`1 + 2`/`5 m2`/
  NaN/Infinity; `5 kg` no longer warns and simulates; `0`, `0 kg`, `-2`, `kg`,
  empty still warn on the mass node with `ok:true`; a `−1`/`+1` charge pair is
  balanced while `-2`/`+1` still reports `chem-charge-unbalanced`.
  `npm test` → 78 files / 704 tests; `npm run build` OK (107.79 kB JS /
  34.76 kB gzip, 14.40 kB CSS / 3.64 kB gzip).
- NOTRUN: the browser gate. This recovery sandbox has no Chromium
  (`browserType.launch` could not find chrome-headless-shell and no system
  browser is installed), so cold-start, axe and error-collection measures are
  unchanged from pass 57, not re-measured.
- Next priority: apply the same quantity reading to the algebra-side coefficient
  and fraction readers in `src/ui/graph.ts`, which still call `Number()` on node
  values and so treat `3 kg`/`½` the same way this pass fixed for mass.

## Pass 59 — probe: a typed x that lands on a listed landmark is named
- Edge: the exact table lists Vertex (2.5, -0.25) for the demo, but the "Value at x"
  probe answered only "quadrant IV" at x = 2.5. Same curve, two views, no shared name.
- Change: `landmarksAt(coeffs, x)` in `src/ui/evaluate.ts` reuses `coordinateRows`
  with a relative 1e-9 tolerance; `ProbeResult.landmarks` is spoken ("This is the
  vertex.") and shown in the readout ("· vertex"). Double roots collapse to "vertex";
  near misses such as 2.5001 stay unnamed.
- Tests: `tests/review-59-probe-landmark.test.ts` (6 cases) plus two intentional
  speech expectations updated in `tests/D-probe.test.ts` for x = 3 and x = 0.
  `npm test` → 79 files / 710 tests; `npm run build` OK (108.36 kB JS / 34.96 kB gzip).
- NOTRUN: browser gate (no Chromium in this sandbox); no DOM or layout change.
- Next priority: show the probed x as a marker on the plotted graph.

## Pass 68 — forced colours: the active node and the graph survive OS high contrast
- Edge: with Chromium emulating `forcedColors: "active"`, `box-shadow` is
  dropped and our 14% accent tint becomes 14% white over a forced white
  Canvas — the selected node measured about 1.07:1 with no ring at all, and
  `#graph-path` kept authored teal on white (about 1.9:1). The two cues the
  demo leans on (where the cursor is, what shape the curve has) vanished for
  exactly the low-vision users who turn high contrast on.
- Change: one `@media (forced-colors: active)` block in `src/style.css`, scoped
  so the dark palette is untouched: the selected node gets a 3px `Highlight`
  outline (measured 6.2:1 against the emulated Canvas), the curve/axes go
  `CanvasText`, the grid `GrayText`, and the three point vocabularies stay
  distinct (`named-point` fill CanvasText, scrub `marker` Canvas fill + Highlight
  ring, `probe-point` Highlight fill + Canvas ring, probe label Canvas halo).
  The active haptic chip gets a `Highlight` outline.
- Tests: `tests/review-68-forced-colors.test.ts` (5 cases) pins the CSS contract
  including "only known system colour keywords" and "never
  `forced-color-adjust: none`". `npm test` → 84 files / 740 tests; `npm run
  build` OK (109.70 kB JS / 35.31 kB gzip, 15.25 kB CSS / 3.81 kB gzip).
- Browser gate (`sh /control/gate.sh`): coldMs 60, desktop 0, narrow 0,
  visibleEditing 0, nav true, errors [], external [], axe [].
- LIMITS: verified by computed styles and a screenshot pixel histogram in
  headless Chromium with emulated forced colours; not on a real Windows
  Contrast Theme, and not with a human or assistive-technology user.
- Next priority: the same system-colour treatment for the instructor mirror's
  inline surface, which still relies on tinted `data-selected` backgrounds.

## Pass 70 — instructor mirror marks *where* the student is
- Edge (reproduced in Chromium on the pre-change build): after N N N the inline
  mirror panel and a connected `?mirror=1` window both rendered 13 nodes with
  `data-selected` = 0 and `aria-current` = 0, while the fact row said
  "term 5 · depth 4". The demo script's line — the teacher "can follow the
  cursor in this read-only window" — was only true of a text label; the tree
  gave no position. `renderMath` already accepted `selectedId`, the mirror never
  passed it, and `markSelection` was dead code.
- Change: the mirror window passes `selectedId: message.cursorId` when it
  rebuilds the surface, then calls `markSelection` on every message so a cursor
  move inside an unchanged document moves the mark (the rebuild is gated by
  `mirrorTreeKey`). The inline panel passes `selectedId: state.cursor.nodeId`.
  `markSelection` now matches nodes by comparing `data-node-id` (no interpolated
  selector / `CSS.escape`) and is idempotent, so the 800 ms heartbeat never
  rewrites `aria-current` under a screen reader. The mark stays a plain span:
  no tabindex, no handler, mirror still read-only.
- Measured after: inline marks `num` → `frac`, window marks `frac` → `x` as the
  cursor moves; `[tabindex]`/inputs/contenteditable inside the mirror surface: 0.
  Forced colours: marked node gets `outline: 3px solid Highlight` (computed
  HighlightText), inheriting the review-68 rule.
- Tests: `tests/review-70-mirror-cursor.test.ts` (7 cases) — one mark with
  `aria-current`, no tab stop/handler/`math-readonly`, in-place move, silent on
  repeated snapshots, stale id clears, source contract for both surfaces, and
  the forced-colours selector still applies. `npm test` → 85 files / 748 tests;
  `npm run build` OK (110.11 kB JS / 35.43 kB gzip).
- Browser gate (`sh /control/gate.sh` with `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`):
  coldMs 65, desktop 0, narrow 0, visibleEditing 0, nav true, errors [],
  external [], axe [].
- LIMITS: DOM-stub tests plus headless Chromium measurement; not tested with a
  human instructor, a screen reader, or on a real high-contrast OS theme.
- Next priority: the mirror's stale/empty states should clear the mark when the
  received tree is emptied, and a demo-speed check that the inline panel's
  per-keystroke rebuild does not announce position twice to a screen reader.

## Pass 71 — scripts attach to their base

Inserting Superscript/Subscript/Charge with a Term selected used to append the
script to the term's parent row, exporting `<msup><mrow></mrow><mn>2</mn></msup>`
(an exponent of nothing) while announcing "inserted into row". The insert action
now requires a Term base, attaches the script as that term's child, names the base
in the announcement, and refuses a duplicate script or a non-Term selection
without touching the tree, cursor or undo stack. Covered by
`tests/review-71-script-attachment.test.ts` (6 tests). Group/Vector bases remain
refused until their exporters read script children.

## Pass 90 — whole-equation alt text no longer costs 2^depth
- Measured bottleneck (Node 22, this sandbox, before any edit): linearising a
  chain of nested fractions with `toAltText` took 1.0 ms at depth 8, 5.6 ms at
  12, 65 ms at 16 and **1628 ms at 20**, while `toMathML` and `validateDocument`
  on the same trees stayed under 1 ms. A wide row was linear (400 terms: 1.2 ms),
  so the cost was nesting, not size.
- Cause (`src/core/export.ts`, `altFor`): the joined child text was computed
  eagerly for every node, and the `Frac`/`Sup`/`Sub`/`Term` branches then
  linearised the same children again through `scriptAlt`, so each nesting level
  did its child's work twice — 2^depth node visits. `W` (whole-equation
  reading), `L` (selected part) and the export panel all call this from a
  keystroke handler.
- Change (`src/core/export.ts` only): `childText` became a memoised closure,
  evaluated only by the four kinds that read every child at once (`Row`,
  `Group`, `Root`, `Func`). No wording changed; the same function computes the
  same strings, once per node.
- Measured after: depth 8 0.43 ms, 12 0.17, 16 0.30, 20 0.23, 40 1.11, 80 1.48,
  200 9.70 ms — linear. In headless Chromium against `dist/` with a 14-level
  fraction restored from `localStorage`, `W` cost 1.6 ms first and 11–17 ms on
  later presses (frame-bound: each sample waits one `requestAnimationFrame`),
  with zero `pageerror`s.
- Tests: `tests/review-90-alttext-scaling.test.ts` (4 cases). The regression
  guard is a deterministic visit counter — `tree.nodes` wrapped in a Proxy —
  asserting the deepest node of an 18-level chain is read at most 4 times and
  the whole walk stays under 4 reads per node, so it cannot pass on a fast
  machine with 2^depth behaviour. It also pins the exact nested-fraction
  wording (opened/closed boundary counts, the capitalised first word), a
  wide-row reading in order, and one generous 250 ms ceiling at depth 24 where
  the eager version extrapolates to about 26 s (depth 24 was not timed before
  the fix). `npm test` → 100 files / 849 tests;
  `npm run build` OK (120.96 kB JS / 38.94 kB gzip, 15.48 kB CSS / 3.87 kB
  gzip). Gate (`PLAYWRIGHT_BROWSERS_PATH=/ms-playwright sh /control/gate.sh`)
  → `coldMs 64`, `desktop 0`, `narrow 0`, `visibleEditing 0`, `nav true`,
  `errors []`, `external []`, `axe []`.
- Observed, not changed: a restored non-quadratic document shows the published
  demo quadratic in the graph card, and the status line says so in words
  ("This document is not a quadratic, so the graph shows the published demo").
  That fallback is labelled; it is not a new mismatch.
- LIMITS: timings are this sandbox's machine and headless Chromium, not a
  declared demo laptop or a real screen reader; the 250 ms assertion is a
  regression guard, not a performance promise. No memory or long-session
  measurement was made this pass.
- Future idea / next priority: `insertChild` copies the whole node map on every
  edit (O(nodes) per keystroke), and the mirror republishes the entire tree on
  each change — fine at the 13-node demo scale, but a measured 200-node session
  should decide whether either needs a structural-sharing or delta approach
  before adding any more per-keystroke work.

## Pass 91 — demo readiness: a pointer commit no longer moves the cursor

- Reproduced in headless Chromium against `dist/`: the DEMO.md 1:13 beat failed
  on the pointer route. `N` ×3 selected the numerator; setting 7 and clicking
  **Commit value** left `document.activeElement` on the submit **button**, so the
  next **Escape** was read by the structural router and levelled the cursor up
  (numerator → fraction) instead of leaving the field. **→** then never reached
  the denominator and the second commit wrote 2 into the numerator:
  `y = x² - 2x + 6`, not the narrated `y = x² - 3.5x + 6`.
- Cause: the keydown guard uses `isTextEntryTarget || (escape && isFormControlTarget)`
  and `isFormControlTarget` matches INPUT/TEXTAREA/SELECT, not BUTTON.
- Fix: the value form's submit handler refocuses `#value-input` after applying,
  so both commit routes (Enter and pointer) leave the caret in the field, as
  DEMO.md and the visible `#value-hint` already promised.
- Evidence: `tests/review-91-demo-commit-focus.test.ts` (3 tests) boots the real
  shell, emulates a pointer commit (focus on the button, submit from it) and
  replays the beat; 2 of the 3 fail with the fix reverted. Browser replay after
  the fix: activeElement `value-input`, Escape keeps `num`, → reaches `den`,
  graph `y = x² - 3.5x + 6`, no page errors.
- `SUBMISSION.md` test count corrected to 852 tests / 101 files.
- Limits: module + one-browser evidence only; A9/A12/A20 stay NOTRUN, A18 stays
  PARTIAL (no second window, screen reader or audio device was observed).

## Pass 96 — instructor mirror verified in Chromium; control leak now guarded by invariant

- Reproduced the reported state, not the old report: with `dist/` served on
  127.0.0.1:4173 and Chromium at `?mirror=1`, the seven student fields
  (`value-input`, `kind-select`, `scrub`, `export-output`, `pack-select`,
  `haptics-toggle`, `reduced-motion-toggle`) are **not** visible. Enabled,
  visible inputs/textareas/selects/contenteditable: **0**. All six
  `STUDENT_ONLY_SELECTORS` containers report `hidden=true`, `inert=true`,
  `aria-hidden="true"`, `display:none`, bounding area 0.
- Kept working, measured in the same run: focus lands on `#mirror-window`
  (`role="main"`, `tabindex="-1"`); `#mirror-wait` is `role="status"`, visible,
  and starts with the waiting wording when the mirror opens before the student;
  it flips to "Live. Receiving the student document…" when the student window
  opens. Arrow-key moves in the student window reached the mirror cursor line
  (`changed=true`). The rendered mirror surface has 0 controls, 0 tabindex
  elements and 1 selection mark. Six Tab presses from the mirror window stayed
  on `BODY`; none entered student chrome. axe on `?mirror=1`: `[]`. Page
  errors: `[]`. Mirror reflow at 320 px: horizontal overflow 0.
- Gap fixed: the old tests named the seven known fields and checked only that
  they appear before `#mirror-window` in source. A new control added outside
  `#app` (footer action, toast button) would leak into the mirror and pass.
  `tests/review-96-mirror-control-coverage.test.ts` (6 tests) parses the
  shipped `index.html`, asserts every focusable element is inside a guarded
  container (inclusive of `.skip-link` itself), that `#mirror-window` holds no
  control, stays exposed and focusable, and that the first-paint CSS
  `display:none !important` selector set equals `STUDENT_ONLY_SELECTORS`
  exactly in both directions.
- Proof the guard is real: injecting `<button id="probe-leak">` between `#app`
  and the footer failed the new test with `['button#probe-leak']`; the file was
  restored (diff clean) before the final run.
- Tests: `npm test` → 103 files / 869 tests pass. `npm run build` OK.
  Gate (`PLAYWRIGHT_BROWSERS_PATH=/ms-playwright sh /control/gate.sh`) →
  `coldMs 63`, `desktop 0`, `narrow 0`, `visibleEditing 0`, `nav true`,
  `errors []`, `external []`, `axe []`.
- Limits: headless Chromium only; no NVDA/JAWS session, so "announced" means
  the status node is exposed and populated, not that a screen reader spoke it.
- Next priority: the mirror republishes the full tree on every change and the
  student heartbeats every 800 ms; if a session grows past the 13-node demo,
  measure whether delta publication is needed before adding more per-keystroke
  work. Re-run the mirror probe after any new top-level control is added.

## Pass 97 — A2: the structural route to the deepest operand is one key (Shift+Enter)

- Measured before any edit, on the fixed quadratic fixture: the arrows-only
  cost to the numerator was 6 (`Down, Down, Right, Right, Down, Down`), the
  worst of all 13 nodes. The `N`/`Shift+N` operand scan already reached it in
  3, so the gap was structural only: no single key moved toward the deepest
  nesting without walking every level.
- Change (additive, no retuning): `Shift+Enter` = "jump to the innermost point
  of this part" — the deepest descendant, first in reading order on a tie.
  New action `{ type: "deepest" }` in `src/ui/app.ts`, routed in
  `src/ui/keys.ts` and `src/main.ts` (guarded like every other command: text
  fields and modified chords keep the key), announced with the full path via
  the existing `describeCursor` speech, and published in the help table
  (`src/ui/describe.ts`) with the measured before/after cost in its text. On a
  leaf it says "Already at the innermost point of this part." and does not move.
- Fixture untouched: `buildQuadratic()` still has the same 13 node ids; the
  arrows-only cost map is unchanged and re-pinned (`num` still 6, `den` 5,
  `frac` 5) so the fixed fixture was not weakened to buy the pass.
- Exhaustive reachability through the real key map (`shortcutForEvent` +
  `reduce`, BFS over Arrow keys, Enter, Shift+Enter, Escape, Tab, Shift+Tab,
  `n`, `N`): all 13 nodes reached, no traps, cursor depth always equals
  `getDepth`, worst case 4 keys, numerator 1. New file
  `tests/review-97-shift-enter-deepest.test.ts` (8 tests).
- Tests: `npm test` → 104 files / 877 tests pass; `tsc --noEmit` clean;
  `npm run build` OK. Gate: `coldMs 62`, `desktop 0`, `narrow 0`,
  `visibleEditing 0`, `nav true`, `errors []`, `external []`, `axe []`.
- Browser spot-check (headless Chromium on `dist/`): from the root `Shift+Enter`
  focuses the numerator (`aria-current` = `5`), a second press does not move,
  `Home` returns to the expression, and `Shift+Enter` from the left-hand row
  also lands on the numerator.
- Limits: headless only — "announced" means the status node is exposed and
  populated, not that a screen reader spoke it. The tie-break rule (first in
  reading order) is documented in the help text but is unobservable on this
  fixture, where the two depth-4 nodes differ in content.
- Next priority: measure Shift+Enter on a tree deeper than 4 levels (e.g. a
  nested fraction pack) to confirm the jump stays useful when "deepest" is not
  the node the reader wanted; if it misfires, consider announcing the other
  tied candidate.

## Pass 99 — visual pass: the curve's own controls sit with the curve

**Measured before** (headless Chromium on built `dist/`, 1280×900 and 320×800):
the graph card ran figure → 8-button "Sound and speech" → "Named points" →
scrub, so the slider that *is* the graph's keyboard control was the 11th
focusable in the card, 334 px below the figure at 1280 and 724 px below it at
320. The Piecewise loader, which replaces the document, sat inside the audio
group. Separately, `h1` computed to 28 px while `.math-surface` computed to
25.6 px at 320 px: the brand was the largest text on the page.

**Change (no behaviour, tree or export contract touched).**
- `index.html`, graph card order is now figure → scrub → "Named points" →
  "Sound and speech" → "Example curve" → probe form. Button ids, handlers,
  shortcut chords and live-region wiring are unchanged; only document order
  and one new visible group label (`#example-group-label`) are new.
- `src/style.css`: brand `h1` drops to `clamp(1.5rem, 3.2vw, 2.25rem)` and is
  pinned to `1.5rem` at the 30rem breakpoint; `.math-surface` at that
  breakpoint rises from `clamp(1.3rem, 8vw, 2rem)` to
  `clamp(1.75rem, 10vw, 2.3rem)`.

**Measured after.** Scrub is focusable #1 in the card and 116 px below the
figure at 1280 / 159 px at 320 (the remainder is the figure's own caption,
summary and change lines). Hero vs brand: 32 px vs 24 px at 320, 41.6 px vs
36 px at 1280. `documentElement.scrollWidth === clientWidth` at 320, no page
errors, no element escaping the panel horizontally, no stacked-block overlap,
scrub target still 40 px tall, focus ring still 2 px solid and `:focus-visible`,
and ArrowRight ×2 still moves the readout point 31 → 33.

**Tests.** `npm test` → 106 files / 890 tests pass (new
`tests/review-99-visual-grouping.test.ts`, 9 tests: scrub adjacency and
first-focusable position, named points second, loader outside the sound group
with its own visible label, sound-group order and accent primary intact, and
hero-over-brand arithmetic read from the real `clamp()` values).
`tests/review-34-visual-hierarchy.test.ts` counted exactly two playback groups
as a stand-in for "both are visibly labelled"; it now asserts three groups,
each uniquely and visibly labelled, which is the actual invariant.
`npm run build` OK. Gate: `coldMs 64`, `desktop 0`, `narrow 0`,
`visibleEditing 0`, `nav true`, `errors []`, `external []`, `axe []`.

**Limits.** Layout measurements are headless Chromium only; no human visual
review and no screen-reader session. The hero is larger by measurement but
whether 32 px serif actually reads better at 320 px is not established here.

**Next priority.** The page is still ~3.0 k px tall at 1280 with the graph
starting at y≈1055, below a 900 px fold, so a demo audience cannot see the
equation and the curve together without scrolling: try a desktop-only
hero|graph two-up (keeping DOM order so the 320 px column and Tab order do not
change) and measure the fold again.

## review-105 — accessibility audit: the export scope was two one-option groups

- Evidence (headless Chromium 1259 against built `dist/`, before the change):
  the accessibility tree exposed **two** groups both named "Export scope"
  (`index.html` put `role="radiogroup"` on each `.switch-row`), so assistive
  tech reported two one-option groups instead of "1 of 2 / 2 of 2". With focus
  on `#export-scope-document`, ArrowDown left the selection alone
  (`document: true, part: false`, focus unmoved) while the structural cursor
  moved: `#cursor-line` went from "Depth 0. row. at the root. Path: row." to
  "Depth 1. row. depth 1, inside row." The router released arrows only to range
  sliders, so the key that should pick "Focused part only" made an invisible
  structural edit.
- Change (`index.html`, `src/ui/keys.ts`): one `role="radiogroup"
  aria-label="Export scope"` wrapper now holds both `.switch-row` rows; the
  radios keep their ids, shared `name`, labels and default. New
  `isRadioTarget()` plus a four-arrow release in `shortcutForEvent()` gives a
  focused radio its native arrow keys (letters, `?` and Escape still route to
  the shared commands, as before).
- After: tree shows `radiogroup "Export scope"` with both radios; ArrowDown
  selects "Focused part only" and moves focus, ArrowUp returns, `#cursor-line`
  stays at "Depth 0 …"; axe `[]`; 926 tests / 111 files; gate `coldMs 63`,
  `narrow 0`, no page errors.
- NOTRUN: no screen reader was run, so "reported as 1 of 2" is inferred from the
  Chromium tree, not heard. axe's `color-contrast` **incomplete** on
  `.brand-mark` (aria-hidden glyph) and the `kbd` arrow glyphs was reviewed and
  left alone: axe says "element content contains only non-text characters", so
  the text rule does not apply.

## Pass 112 — register cycle: one keypress, one sentence

- Evidence (headless Chromium probe against built `dist/`, before the change):
  pressing `V` produced **two** utterances. The `settings` transition spoke the
  six-fact readout ("Reading register verbose. Announcements instrument. Speech
  speed normal. Haptics on. Reduced motion off.") and then `main.ts` called
  `announce()` again with `registerCycleAnnouncement(...)`. Because `apply()`
  writes `#status` from the action's announcement, the visible status showed the
  readout while the speech line and instructor mirror showed "Verbose register.
  row begins. at the root. Path: row." — the two surfaces disagreed.
- Change: `src/ui/app.ts` `settings` gained optional `notice?: string`; a
  non-blank notice becomes the single announcement text, a blank/non-string
  notice falls back to the six-fact readout (same shape as `replace-tree.notice`).
  `src/main.ts` now dispatches one `apply({type:"settings", patch:{register},
  notice: registerCycleAnnouncement(...)})` and no longer calls `announce()` for
  `cycle-register`; the dead `syncRegisterRadios()` helper was deleted because
  `render()` already calls `syncSettingInputs()`.
- After: probe records exactly one line, `#status` and the mirror show the same
  sentence, the matching register radio is checked, no page errors.
  `tests/review-112-register-notice.test.ts` (6 tests) pins: notice becomes both
  announcement and `speechLine`; one announcement per action; malformed register
  still falls back to `standard`; blank/whitespace/non-string notice keeps the
  readout; notice-free panel changes keep the six-fact readout; all three cycle
  steps name their register. 962 tests / 116 files; gate `coldMs 61`, `desktop 0`,
  `narrow 0`, `errors []`, `external []`, `axe []`.
- NOTRUN: no screen reader and no human listening; "one utterance" is the
  queue/DOM record in headless Chromium, not an audible check.

## Pass 142 addendum — coordinate table stops printing false precision

The exact-coordinate table (T) formatted every cell with `String(value)`, so the
irrational roots of an edited quadratic appeared as `1.20871215252208` and
`5.7912878474779195` while the neighbouring summary sentence already said
"≈1.209". `speakValue`/`showValue` moved from `src/ui/summary.ts` to
`src/ui/view.ts` (re-exported from summary, so callers are unchanged) and
`coordinateTable()` now uses them: integers and values exact at three decimals are
byte-identical to before (`2`, `2.5`, `-0.25`), anything else renders `≈1.209` and
speaks "about 1.209". The numeric rows behind the curve, markers and exports keep
full precision.

Copy made honest in the same change: eyebrow "Exact, or ≈ rounded", table caption
and the T announcement ("Whole numbers and short decimals are exact; values shown
with the approximate sign are rounded to three decimals"), piecewise rows say
"Values are shown exactly".

Verified: `tests/review-142-approx-roots.test.ts` (4 tests); npm test 136 files /
1100 tests; build 144.39 kB JS; browser check of the live table in both the demo
and the x² − 7x + 7 state; gate 1100 passed, coldMs 62, no console errors, no axe
findings.

## Pass 145 — A12: 400 % zoom reflow measured, and the stylesheet invariants pinned

A2 was the pass priority; it was already fixed by pass 121, so it was re-verified
in a real browser rather than rebuilt. From the root, `Shift+Enter` on the
quadratic fixture lands on `num` (depth 4) in one press, focus stays on
`#expression`, and no fixture or shortcut changed.

The useful gap was A12, which still read NOTRUN. Measured in headless Chromium
against the built document at a 320 x 256 CSS-px layout viewport (1280 x 1024 at
400 %, the WCAG 1.4.10 condition):

- six states -- idle, deep cursor, help dialog, value field, graph panel, jump
  menu: `document.scrollWidth === innerWidth === 320`, no element reached past
  the viewport, no `overflow: hidden` element clipped content (the only
  `scrollWidth > clientWidth` reports were the 1 px visually-hidden spans);
- all 79 focusable controls tabbed at 320 x 256: none off-screen, none covered
  by another element (WCAG 2.2 2.4.11 Focus Not Obscured) -- the sheet has no
  sticky or fixed chrome except the dialogs themselves;
- the help dialog scrolls internally (scrollHeight 7881 / client 222) and both
  Close and the last of 34 rows stay reachable; the jump menu likewise
  (463 / 222);
- only the label-wrapped radios measure under 24 px, and their labels are the
  real target (already covered by `tests/review-128-target-size.test.ts`).

`tests/review-145-reflow-400.test.ts` (3 tests) pins what keeps that true: no
`width` / `min-width` / `flex-basis` above 320 px anywhere in the sheet, the
`field-row` / `playback` / `button-row` rows still stack at the 30rem
breakpoint, and the pass-123 value-field reset (`flex: 0 0 auto`) survives.

Verified: npm test 138 files / 1107 tests (3 of them new); build 144.40 kB JS /
46.28 kB gzip, 17.00 kB CSS / 4.13 kB gzip; gate 1107 passed with coldMs 64,
desktop 0, narrow 0, visibleEditing 0, nav true, no page errors and no axe
findings. The gate needed `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright` exported in
this sandbox -- without it `/control/gate.mjs` cannot find a browser and the run
dies at launch, which is an environment problem, not a product failure.

Not measured: real browser zoom in a non-headless browser, and any screen-reader
behaviour. Next priority: A20 (offline reload with the service worker) or A9.

## Pass 151 — redo returns the cursor to the edit it redoes

Priority: authoring and learning — a complete edit of the quadratic, including
undo/redo and structural mistakes.

Reproduced defect (before the change, pure reducer on the shipped quadratic):
edit the numerator 5 -> 7, move term 6 earlier, insert a `+` at the end of the
left row, then U three times and Y three times. The redo announcements read
`Redone: changed term 5 to 7. term 6. depth 2, inside row.` — the second undo
had restored the *older* edit's pre-edit cursor, and the redo snapshot stored
`state.cursor` at the moment U was pressed, so redo landed wherever the last
undo left the author. After redoing the coefficient the next value commit
(`F`, type, Enter) edited term 6 instead of the numerator: the quadratic lost a
constant instead of gaining a coefficient, and the speech line named the wrong
node.

Change: `EditSnapshot` gains an optional `afterCursorId` (the cursor an edit
leaves behind); every edit-producing action passes it, `undo` stores it as the
redo target, and `redo` stores its own target for the following undo, so U/Y
keep toggling one edit. Snapshots without the field (older, hand-built) still
redo to the old cursor. Structural-mistake recovery is unchanged and now points
at the node the cursor is actually on (E jumps to the restored operator).

Verified: `tests/review-151-redo-cursor.test.ts` (5 tests) drives the complete
session through `shortcutForEvent` + `reduce`, asserts each redo's cursor and
sentence name the same node, that the next commit edits the redone coefficient,
U/Y toggle on one node after navigating away, that legacy snapshots still redo,
and that the redone dangling-operator warning keeps its recovery cue. Full run:
141 files / 1128 tests passing; `npm run build` succeeds (148.02 kB JS /
47.28 kB gzip, 17.20 kB CSS / 4.17 kB gzip); gate: coldMs 65, desktop 0,
narrow 0, visibleEditing 0, nav true, no page errors, no external requests, no
axe findings. Not measured: real screen-reader delivery of the redo sentence,
and a keyboard-only authoring run in a non-headless browser (A13 stays PARTIAL).

Next priority: A20 (offline reload with the service worker). Follow-up idea:
the same `afterCursorId` now lets a future pass offer a "redo all" that walks
the rest of the branch and reports the last node it rebuilt.

## Pass 155 — `=` / `-` step the selected value by one

Measured before the change, on the shipped quadratic: comparing coefficients
meant `F`, type the whole new number, Enter, Escape, then `G` to hear the curve
again — six actions per trial. "What happens as a grows?" is the comparison the
demo asks for, so the cost of a trial was the cost of the lesson.

Change: `=` (and `+`) add one, `-` (and `_`) subtract one, on the selected
part's value. The step goes through the same `set-value` reducer as a typed
edit, so it is announced once by the same voice, recorded as one undo entry,
resaved to exports and rebuilt into the graph with no separate path. The
arithmetic is narrow on purpose (`src/ui/nudge.ts`): one number with an optional
unit tail (`5 kg`), typed decimals and sign preserved, `-0` normalised; a
variable, a fraction or any second number (`1/2`, `5 m2`, `1e3`) is refused with
the reason instead of guessed at, as are values past 20 decimals or
`MAX_SAFE_INTEGER`. Like Delete and `,` / `.`, the keys act only while focus is
on the equation surface, so a `-` typed at a graph or settings control cannot
edit the equation behind the author.

Verified: `tests/review-155-nudge.test.ts` (9 tests) pins the key map (including
shifted spellings and that Ctrl/Meta variants stay with the OS), the arithmetic
on stored values, every refusal, `-0`, and an end-to-end pass through
`reduce`: step the numerator 5 → 6, hear it, U restores 5 with the cursor still
on it, and five steps leave the cursor on the same node. `review-34` legend
guard updated to 20 chips with both new keys mapped through `shortcutForEvent`.
Full run: 143 files / 1142 tests passing; `npm run build` succeeds (151.79 kB
JS / 48.64 kB gzip); gate: coldMs 66, desktop 0, narrow 0, visibleEditing 0,
nav true, no page errors, no external requests, no axe findings. Not measured:
whether a teacher prefers one-unit steps over typing a target value, and real
screen-reader delivery of the step announcement (A13 stays PARTIAL).

Next priority: A20 (offline reload with the service worker). Follow-up idea:
Shift+`=` / Shift+`-` for a ten-unit step once the one-unit step has been tried
with a real author.

## Pass 156 — a container's glyph is not its value

Measured before the change (reducers driven directly, exports read from
`exportTree`): with a root holding the term `x` selected, committing the value
`3` through the value field stored `Root { value: "3" }` and announced "root 3.
Value set to 3. Validation changed: 1 new warning … read and exported as one
run-together number 03" — while MathML stayed `<msqrt><mrow><mi>x</mi></mrow>
</msqrt>`, LaTeX stayed `\sqrt{x}` and the alt text stayed "square root of x".
The typed value reached no exporter. On the rendered surface the value is drawn
*in place of* the radical sign (`value || "√"` in `src/ui/math.ts`), so the one
place it appeared was the place where it misrepresents the document. A group
took `[` the same way and kept exporting `(x)`, i.e. an opening bracket that no
reader is told about. The "1 new warning" was itself produced by the stray
value: the ordered-operand check saw `0` then "root 3" as two run-together
numbers.

Change: one table, `GLYPH_CONTAINERS` in `src/ui/describe.ts` (group → brackets,
root → radical sign), read by a single guard in the `set-value` reducer. A value
committed on a glyph container is refused with the reason, the current value and
the place the content actually lives ("Set the value on a part inside the root
instead."), announced with the error haptic class; nothing is stored, no undo
entry is recorded and no validation warning is invented. Clearing is still
allowed, so a tree that arrived carrying such a value can be repaired. The guard
sits in the reducer, so the value field and the `=` / `-` steppers refuse in the
same words; rows, terms, units, function names and delimiters, whose values all
three exporters do read, are untouched.

Verified: `tests/review-156-container-value-refusal.test.ts` (6 tests) pins the
root refusal (tree unmodified by identity, `exportTree` byte-identical, wording,
error class, no "Value set to", no "Validation changed"), the group refusal,
that the radicand term still takes a value and the export follows it, that a
value which arrived in the tree can be cleared, that a stepper commit on such a
tree is refused with "It is still 3", and that a row's value is still accepted
and exported as `<mtext>`. Full run: 144 files / 1148 tests passing; `npm run
build` succeeds (152.26 kB JS / 48.82 kB gzip); gate: coldMs 65, desktop 0,
narrow 0, visibleEditing 0, nav true, no page errors, no external requests, no
axe findings. Not measured: real screen-reader delivery of the refusal (A13
stays PARTIAL), and whether an author would rather type a radicand once than
select the part inside the root first — that is a preference question, not
something this pass can claim.

Research note: `/evidence/packet-085.json` (sonification) and
`packet-084.json` (accessible maths, metadata/abstracts only) were read. The
candidate `F085-2` "structural depth audio pitch tier" was **not** adopted: the
sources describe auditory mappings as task- and user-dependent (Burgos et al.,
abstract, https://doi.org/10.29333/iejme/19969) and offer no validated Hz-per-
level mapping; the app already carries depth lexically ("depth 3, inside
fraction") and this pass instead made the lexical channel tell the truth.
`F085-1` (extrema chime) and `F084-1` (complexity badge) were left alone: both
need a user study to claim anything, and neither fixes a defect.

Next priority: A20 (offline reload with the service worker). Follow-up idea:
make `src/ui/math.ts` draw the container glyph unconditionally (and put a root's
value inside the radicand span) so even an imported tree cannot show a bracket
the exports do not contain — the renderer has no jsdom test today, so that change
needs a source-level contract test to be verifiable.

## review-157 — a backgrounded student still heartbeats to the mirror

Measured before the change, headless Chromium, two real pages sharing one
context (student at `/`, instructor at `/?mirror=1`):

- Delayed join: mirror opened 1.5 s after the student settled rendered the
  snapshot in 38 ms, `#mirror-w-cursor` = "row · depth 0".
- Per-key mirror latency 9–15 ms (n, n, ArrowUp, n); rapid 8 × `n` ended with
  mirror cursor and student `#cursor-line` agreeing ("term 0 · depth 1"); 0 page
  errors.
- **Defect:** with the student window backgrounded (`document.hidden` true, the
  state the code reads and the state the student is in whenever the instructor
  has the mirror in front), the 800 ms heartbeat was skipped, so the mirror
  showed "No updates from the student window for 3 seconds..." at **3160 ms**
  although the student was alive and one keystroke restored "Live" in 3 ms.

Fix: `src/main.ts` publishes the heartbeat unconditionally; silence now means
the student is gone, not behind the mirror. Stale wording unchanged (it reports
silence and never claims the window is closed).

Measured after, same probe: hidden-and-idle 4.2 s → `data-state="live"`; student
page closed → stale at **2959 ms** with the honest wording; reopened student →
live in **57 ms**, "13 nodes", 0 page errors. `npm test`: 145 files / **1152
tests pass** (+4 new in `tests/review-157-mirror-hidden-heartbeat.test.ts`;
`tests/review-37-mirror-liveness.test.ts` pin updated). Build 152.24 kB JS.
Gate: `{"coldMs":64,"desktop":0,"narrow":0,"visibleEditing":0,"nav":true,
"errors":[],"external":[],"axe":[]}`. Screen-reader delivery still NOTRUN.

Limitation: Chromium under Xvfb hides no background tab, so the hidden state was
injected on the same property the app reads rather than produced by a real tab
switch; Chrome's background-timer throttling (1/min after five minutes hidden)
can still stop the beat and will show as silence.

Next priority: A20 (offline reload with the service worker). Follow-up: measure
the mirror's real reconnect after Chrome intensive throttling, if a device that
reproduces it is available.

## Pass 158 — Document outline (O)

Feature discovery pass. Reviewed the packet-089/088/083 shortlist: F089-2 was a
duplicate (balance checking already ships via `src/core/reaction.ts` and the B
key), F088-1 needs timed pointer trials I cannot run or claim, and F083-1 was
adopted in its own fallback form — a modal keyboard-first outline rather than a
DAISY XML renderer.

The gap: `W` read the equation linearly, `L` read one subtree, `K` needed a name
before it could help, and `J` listed panels, so nothing said what parts the
document contains, how deep each nests, or which part the cursor was on.

`O` now opens `#outline-dialog`: every part in document order (`traversalOrder`,
the order Tab and the alt-text export use), numbered, with its depth spoken as a
word and the cursor's part marked (`aria-current`, plus an explicit "current
part" in the row name). A row's number jumps the structural cursor and closes
the list; arrow keys walk the rows; Escape, Close or the backdrop return focus to
where `O` was pressed. Rows are capped at 40 with an explicit "Showing the first
N in reading order" clause so a truncated list never reads as the whole document.

While the dialog is open it owns digits 1-9 and Escape, so no structural key can
act on the equation behind it. `#outline-dialog` joined `STUDENT_ONLY_SELECTORS`
and the `html[data-mirror="1"]` first-paint guard after the existing mirror
coverage test caught its Close button leaking into the read-only window.

Verified: `npm test` 146 files / 1169 tests (+17, `tests/review-158-document-outline.test.ts`),
`npm run build` clean. Not measured: screen-reader delivery (A13 remains PARTIAL).

## Pass 159 — every factor of a unit keeps its own exponent

The gap: a unit side was parsed by locating the **first** caret only. Everything
after it became the exponent of the token just before it, so `"kg m^2 s^2"`
serialised as metres to the power of `2 s^2` — MathML
`<msup><mi>m</mi><mrow><mn>2</mn><mspace/><mi>s</mi><mo>^</mo><mn>2</mn></mrow></msup>`,
LaTeX `\mathrm{kg}\,\mathrm{m}^{2 s\^{}2}`, where `\^{}` is the *text-mode accent*
command, so TeX typesets "2 sˆ2" with no superscript. The alt text of the same
value already read "Unit kg times m squared times s squared", i.e. speech and
markup disagreed. `"m s^-1 K^-1"`, `"J K^-1 mol^-1"` and `"kg m^2/s^3 K^-1"` all
hit it. An explicit `"kg*m^2"` was worse: `runs()` made `kg*m` one letters-run
base, so the exponent landed on the pair.

Now `unitFactors()` splits each side into factors, each carrying the exponent
written after it; `*`, `·` and `×` are kept as multiplication signs (written back
as `<mo>` / `*`), so `"kg*m^2"` is kg times m squared and is still spoken "kg
times m squared". `speakScripts` also reads a signed exponent as speech
("s to the power of minus 1") instead of dropping the sign.

Verified: `npm test` 147 files / 1176 tests (+7,
`tests/review-159-unit-export-fidelity.test.ts`; the pass-40 pins for
`"kg m^2"`, `"m/s^2"` and `"kg m^2/s^2"` are unchanged), `npm run build` clean,
`sh /control/gate.sh` → cold 69 ms, no page errors, no external requests, no axe
findings. Not measured: any real screen reader, TeX compiler or browser MathML
rendering; this is serialiser evidence only.

## Pass 160 — a unit exponent is a script, never raw text

Pass 159 gave each unit factor its own exponent, so pass 160 probed that new path
with malformed exponents. Four edges disagreed across the three outputs:

- `"s^−1"` (U+2212, what a pasted document carries) validated, but exported
  `<mo>−</mo>` / LaTeX `\mathrm{s}^{−1}` — a raw minus sign in math mode, which
  TeX rejects — and spoke `"Unit s^−1."`. `"K^－1"` (U+FF0D) did the same.
- `"m^2^3"` left the second caret as content: MathML `<mo>^</mo>`, LaTeX
  `\mathrm{m}^{2\^{}3}`, where `\^{}` is the *text-mode accent*, so TeX
  typesets "2 ˆ3" and never superscripts; measured.
- `"m^^2"` exported an exponent whose first content was a caret.
- `"m^2 ^3"` was worst: the caret-only token after the space overwrote the
  written exponent, so the value exported as `m^{3}` and spoke "m cubed".
- `"m^0.5"` spoke `"0 .5"`, splitting one number into two.

Now `normalizeExponent()` strips leading carets and folds U+2212/U+FF0D to `-`
and U+FF0B to `+`, matching what `validate.ts` already accepts; `scriptMathML()`
/ `scriptLatex()` nest a second caret instead of escaping it (`m^{2^{3}}`);
`unitFactors()` keeps the **first** exponent on a factor; `speakScripts` reads
signed and decimal exponents whole ("minus 1", "0.5").

Verified: `npm test` 148 files / 1182 tests (+6,
`tests/review-160-unit-exponent-edges.test.ts`; pass-159 and pass-40 pins
unchanged), `npm run build` clean, `sh /control/gate.sh` → cold 65 ms, 0 page
errors, 0 external requests, 0 axe findings, mirror window still has no visible
editing control. The gate needs `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright` in this
container (the default cache path is absent); without it the browser launch
fails and no numbers are produced. Not measured: any real screen reader, TeX
compiler or browser MathML renderer — serialiser and plain-text evidence only.

## Pass 161 — a table row can show you where it is

Feature discovery (F087-2, F079-2, F077-1 reviewed and not adopted); the gap
came from the shipped app. Measured in Chromium against the built bundle,
before the change: the exact-coordinates table had four rows with one button
each, "Speak row". Pressing the Vertex row's button announced the row and left
the graph where it was (`point 31 of 61 · x equals 2.5, y equals -0.25`); after
scrubbing to `point 11 of 61 · x equals -0.5`, pressing the Left root row's
button still spoke the row and changed nothing on the graph. A keyboard user
reading "Left root, x equals 2" had to leave the table and press Next named
point until the marker happened to agree, and a traced row could not move the
shared `namedPointLabel` that Previous/Next named point continue from.

Each row whose label is a real named point on the plotted curve now also offers
"Trace on graph" (`aria-label` starts with that visible label). It parks the
marker through the same `parkOnNamedPoint()` the named-point stepping uses,
speaks the same "Named point N of M: …" sentence with the landmark cue, and
puts the same sentence on the mirror. Measured after: tracing Left root moves the
readout to `named point 1 of 4 · Left root · x equals 2, y equals 0 · on the
x-axis, right of the origin`, the next `]` gives Vertex (so the position is
shared, not a second cursor), tracing Y intercept puts `Named point 4 of 4: Y
intercept, x equals 0, y equals 6, on the y-axis.` on the mirror speech line
with the `intersection, short tick` haptic.

The piecewise branch table reuses the same renderer, and its rows are branch
values rather than landmarks, so the trace button is gated on `traceTarget()`
resolving the label in `graphModel.coordinateRows`; the piecewise table keeps
"Speak row" alone (measured: 6 rows, 1 button each). "Speak row" itself is
unchanged and still only speaks.

Verified: `npm test` 149 files / 1190 tests (+8,
`tests/review-161-trace-named-row.test.ts`; one pass-12 pin moved with the
parking code into `parkOnNamedPoint`, same behaviour), `npm run build` clean,
`sh /control/gate.sh` (with `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`) → cold
60 ms, 0 desktop/narrow overflow, 0 visible editing controls, nav true, 0 page
errors, 0 external requests, 0 axe findings. New buttons measure 78.8 × 35.2 px
at 1280 and the table adds no horizontal scroll at 320 px. Not measured: any
real screen reader or screen-reader announcement timing, and whether the extra
per-row button slows table traversal for real users — 4 more Tab stops in the
default document, 2-4 in other shapes, which is the cost of this change.

## Pass 162 — a document this build refuses is parked, not silently destroyed

Measured in Chromium against the built bundle (`python3 -m http.server -d dist`,
Playwright), before the change: with `stave.document.v1` holding a payload from
another build (`kind: "Gizmo"`), `loadState` returned null, the demo booted, and
the boot render's `saveState` had already overwritten the live key with the fresh
quadratic before the page was first read. `#status` said only "Quadratic demo
loaded", so the saved lesson was gone with no notice and no bytes to recover.

Now `bootStudentWindow` copies a rejected payload to `stave.document.unreadable.v1`
before the demo save (`parkUnreadableDocument`) and the status line says the
document could not be read, naming the copy — or says the copy was not kept when
the second write also fails (quota). Reset removes the parked copy with the other
STAVE keys, so "Reset" still clears everything this app stores.

After: parked bytes 82 === the seeded payload, live key holds the demo, status
names `stave.document.unreadable.v1`, arrow navigation works, 0 page errors,
reset clears the parked key. Gate: cold 58 ms, desktop 0, narrow 0,
visibleEditing 0, nav true, 0 errors, 0 external, 0 axe. `npm test` 150 files /
1196 tests (6 new in `tests/review-5-parked-document.test.ts`); `npm run build`
succeeds.

Not changed (measured, left alone): 40 reset clicks still cost ~33 ms each with
no DOM or heap growth (667 nodes, 9.5 MB), a 300-node stored document is
rejected at load like any other malformed tree, reduced motion is already
satisfied by the `prefers-reduced-motion` media query, and blocked storage boots
fine. Limitation: the notice is text in `#status` (aria-live off), so it is read
when a screen reader reaches the region, not announced at boot; the boot does not
speak without a user gesture.

## Pass 163 — the spoken point is also the visible point

Measured in Chromium against the built bundle, before the change: `S` from the
expression announced "Selected graph point 31 of 61. x equals 2.5, y equals
-0.25, quadrant IV." and left `#status` saying "Quadratic demo loaded" with
`#announcer` empty — `announce()` only speaks and publishes the mirror, and in
the default instrument mode the speech goes to the browser voice, not the live
region. Every other spoken line that matters to the demo (summary, what-changed,
vertex cue, sweeps) already wrote `#status`; `S` was the outlier, so the 0:36
beat of `docs/DEMO.md` changed nothing on screen and could not be recorded
without audio.

Now `announceGraphLine()` (beside `announce()` in `src/main.ts`) writes `#status`
and then announces, and all three branches of `speakCurrentPoint()` — empty
equation, named point, sampled point — go through it. After: `S` leaves the
sentence above in `#status`; `]` then `S` updates scrub output, haptic chip and
status ("Named point 1 of 4: Left root…"); a fresh click on **Speak
coordinates** writes the same line; an edited document updates it too. 0 page
errors. `tests/review-163-speak-coordinates-visible.test.ts` pins the helper, the
three call sites (no bare `announce(` left in `speakCurrentPoint`) and the exact
sentence. `#status` is `aria-live="off"`, so nothing is announced twice.

`docs/DEMO.md` 0:36 now names a mouse-free route measured this pass: from the
table **J**, **2**, **Tab** puts focus on the scrubber (one Tab from the graph
panel); Escape is a dead end there, as it is in every panel, and the row says so
instead of implying Escape returns. The row also points at the status line, so
the beat is visible without sound.

`npm test` 151 files / 1200 tests; `npm run build` succeeds
(`index-pTtCmUMo.js` 158.25 kB / 50.50 kB gzip); gate cold 67 ms, desktop 0,
narrow 0, visibleEditing 0, nav true, 0 errors, 0 external, 0 axe.

Left alone (measured, not release-critical): `S` pressed while the range slider
has focus does nothing, because panel controls keep the letter keys — the demo
row asks for `S` outside the control; no panel releases Escape.

## Pass 170 — the spoken point now says where it sits in the curve

Measured before the change (built bundle, Chromium): `S` at x = 3.85 said only
"Selected graph point 40 of 61. x equals 3.85, y equals 1.5725, quadrant I." —
frame geometry, no branch, no relation to the roots, so a falling-branch point and
a rising-branch point at similar |x| were indistinguishable by ear. `pointStructure`
in `src/ui/summary.ts` now appends "on the falling side"/"on the rising side",
"at the turning point", and "left of both roots"/"between the roots"/"at the left
root"/… ; `withPointPlace` in `src/main.ts` adds it to both point branches and is
guarded by `graphModel.coefficients`, so piecewise graphs get no shape claim.
Returns `null` for a === 0 or non-finite input. `tests/review-170-point-structure.test.ts`
(11 cases). Gate: 158 files / 1251 tests, axe [] , errors [], no overflow.

## Pass 174 — the standard sweep sounds as loud as the zero-line sweep

Measured before the change (built bundle, Chromium, instrumented `AudioContext`):
`P` scheduled every one of its 61 sweep voices at a 0.01 gain peak (~-52 dBFS
amplitude 0.0025), while `Z`'s samples scheduled 0.125 and its reference tone
0.15, and the `V` earcon 0.125 — the same curve, about 22 dB apart, so the
primary playback was the quietest thing in the app. Root cause: `pointToTone`
read a missing delta channel as `delta: 0`, which is the *flat step* claim, so
every un-deltad sample collapsed onto the audio adapter's anti-silence floor.
`NO_DELTA_GAIN = 0.5` in `src/core/sonify.ts` now covers an absent or non-finite
delta; an explicit `delta: 0` still earns the quiet end, so loudness remains a
signal rather than a constant. After: `P` peaks at 0.125, exactly matching `Z`.
`tests/review-174-audio-parity.test.ts` (5 cases) pins the distinction, the
cross-sweep peak parity and the ceiling.

Also measured this pass, no change needed: Escape mid-sweep cancels the live
gain ramps, fades to 0.0001 within 20 ms and leaves no oscillator without a
scheduled stop (0 orphans across 6 voices); rapid `P`/Escape/`P`/Escape did the
same and a later `P` still sounded; `piecewise -> quadratic` restored
`scrub.max` 60, redrew the marker and re-enabled the sweep ("Quadratic graph
restored"), while piecewise withholds the sweep with a spoken reason.

Gate: 161 files / 1269 tests, cold 71 ms, desktop 0, narrow 0, visibleEditing 0,
nav true, 0 errors, 0 external, 0 axe.

## Pass 188 — H reports the selected part's size and shape

Feature discovery. Reviewed hypotheses F106-1, F105-1 and F105-2 in the ranked
list and packet 105/106. The packets are metadata plus abstract excerpts, not a
read paper, and no participant study was run, so the problem statement was used
only to choose a gap: the cursor can read the selected part (`L`) or the whole
document (`W`), and the outline (`O`) lists every part, but nothing answered
"how big and how deep is just this part?" without a walk. F106-1's spoken
complexity summary was the best fit; the experiment it proposes needs five blind
participants and was not attempted.

Measured before the change in headless Chromium 1259 against the built bundle:
on the demo root, `L` returned the full linear reading and `H` did nothing.
After: `H` returns one sentence built from the tree, e.g. "row: 12 parts below
it, 4 levels deep, including 3 operators, 1 fraction and 1 exponent. Document
depth 0." on the root and "fraction: 2 parts below it, 1 level deep. Document
depth 3." on the fraction. It counts descendants, not the focused node; no
uncalibrated "easy/hard" rating is spoken.

`src/ui/complexity.ts` walks the subtree iteratively with a seen set, so cycles
and dangling children cannot loop or count a node twice. `h`/`H` is free and the
existing router still refuses it in text fields. The help table gains one row,
found by filtering for "complexity" (1 of 41 shortcuts match).

Browser checks this pass: root `H` updated `#status` in 20 ms, the fraction's in
5 ms, focus stayed on `#expression` before and after both, a repeated `H` spoke
the same sentence, and typing `h` in the find field left the field value "h"
with the previous status unchanged. No page errors.

`tests/review-188-part-complexity.test.ts` (8 tests) pins the exact sentences,
cross-checks every count on all four fixtures against an independent walk, the
top-three structural kinds and tie-break, stale/dangling/cycle cursors, a
2,000-level restored document, key routing, and the help row.

Limitations: counts are structural facts, not a difficulty score; no blind
participant, screen-reader delivery or cognitive-load measurement was run. The
gate browser check started failing only because the browsers live under
`/ms-playwright`; with `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright` it reports cold
70 ms, desktop 0, narrow 0, visibleEditing 0, nav true, 0 errors, 0 external, 0
axe.

## review-250 — physics studio: no false "0 N" for small forces

- Evidence: `formatNumber()` used `toFixed(3)`, so the model's 0.0002 N from
  `2 kg × 0.0001 m/s²` was rendered "0 N" beside a right-pointing arrow. The
  diagram `<desc>` also said "0 newtons points right".
- Change: `src/core/physics-studio.ts` keeps three decimals for ordinary values
  and uses three significant figures below 0.001, with a `× 10ⁿ` fallback below
  1e-12. `src/main.ts` sets/removes `aria-invalid` for student-input refusals and
  commits the field on Enter; `index.html` documents the Enter route. The maths
  graph, shared mass reader, validator and SI units are untouched.
- Tests: new `tests/review-250-physics-small-values.test.ts` (10 cases) pins
  0.0002 N, exponent input, negative direction, true zero, formatting boundaries,
  scientific fallback and the field wiring. `npm test` → 198 files / 1562 tests
  passing; `npm run build` succeeds; gate → cold 86 ms, desktop 0, narrow 0,
  visibleEditing 0, nav true, errors [], external [], axe [].
- NOTRUN: no screen-reader session; `aria-invalid` and Enter are source-pinned
  and the gate reports no axe findings. Spoken scientific notation is unverified.

## review-251 — walk: ordinal of the current branch ("Sibling 2 of 5.")

- Evidence (hypothesis F164-1, Turn Direction Overlay): `/evidence/packet-164.json`
  is metadata/abstract only and its source is outdoor wayfinding sonification
  (https://doi.org/10.1016/j.ijhcs.2023.103057); no user was tested, so the
  overlay and its "20% faster across 30 trials" criterion are not shipped.
  Measured on the shipped quadratic through the real reducer: every stop in
  `x² − 5x + 6`'s five-operand row spoke the same shape of sentence ("term x.
  depth 2, inside row. Path: row, term x.") with no ordinal, so a solver had to
  count presses from the last remembered landmark.
- Change: `siblingPositionCue()` in `src/core/boundary.ts`, used by
  `moveAnnouncement` in `src/ui/app.ts` ahead of the node sentence. Cues only a
  horizontal move between two children of one parent with three or more
  children; climbs, descents, jumps, two-branch parents and edge no-ops stay
  silent. Wording is an engineering default, not a validated optimum.
- Tests: new `tests/review-251-sibling-position.test.ts` (11 cases) pins the
  quadratic (5 children) and chemistry (6 children) ordinals through both the
  pure function and Right/Left presses, plus silence for vertical moves, jumps,
  two-branch parents, unknown ids, no-ops and the 120-character sentence budget.
  `npm test` → 199 files / 1573 tests; `npm run build` succeeds; gate → cold
  90 ms, desktop 0, narrow 0, visibleEditing 0, nav true, errors [], external [],
  axe [].
- NOTRUN: no screen-reader session and no comprehension study of the wording;
  the ordinal is speech/status text, so it is untested for prosody.
