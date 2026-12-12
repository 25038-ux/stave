
## review-12 — exact named-point navigation (F900-1)

The sweep grid (61 samples) never lands on the demo roots (nearest 2.05 / 2.95), so
`[` / `]` and the two "named point" buttons now step the marker onto the exact
coordinate-table points (left root, vertex, right root, y intercept), announced as
"Named point 2 of 4: Vertex, x equals 2.5, y equals -0.25." The anchor is held by row
label, so an edit refreshes the exact values and a point that stops existing is dropped
rather than shown stale. Stepping does not wrap; the ends announce first/last. Verified
in headless Chromium against `dist/` (marker cx 275.89 at the 2.05 sample vs 273.21 at
x = 2) with no page errors; gate axe findings stayed empty.
# STAVE status — acceptance tests A1–A20

Evidence base: `npm test` → 22 files, 211 tests passing; `npm run build` →
`tsc -b && vite build` succeeds (65.46 kB JS / 21.34 kB gzip).
Statuses are deliberately conservative. Anything that requires a real browser,
a real screen reader, or real hardware is `NOTRUN`, even where the underlying
logic is unit-tested.

| ID  | Verdict | Evidence |
|-----|---------|----------|
| A1  | PASS (unit) | Every structural move announces: `tests/C-app.test.ts` “announces every structural move and never leaves the tree”, `tests/A-cursor.test.ts` “announces node, depth and path as deterministic data”. Live screen-reader delivery not run. |
| A2  | PARTIAL (measured) | Review-3 measured it exhaustively (`tests/review-3-a2-nav.test.ts`, BFS over the 8 structural commands, 4 fixtures): every node reachable, no trap, worst case in the demo fixture **6 keys** for exactly one node (`num`, the fraction numerator); 12 of 13 demo nodes ≤ 5. Review-10 adds an additive operand scan (`N` / `Shift+N`; `tests/review-10-a2-operand-scan.test.ts`) and reruns the exhaustive BFS over all 8 commands **plus** both scans on the same 4 fixtures: every node still reachable, no trap, and **all 13 demo nodes ≤ 5 keys** (worst case 4; `num` is 3). The arrows-only cost map is pinned in the test at 6 keys for `num`, so the fixed fixture and existing navigation were not retuned. What exists: O(1) `focusNode` direct access (`tests/A-cursor.test.ts` “supports bounded direct focus…”), DFS reachability of every fixture node (`tests/integration.test.ts` “reaches every demo node…”), and a published depth bound `DEMO_MAX_DEPTH = 4` announced when exceeded (`tests/A-validate.test.ts`). Keyboard-only/AT walkthrough remains MANUAL NOTRUN. |
| A3  | PASS (module) | All 16 `NODE_KINDS` render through the real renderer: `tests/review-2-a3-render.test.ts` (8 tests) asserts one element per node of the all-kinds fixture, the accessible label per kind, fraction numerator/bar/denominator order, nested children preserved, and the read-only mirror variant. All three speech registers cover all 16 kinds (`tests/B-speech.test.ts`). Real browser visual output is **NOTRUN** (no DOM/browser here; the test uses a minimal document stub). |
| A4  | PASS (unit) | Prosody queue with 90 ms structural gaps: `tests/B-speech.test.ts` (queue FIFO, gap, coalescing, cancellation). Audible output not listened to. |
| A5  | PASS | Inclusive 400–1400 Hz band: `tests/B-sonify.test.ts` “uses an inclusive 400-1400 Hz hard limit”; `tests/integration.test.ts` “keeps every sonification tone inside the 400-1400 Hz band”. |
| A6  | PASS | Exact coordinates spoken, not sonified approximations: `tests/B-sonify.test.ts` “speaks exact values rather than sonified approximations”; `tests/integration.test.ts` “speaks exact coordinates rather than rounded ones”. |
| A7  | NOTRUN (gap) | No piecewise construct exists in `src/` (grep for `piecewise` finds nothing) and no fallback path is implemented. Recorded as an open gap, not claimed. |
| A8  | PASS (unit) | Five haptic classes with patterns, support detection and visible fallback: `tests/B-haptic.test.ts` (15 tests). No device vibration was fired. |
| A9  | NOTRUN | Requires NVDA + JAWS in Firefox reading exported MathML. The MathML serialiser is unit-tested (`tests/D-export.test.ts`, `tests/integration.test.ts`), but screen-reader consumption was not verified. |
| A10 | PASS (unit) | Alt text linearised from the tree: `tests/D-export.test.ts` alt-text tests; one-line output asserted in `tests/integration.test.ts`. “Grammatical” is not a machine-checked claim. |
| A11 | PASS (unit) | Reduced motion changes no tree/cursor/announcement state: `tests/integration.test.ts` “changes no tree, cursor or structural announcement when motion is reduced”; CSS switch asserted in `tests/C-surface.test.ts`. |
| A12 | NOTRUN | One-column layout at ≤30rem exists in `src/style.css`, but 400 % browser zoom with no horizontal scroll was not measured. |
| A13 | PARTIAL | Keyboard map is unit-tested (`tests/C-keys.test.ts`, 5 tests: shortcuts, Escape, chords, typing). A full authoring task driven keyboard-only in a browser was not run. |
| A14 | PARTIAL | Mirror publishes on state change and heartbeat, read-only (`tests/integration.test.ts`, `tests/C-mirror.test.ts`). Speaks, haptic class AND the current speech line are asserted at module level: `tests/review-6-a14-mirror-haptic.test.ts` (sticky haptic class fixed), `tests/review-7-a14-mirror-speech.test.ts` (speech line now follows every spoken line, including S / vertex cue / T / published message). Cross-window latency in a real second viewport is now measured (review-21 addendum: 14-20 ms cold join, 7-9 ms per key); screen-reader delivery of the mirror is still NOTRUN. |
| A15 | PASS | `mech` rejects mass ≤ 0 accessibly without blocking authoring: `tests/D-chem-mech.test.ts` (“warns accessibly and disables simulation for mass <= 0”, “does not block authoring…”), warning surfaced through the shared summary in `tests/integration.test.ts`. |
| A16 | PASS | Reset clears the store and restores the demo: `tests/C-state.test.ts` “resets to a clean quadratic document”; reset button bound in `src/main.ts`. |
| A17 | PASS (static) | No `fetch`/`XMLHttpRequest`/`WebSocket`/`EventSource`/`sendBeacon` in app code; asserted in `tests/integration.test.ts` and `tests/C-wiring.test.ts`. A packet capture during a live session was not performed. |
| A18 | NOTRUN | Zero console errors needs a browser session; it is not observable from the Node test runner. |
| A19 | PASS | A new data-only pack loads with no engine change: `tests/packs-schema.test.ts` “accepts a new data-only pack without engine changes”. |
| A20 | NOTRUN | Cold-start timing was not measured in a browser. Build size as a proxy: 65.46 kB JS (21.34 kB gzip), 11.31 kB CSS, 23 modules. |

## Known limitations

- A2, A9, A12, A13, A14, A18, A20 are the honest gaps: unit/module-level
  coverage exists, browser/screen-reader/hardware verification does not.
- A3 is covered at module level only; the rendered result was never inspected
  in a browser or with a screen reader.
- A7 is unimplemented, not merely unverified.
- No claim of being first, best, or superior is made anywhere in the docs.

## Review-1 attempt 2 addendum

- A13 upgraded from PARTIAL to **PASS (reducer level)**: `tests/review-a13-authoring.test.ts`
  drives the documented key map + reducer through a full `x^2 = 4` authoring task
  and export. Browser keyboard task and screen-reader delivery remain NOTRUN.
- A real authoring crash was found and fixed: `scaffold()` in `src/ui/app.ts`
  returned the pre-insert tree for Sup/Sub/Root/Group/Func, so `focusNode`
  threw `unknown node: term-2`. A7 and the rest of the verdicts are unchanged.

## Review-2 addendum (integration)

- A3 upgraded from PARTIAL to **PASS (module)**: `tests/review-2-a3-render.test.ts`
  renders all 16 kinds through `renderMath` with a minimal document stub.
- That new test found a real rendering bug: token kinds (`Term`, `Op`, `Delim`,
  `Greek`, `Charge`, `Arrow`, `State`, `Vector`) set `el.textContent`, which
  discarded children rendered a moment earlier. In the quadratic demo the
  exponent on `x` and the whole fraction inside `5x` never reached the screen:
  9 of 13 nodes were rendered. Fixed in `src/ui/math.ts` by appending the token
  text and then the children. 13/13 nodes now render, and nested children
  survive for token kinds.
- Unchanged: A9, A12, A18, A20, screen-reader delivery, vibration hardware and
  user testing remain **NOTRUN**; A2, A13, A14 remain PARTIAL.

## Review-4 addendum (integration)

- A18 upgraded from **NOTRUN** to **PARTIAL (module)**: `tests/review-4-a18-boot.test.ts`
  (5 tests) boots the real `src/main.ts` against a stub document whose id table is
  parsed from the shipped `index.html`, with `console.error/warn/log` spied across
  the whole boot, timers stubbed so the 800 ms mirror heartbeat is driven
  deterministically, and a real `BroadcastChannel` listener on the published
  message. Both window roles (`student`, `?mirror=1`) boot without throwing or
  logging, wire the surface they claim to wire, publish one live-region owner per
  channel and start with reduced motion off. A real browser console (A18 as
  literally specified), paint, layout, `<dialog>` behaviour, speech delivery and
  cold start remain **NOTRUN**. No product source file needed changing.
- Unchanged: A9, A12, A20, screen-reader delivery, vibration hardware and user
  testing remain **NOTRUN**; A2, A13, A14 remain PARTIAL; A2's literal 5-key
  bound still fails on one demo node (`num`, measured 6).

## Review-7 addendum (integration)

- A14 fidelity fixed: the mirror's "current speech line" (BUILD-SPEC-v1 §10) was only updated by
  tree transitions, so `S`, the vertex cue, `T`, the piecewise fallback and stop/play notices were
  spoken while the mirror showed the previous structural sentence. `announce()` in `src/main.ts`
  now owns that line and a `publishMirror()` helper posts only changed payloads.
  Evidence: `tests/review-7-a14-mirror-speech.test.ts` (5 tests, 4 failing before the fix).
- A14 stays **PARTIAL**: same-process fidelity only; A9, A12, A18, A20, cross-window latency,
  vibration hardware and all human-user tests remain **NOTRUN**. A2's literal 5-key bound still
  fails on one demo node (`num`, 6).

## Review-8 addendum

- **A7 is implemented, not missing.** `src/ui/piecewise.ts` plus the
  `PiecewiseSpec` / `piecewiseFallback` / `piecewiseGraphModel` / `togglePiecewise`
  path in `src/main.ts` provide the discontinuous fallback; exercised by
  `tests/review-8-interactions.test.ts`. The row above predates that code.
- **A18 is now PARTIAL (module).** `tests/review-8-interactions.test.ts` (11
  tests) drives structural keys, all 16 insert kinds, value edit/remove,
  exporters/copy, pack switching, piecewise toggle/scrub, settings, help, mirror
  fallback, validation/reset and the heartbeat through the real shell, asserting
  zero handler errors in every case. Browser console output remains NOTRUN.
- Current totals: 33 test files, 287 tests passing; build 24 modules,
  70.08 kB JS (22.88 kB gzip), 11.31 kB CSS (3.14 kB gzip).
- A9, A12, A20 and all hardware/screen-reader/user testing remain NOTRUN.

## Review-9 addendum (instructor mirror)

- **Bug:** at `?mirror=1` seven enabled editable fields were visible and operable.
  `hidden = true` was applied to `#app` and `.site-footer`, but the authored
  `.app { display: grid }` and `.site-footer { display: flex }` rules outrank the
  UA `[hidden] { display: none }` rule. Chromium (1280x820) computed
  `display: grid` / `flex` with one client rect each, so the student form was
  still rendered behind the mirror.
- **Fix:** one global `[hidden] { display: none !important; }` guard in
  `src/style.css`; `hideStudentSurface()` in `src/ui/mirror.ts` marks
  `.skip-link`, `.site-header`, `#app`, `.site-footer` and `#help-dialog` as
  `hidden`, `inert` and `aria-hidden="true"`. The mirror window is
  `tabindex="-1"` and receives focus on boot; `#mirror-wait` is a
  `role="status"` live region that moves from its waiting text to
  "Live. Receiving the student document from this device." on the first
  message (it is no longer hidden, so the state stays announced).
- **Chromium evidence (real page, Playwright):** `visibleEditing` **7 → 0**;
  all five containers `display: none`, zero client rects, `inert`, `aria-hidden`;
  `document.activeElement` is `#mirror-window`; eight Tab presses stay on
  `BODY` and never reach a student control; waiting text is announced via
  `role="status"`; after `ArrowDown` in the student window the mirror shows
  cursor "term x", 13 rendered nodes and the matching speech line; no page
  errors. `sh /control/gate.sh`: `visibleEditing 0`, `desktop 0`, `narrow 0`,
  `nav true`, `errors []`, `external []`, `coldMs 62`.
- **Axe (measured, not a compliance claim):** the mirror page has **no**
  serious/critical violations. The student page has two **pre-existing**
  serious findings in the math editor — `label-content-name-mismatch` (18
  nodes) and `nested-interactive` (5) — because `src/ui/math.ts` puts
  `role="button"` on every node, nesting buttons. This change did not
  introduce or fix them; they are recorded as an open gap.
- **Totals:** 34 test files, 295 tests passing; build 24 modules, 70.38 kB JS
  (22.99 kB gzip), 11.34 kB CSS (3.15 kB gzip). A14 and A18 remain **PARTIAL**
  (same-process and stub evidence only); A9, A12, A20 and all hardware /
  screen-reader / human testing remain **NOTRUN**.

## Review-10 addendum (A2 operand scan)

- **Gap:** with only the eight structural commands, `num` (the `5` numerator inside
  `x -> frac`) costs six keys: `Down` (lhs), `Down` (term), `Right` (minus),
  `Right` (x), `Down` (frac), `Down` (num). Old route, pinned in the new test.
- **Alternatives considered:** (a) make `Down` on `lhs` skip to `x` — changes the
  documented child-entry semantics; (b) make `Right` skip operators — changes
  “next sibling” and the visible walk; (c) number keys for direct child access —
  collides with screen-reader quick navigation and adds hidden state. Rejected:
  all three weaken or retune existing navigation.
- **Change:** additive operand scan. `N` = next leaf token in document order,
  `Shift+N` = previous. From a container, `N` enters its first operand; at either
  end the cursor stays put and the reducer says “Already at the first/last
  operand.” No wrap, no trap, tree never mutated. `src/core/cursor.ts` gains
  `operandOrder` and `scanOperand`; `CursorState`, `CursorCommand`, `StaveTree`
  and the spec are unchanged. Wired through `src/ui/keys.ts`, `src/ui/app.ts`
  (`scan-operand` action), `src/main.ts`, and the help table in
  `src/ui/describe.ts` (the in-app guide is generated from `helpRows()`).
- **Exhaustive reachability evidence:** `tests/review-10-a2-operand-scan.test.ts`
  runs BFS over 8 commands + 2 scans on the quadratic demo, the 16-kind showcase,
  a chemistry reaction and a mechanics system; every node reachable, every
  transition stays in the tree with a consistent cursor; the quadratic max is
  **4** (`frac`, `plus`, `den`), `num` is **3** (`N`,`N`,`N`). It also pins the
  fixed 13-node fixture shape and the arrows-only cost map (num = 6) so the
  fixture cannot be softened to fake the bound, and tests key routing, text-field
  suppression, announcements, edge messages, and tree immutability.
- **Totals:** 35 test files, 305 tests passing; build 24 modules, 71.39 kB JS
  (23.27 kB gzip), 11.34 kB CSS (3.15 kB gzip). A2 keyboard-only/AT walkthrough
  and all screen-reader/hardware/user checks remain **NOTRUN**.


## review-16 — axis-relative graph read-out (F003-1)

The scrub `<output>` and the spoken current point now name where the selected point
sits: "x equals 2.5, y equals -0.25, quadrant IV"; the demo roots read "on the
x-axis, right of the origin"; the y intercept reads "on the y-axis, above the
origin". This is additive wording on the existing slider and `[` / `]` named
points — no new key, tree, export or sonification range changed, and the exact
coordinates still come first. `graphRegion` / `graphPointSpeech` live in
`src/ui/graph.ts`; the coordinate table keeps its compact speech.
`coordinateRows` now records roots with y = 0 exactly instead of an evaluated
floating-point residual (observed 1.11e-16 for x² − 3x + 1), which would
otherwise have been labelled as a quadrant.

Verified: `npm test` → 39 files / 337 tests passing; `npm run build` → OK
(74.69 kB JS / 24.32 kB gzip). The real boot path writes the region into
`#scrub-output` (stub-DOM test). NOTRUN: browser paint and the Playwright gate
(no browser binary in this workspace and downloads are disallowed), screen-reader
delivery, and axe for this pass. Manual check still needed: scrub with NVDA/JAWS
and confirm the added words do not double-speak the slider's own value echo.

## Review-17 addendum (Tab exit / keyboard trap)
- Fixed WCAG 2.1.2: `Tab` on the last traversal node and `Shift+Tab` on the first
  now release focus out of `#expression` instead of being swallowed (helper
  `expressionExit` in `src/ui/keys.ts`, wired in `src/main.ts`, status message set).
- Measured: baseline 25 Tabs never left the editor; now 12 stay in-surface and
  Tab 13 lands on `#value-input` (headless Chromium 1259), 0 page errors.
- `npm test` 346/346 (40 files); gate `axe []`, `nav true`, desktop/narrow overflow 0.
- Target size (SC 2.5.8) re-measured: 16-22px controls pass via the spacing
  exception (clearances 6-42px); no CSS change.
- Still NOTRUN: screen-reader announcement of the exit status, manual AT walkthrough (A2).

## Review-21 addendum (instructor mirror: two-window latency and stale readouts)

Measured in headless Chromium 1259 (Playwright, `dist/` on 127.0.0.1), one student
window and one `?mirror=1` window on the documented local `BroadcastChannel`.
Baseline was taken with the pre-fix build; every number below is a real
navigation/keystroke measurement, not an estimate.

- **Defect 1 — late join waited for the heartbeat.** The mirror published nothing
  until the student's 800 ms heartbeat. Load-event to first rendered node:
  **410 ms** when the mirror URL was opened directly and **706 ms** through the
  "Open mirror window" button (the student published before the popup had
  attached its listener). The mirror window now sends a typed
  `{type:"mirror-request",version:1}` on boot and the student answers with the
  current snapshot, bypassing the de-duplicating payload cache. Same measurement
  after the fix: **20 ms** (direct URL) and **14 ms** (button).
- **Defect 2 — a structural move could be invisible.** Demo root `quad` and its
  left row `lhs` are both `Row` nodes, so both rendered as "row"; one `ArrowDown`
  left the mirror's Cursor field byte-identical and a 2 s wait for a change timed
  out. The readout now carries depth (`row · depth 0` → `row · depth 1`), and the
  move is visible in **11 ms**. A unit test asserts that every parent/child pair
  in the shipped demo tree (12 pairs) has a distinct readout.
- **Steady state:** per-key student→mirror delivery 7-9 ms on four consecutive
  structural keys (arrow, operand scan, reverse scan, arrow), well inside the
  100 ms figure.
- **Rapid input:** ten keys with no waits between them; mirror cursor, speech
  line and node count were identical to the student's own values afterwards.
  `BroadcastChannel` preserves order, so no message is skipped.
- **Reset:** `#reset-button` clears storage and restores the demo; the mirror
  showed `row · depth 0`, "row. at the root. Path: row.", 13 nodes - identical
  to the student - and the next move reached it in 9 ms.
- **Load:** both windows boot with no page errors; the mirror starts at "—" only
  until its own request is answered (14-20 ms), then reports the live document.
- `sh /control/gate.sh` (with `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`):
  `coldMs 80`, `desktop 0`, `narrow 0`, `visibleEditing 0`, `nav true`,
  `errors []`, `external []`, `axe []`.
- `npm test` 42 files / 364 tests passing (8 new in
  `tests/review-21-mirror-join.test.ts`); `npm run build` succeeds,
  78.41 kB JS (25.53 kB gzip), 11.35 kB CSS.

Limits: same-device, same-origin only, and two *student* windows on one channel
interleave their snapshots (observed while probing; the brief uses one student
window per device). Screen-reader delivery of the mirror remains NOTRUN, and no
claim is made about it. A14 stays **PARTIAL** for that reason.

## Review-22 addendum (help returns focus — F900-3 subset)

Found by probing the built app, not by reading the source: focus `#expression`,
press `?`, press `Escape` → focus landed on the footer `#help-open`, and the next
`ArrowDown` moved the equation cursor while the visible focus ring stayed on the
footer button. A keyboard user lost their place in the editor every time they
consulted help. There is no undo in the app, so the "after undo" half of F900-3
is out of scope and not claimed; export already sends `Escape` back to the editor.

Change: `src/ui/focus-return.ts` (DOM-free policy) remembers the invoking element
before `showModal()` and restores it with `preventScroll` on every close path
(Escape / `?` toggle, Close button, backdrop click). A detached or missing origin
falls back to `#expression`; only if that is gone does the footer button win.
Closing announces and shows "Help closed. Back at <node>, depth <n>." The stored
origin is cleared after one restore, so a later close cannot move focus again.

Measured in headless Chromium 1259 against `dist/`: baseline active element after
`Escape` = `button#help-open`; after the fix `div#expression`, cursor line still
"term x" at depth 2, and `ArrowDown` then announces depth 3 while focus stays on
`#expression`. `?`-toggle, Close-button and backdrop closes all return focus.
`sh /control/gate.sh`: `coldMs 56`, `desktop 0`, `narrow 0`, `visibleEditing 0`,
`nav true`, `errors []`, `external []`, `axe []` (no new findings).
`npm test` → 43 files / 371 tests passing; `npm run build` → OK (79.32 kB JS /
25.81 kB gzip). Tests: `tests/review-22-help-focus-return.test.ts` (7 policy tests).
NOTRUN: screen-reader announcement of the return, and real AT/browser matrix.

## Review-23 addendum (adversarial review of the carets/underscore export diff)

- **Bug found by adversarial input, not by a test suite failure.** The review-15
  inline-script writer fed a whole token *sequence* into two-child MathML slots.
  Reproduced before the fix by exporting single values through `toMathML`:
  `Term "2x^2"` → `<msup><mn>2</mn><mi>x</mi><mn>2</mn></msup>` (3 children),
  `Unit "kg m^2"` → 4 children, `Charge "1+"` → 3 children. MathML Core defines
  `msup`/`msub`/`msubsup`/`mover`/`mfrac` with fixed arity (2/2/3/2/2), so the
  consumer dropped everything after the second child: "2x^2" was read as 2 with
  superscript x. LaTeX kept the whole base (`2x^{2}`), so the two exports also
  disagreed.
- Change: `topLevelCount` + `groupRow` in `src/core/export.ts` wrap a
  multi-element sequence in one `mrow`; applied to the inline-script base and
  script, `scriptContent` (Sup/Sub values), unit exponents, and both charge
  paths. A single-element sequence is passed through unchanged, so `x^2` still
  exports `<msup><mi>x</mi><mn>2</mn></msup>`.
- Malformed inputs that stay literal, unchanged and well-formed: `x^`, `^2`,
  `x^{2`, `x^{}`, `x^2^3`, `m^2/s^2`, `x^(2)`.
- Tests: `tests/review-23-export-script-arity.test.ts` (24 tests) parses the
  exported MathML and asserts slot arity across 17 term values (including a
  200-character base, `x^2^^^^^^^^` and `x^<2>`), unit and charge values, LaTeX
  base agreement, and brace balance. Reverting the five `groupRow` call sites
  makes 9 of them fail; the file was restored and checksum-verified.
- Verified in headless Chromium 1259 against `dist/`: focused a `Term` via
  `#cursor-line`, set its value to `2x^2`, opened the MathML export →
  `<msup><mrow><mn>2</mn><mi>x</mi></mrow><mn>2</mn></msup>`, zero arity
  offenders, LaTeX `2x^{2}`, no page errors. `sh /control/gate.sh`
  (with `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`): `coldMs 60`, `desktop 0`,
  `narrow 0`, `visibleEditing 0`, `nav true`, `errors []`, `external []`,
  `axe []`. `npm test` → 45 files / 405 tests; `npm run build` → OK
  (80.81 kB JS / 26.38 kB gzip).
- NOTRUN: screen-reader consumption of the exported MathML (A9) and any
  browser/AT matrix; no claim is made that the fallback wording is understood.

## Pass 23 — `W` reads the whole equation (feature discovery)

- Feature gap: the instrument spoke one node at a time, repeated that node (`R`),
  described the graph (`G`) and exposed linearised alt text in the export panel,
  but there was no way to hear the whole document in one action while staying in
  the editor. Measured baseline: 467 tests after the change; earlier passes could
  only rebuild the whole reading by arrowing through every node or by opening the
  export textarea, which moves focus out of the expression.
- Implemented: `readWholeEquation` (`src/ui/read-all.ts`) speaks the canonical
  `toAltText` linearisation followed by the focused node and its depth. `W` routes
  to it through `src/ui/keys.ts`; the help table documents it. The reading and the
  alt-text export share one `exportOptions()` in `src/main.ts`, so the equation
  part of the announcement is the export string, not a second description.
- Edge cases covered: every one of the 13 demo nodes returns the same equation
  with its own focus sentence; a reducer value edit changes the reading (no stale
  text); an empty document says it is empty instead of announcing a bare prefix;
  a removed node is reported as "not on a node in this document" while the
  surviving document is still read; pack symbol speech is passed through.
- Verified: `npm test` → 50 files / 467 tests; `npm run build` → OK (85.79 kB JS).
  Headless Chromium against `dist/`: pressing `W` after `M` put
  "Whole equation. X to the power of 2 minus x fraction numerator 5 over
  denominator 1 end fraction plus six equals zero. Focused on row, depth 0."
  in the mirror speech line, byte-identical to the visible alt-text export, with
  no page errors. Gate: `coldMs 52`, `desktop 0`, `narrow 0`, `visibleEditing 0`,
  `nav true`, `errors []`, `external []`, `axe []`.
- NOTRUN: audible screen-reader delivery, speech rate/length tolerance for long
  documents, and any user testing of whether one long utterance is preferable to
  node-by-node reading. The reading is unbounded in length by design; a
  sentence-by-sentence mode is the follow-up if long documents prove tiring.

## Pass 31 — a fraction cannot lose an operand (authoring correctness)

- Reproduced defect: the quadratic's `frac` children are positional. Selecting
  `num` (5) and pressing `Remove` left `den` (1) as child 0, so MathML exported
  `<mfrac><mrow><mn>1</mn></mrow><mrow/></mfrac>`, LaTeX `x^{2}-x\frac{1}{}+6=0`,
  alt text "fraction numerator 1 over denominator end fraction" — and the status
  line still said "No structural errors. No warnings." Authoring a quadratic
  includes editing its fraction, which is exactly where this bites.
- Fix (two layers): `requiredOperand` in `src/ui/app.ts` refuses the removal of a
  `Frac` numerator/denominator with `The numerator is required in a fraction.
  Nothing was removed. Change its value in the value field, or press Escape to
  select the whole fraction and remove that.` (error haptic, history untouched,
  tree identity unchanged). If the fraction arity is already wrong, the slot is
  named "operand" instead of guessing which survivor remains. A new
  `validateFractionOperands` in `src/core/validate.ts` reports any `Frac` whose
  child count is not 2 as a `fraction-operands` warning anchored on the fraction,
  so restored/imported trees can still be found with `E` and repaired.
- Tests: `tests/review-37-fraction-operands.test.ts` (10 cases) covers refusal of
  both slots, whole-fraction removal still allowed, the "operand" wording for a
  pre-broken tree, warning text/`nodeId` for 0/1/3 children, `validateDocument`
  surfacing the warning without failing the document, the export difference that
  motivates the guard, and an ordinary sibling removal + undo that restores
  byte-identical exports.
- Verified: `npm test` → 57 files / 528 tests; `npm run build` OK (92.62 kB JS);
  gate (with `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`) →
  `coldMs 62`, `desktop 0`, `narrow 0`, `visibleEditing 0`, `nav true`,
  `errors []`, `external []`, `axe []`.
- NOTRUN: real screen-reader delivery of the refusal announcement, and no user
  test of whether authors prefer the refusal to an automatic scaffolding of a
  placeholder operand. Same arity guard for `Sup`/`Sub`/`Root`/`Group`/`Func` is
  the next candidate; today only `Frac` has positional slots declared.

## Pass 35 — redo after undo (feature discovery)

- Reproduced gap: `U` implemented undo by taking the newest snapshot off
  `state.history` and discarding it. One extra press, or an undo made only to
  compare two versions of a term, left the author re-authoring the edit node by
  node (verified in the real browser: after Remove → U → a second U said "No
  earlier edit is left to undo." and there was no path forward).
- Change: `AppState.future` is a second bounded `EditSnapshot` stack. Undo pushes
  the post-edit state (tree, cursor, label, and — only for whole-document
  replacements — the lexicon/settings it installed) onto it; `reduce({type:
  "redo"})` restores that state, puts the pre-redo state back on the undo stack
  under the same label, and announces `Redone: …` plus what remains. Any new
  edit clears the redo branch via `remember`, so a redo can never overwrite newer
  work. `Y`/`y` is the shortcut; the button beside Undo shows `Redo (n)` and is
  disabled when the stack is empty. Help's U row now points at Y and a Y row was
  added; the 9-chip hero legend was left alone because an existing regression
  test pins that affordance row.
- Tests: `tests/review-38-redo.test.ts` (12 cases) — byte-identical export
  round-trip through U/Y, U/Y toggling, empty-stack no-op, branch clearing on a
  new edit, refused edit preserving redo, value commit redo, lexicon/settings
  restored only for whole-document edits and surviving a pack switch after an
  ordinary undo, HISTORY_LIMIT bound, key mapping (incl. text fields and chords),
  single help row, and HTML/main wiring.
- Verified: `npm test` → 60 files / 551 tests; `npm run build` OK (94.90 kB JS);
  gate (`PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`) → `coldMs 61`, `desktop 0`,
  `narrow 0`, `visibleEditing 0`, `nav true`, `errors []`, `external []`,
  `axe []`. Browser script against `dist/`: LaTeX
  `x^{2}-x\frac{5}{1}+6=0` → remove → `-x\frac{5}{1}+6=0` → U restores it
  byte-for-byte (`Undo (1)`→`Redo (1)`) → Y removes it again; no page errors.
- NOTRUN: screen-reader delivery of the U/Y announcements, and no human test of
  whether authors expect Y (rather than Ctrl+Y) as the redo key. The export
  panel still shows the last-exported LaTeX until the export button is pressed
  again; that is pre-existing and unchanged.
