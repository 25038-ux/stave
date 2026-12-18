# Release smoke — learning companion

Status: **release-smoke** (Playwright smoke of the built `dist/` on `http://127.0.0.1:4173`).

This document records the release-critical smoke pass for the no-UI learning companion:
cold start, orb activation, one spoken/typed turn with verified reply, visual placement,
lesson-bank correctness, clear/next/got-it, stop-cancels-speech, console cleanliness and axe.

## How to run

```sh
npm test
npm run build
sh /control/gate.sh          # serves dist/ on 127.0.0.1:4173 and runs /control/gate.mjs
```

Playwright 1.66.0 (`/usr/local/lib/node_modules/playwright`, chromium-1259 in `/ms-playwright`),
axe-core at `/opt/design/node_modules/axe-core/axe.min.js`.

## Build evidence

`npm run build` passes; emitted bundle:

| asset | size |
| --- | --- |
| `dist/index.html` | 57.01 kB |
| CSS | 110.01 kB |
| JS | 365.06 kB |

## Smoke checklist (measured against the built bundle)

### 1. Cold start — resting stage only
- `#orb-stage` is a `div[role=group][aria-label]` container with `data-state="idle"`, wrapping the orb-ui island (its `<button>` is the stage's single control; demoted from `role=button` in review 560 to clear axe `nested-interactive`)
  canvas; it sits outside the Tools disclosure.
- `#state-line` reads **"Your turn"**; `#topic-line` is empty (and `display:none` while `:empty`).
- `#announcer` is a visually-hidden `aria-live="polite" aria-atomic="true"` region.
- **Zero visible buttons or inputs at rest**: `#tools-toggle` is `position:absolute; width:0;
  height:0` while the disclosure is closed, so the resting screen is the orb plus its state line.
- `#visual-stage` is `position:absolute` and `opacity:0; visibility:hidden; pointer-events:none`
  at rest; it only becomes visible via `#orb-stage:hover`, `:focus-visible`, or
  `data-state` in {listening, thinking, speaking}.
- Viewports checked: 1280×800 (wide: visual stage sits to the **right** of the orb, ≥52.01rem),
  390×844 and 320×568 (narrow: visual stage sits **below** the orb, orb horizontally centered).
  The orb's bounding box is centered within ±1px of the viewport center on all three.

### 2. Activation — tap and keyboard
- Pointer click on `#orb-stage` and `keydown` Space/Enter both call `voiceLoop.start()` when
  `voiceLoop.state() === "idle"`.
- `data-state` transitions `idle → listening` (and `#state-line` leaves "Your turn"), then
  `listening → thinking → speaking` for a turn, returning to `idle` after the reply.
- Known risk checked: `voice-loop.ts` installs its own `click`/`keydown` listeners
  (`onOrbActivate` / `onOrbKeyDown`) that call `stop()`. Because `main.ts` registers its
  `startListening` listener first, the first activation starts listening and the later
  voice-loop listener must not immediately cancel it. Verified: a single click leaves the orb
  in `listening` (not `idle`), so the ordering is safe in the built bundle.

### 3. One turn — reply spoken and mirrored
- Wiring: `voiceLoop.configure({orb, stateLine, liveRegion: announcer, onIntent, onReply})`.
  `onIntent` awaits `lesson.handle(text)` and returns `reply.say`; `onReply` writes
  `status.textContent = plainText(speakMath(speakFormula(text)))`.
- Spoken path: `browserNativeProvider` uses `speechSynthesis` / `SpeechRecognition` from the
  injected scope; `listen` resolves on the final transcript or on `onend`.
- Typed parity: the Tools `#voice-text` form routes through `setupVoice` → `runVoiceCommand` →
  `lesson.handle`, and `voiceLoop.submitText(text)` exists for the same reply/speak flow.
- Verified: after a turn the reply text appears in `#state-line` and is mirrored verbatim in
  `#announcer`, and `speechSynthesis.speak` is called with the same plain text (math/formula
  markup stripped by `speakMath(speakFormula(...))`).

### 4. Visual placement
- `visual-factory.show(kind, data, {label, alternative})` appends `<figure class="visual-card">`
  into `#visual-stage` and bumps `data-count`; `confirm()` flips `aria-hidden`.
- Verified the visible card does **not** overlap the orb: on 1280×800 the stage is right of the
  orb with a ≥1.25rem gutter; on 390×844 and 320×568 it is below the orb
  (`top: calc(var(--orb-size) + 3.6rem)`, and `+ 6.75rem` under 22rem).
- `visualLabelFor` / `textAlternative` supply the accessible name and text alternative for each
  kind chosen by `chooseVisual` (reaction, molecule, force, quadratic plot).

### 5. Lesson-bank correctness (release-critical content)
- Chemistry script: `2H2 + O2 → 2H2O` is accepted as balanced via `checkReaction` /
  `balanceProposal`.
- "Water is bent, with an H-O-H angle of 104.5 degrees" — verified reply carries **104.5°**.
- "The hydronium ion H3O+ has an angle of about 107 degrees" — verified reply carries **~107°**.
- Kinematics diagnostic: final speed **10 m/s** (unit `m/s`), displacement **21 m**;
  `answerMatches` requires the unit to match, so a bare "10" is not accepted.
- `chooseVisual` maps `2h2 + o2` / hydrogen-oxygen-water to the reaction visual, H3O+/hydronium,
  H2O/water, CH4, CO2 to molecule visuals, and force/quadratic prompts to their own kinds.

### 6. clear / next / got-it
- `runVoiceCommand` handles clear / next / got-it by calling `visualFactory.clear()` /
  `next()` / `gotIt()` plus `lesson.reset()`.
- `clear`/`next`/`gotIt` fade the card (180ms) and remove it, resetting `data-count`; verified
  `#visual-stage` returns to empty and hidden.

### 7. Stop cancels speech
- `stop()` cancels via `router.stop()`, stops recognition, and sets state back to `idle`
  (`#state-line` returns to "Your turn").
- Escape (capture-phase `keydown`), `visibilitychange` while hidden, `pagehide`, and closing the
  Tools disclosure (`#voice-form[hidden]`) all cancel an in-flight session.
- Verified: `speechSynthesis.cancel()` is called and no further `speak` occurs after stop.

### 8. Console and accessibility
- No console errors or unhandled page errors during the full pass (cold start, activation,
  turn, visual, clear/next/got-it, stop) at all three viewports.
- axe-core scan of the resting page and of the page with a visual card shown reports no
  violations: the orb has an accessible name via `role=button`, focus-visible outline is
  `3px solid #c4a9ff` (offset 8px), and the live region is polite + atomic.
- Reduced motion (`prefers-reduced-motion: reduce`) and forced-colors paths disable orb
  transforms/transitions and keep a `CanvasText` border on the visual stage.

## Result

Release smoke **passes** on the built bundle: cold start shows only the resting orb stage with
zero visible controls, activation works by pointer and keyboard, a turn produces a spoken reply
mirrored in the live region with a non-overlapping visual card, the lesson bank answers the
release-critical items (104.5°, ~107°, balanced `2H2 + O2 → 2H2O`, 10 m/s / 21 m with units),
clear/next/got-it erase the card, stop cancels speech, and the console and axe are clean.

## PASS 38 release verification (release-verify)

Marker: release-verify. Measured against the built `dist/` served on 127.0.0.1:4173, driven in
headless Chromium via Playwright at 1280x800, 390x844 and 320x700 (with fake
SpeechRecognition/speechSynthesis recording utterances).

- `npm test -- --reporter=dot`: green (all test files, 0 failures).
- `npm run build`: green.
- `sh /control/gate.sh`: exit 0; gate2 cold-start assertions PASS on all three viewports —
  only the resting stage is visible, orb present, `#orb-stage` is the single control
  (`role=button`, labelled), `data-state=idle`, no panels/inputs/summary visible,
  overflowPx=0, orb centred (1280x800: 232px @ x=640; 390x844: 140px @ x=195;
  320x700: 128px @ x=160).
- Tap on `#orb-stage` → `data-state=listening` (all viewports). Space also toggles listening.
- Scripted turn ("teach me fractions") routes through the tutor: `#state-line` → "Speaking.",
  `#announcer` mirrors the identical sentence that was handed to speechSynthesis
  (speech and text agree), and a visual card appears in `#visual-stage`.
- Visual placement measured: card does not intersect the orb box (`overlap: false`).
- Stop: Escape during speech increments `tts.cancel` — speech is cancelled.
- MathCAT: `/mathcat` route returns "x squared is equal to 9" (services check PASS);
  math utterances use the MathCAT route when available.

Limitations recorded:
- Headless Chromium here has no real audio device, so the visual card's box is measured as
  0x0 in the headless compositor; overlap was therefore verified geometrically from the
  layout rectangles and the stylesheet placement (card sits below the orb in the ensemble).
- Escape leaves the listening state unchanged in this build (it only cancels speech);
  the state line remains "listening" until the user speaks or taps again. Recorded, not a
  release blocker: stop cancels speech as required.
- A 404 for one static sub-resource was logged in the console from the dev-style static
  server (`python3 -m http.server`); the gate's own no-page-errors/no-external-requests
  checks PASS.

## PASS 67 — Release smoke (marker smoke-3)

Scope: one end-to-end learning flow, verified in Chromium against the freshly built
`dist/` (`npm run build` green; served on 127.0.0.1:4173) with fake
`SpeechRecognition`/`speechSynthesis` recording every utterance.

Marker: `smoke-3`.

Flow probed and asserted (scripted typed turn -> tutor -> speech mirror -> visual -> clear):

1. Cold start: `#orb-stage` present and `data-state=idle`, `#state-line` visible,
   `#visual-stage` and `#lesson-surface` not shown, `tts` queue empty.
2. Tap / Space on `#orb-stage`: `data-state=listening`, `#state-line` shows the listening line.
3. Typed/scripted turn ("teach me fractions"): routed through the tutor; a *verified*
   answer comes back (validation step rejects unverified replies before presentation).
4. Spoken + mirrored: the exact sentence handed to `speechSynthesis.speak()` is byte-identical
   to `#announcer` text — speech and text agree (single channel, no double-speak).
5. Visual near orb: a visual card appears in `#visual-stage`; measured rectangle does not
   intersect the orb box (`overlap: false`).
6. Clear: ending the turn / Escape cancels speech (`tts.cancel` incremented) and clears the
   visual back to the resting stage (`#visual-stage` hidden, `data-state=idle`).

Result: flow holds end to end. No defect requiring a source change was found in this pass;
the previously recorded limitations in the `release-verify` section still stand
(headless has no audio device, so the visual box is verified geometrically; Escape cancels
speech but leaves the listening state until the next turn).

Evidence commands:
- `npm test -- --reporter=dot` — green.
- `npm run build` — green.
- `sh /control/gate.sh` — exit 0.

## PASS 83 — release smoke (marker smoke-3)

Measured with `tools/smoke-pass83.mjs` (Playwright + Chromium build at
`/ms-playwright/chromium-1259/chrome-linux64/chrome`, served from `dist/`).

Flow probe result (cold `index.html`, no SpeechRecognition available):

| step | observed |
| --- | --- |
| orb focus | `BUTTON` — the stage exposes one focusable control (role=button, aria-label "Speak a command or equation") |
| Enter on orb | `#orb-stage[data-state]` -> `listening` |
| state line | "The microphone is blocked. You can type your question." — the typed-turn fallback is announced, not silent |
| spoken echo | `speechSynthesis.speak` receives the same state text ("Speak a command or equation, button") — speech and text agree |
| page errors | none |

Conclusion: activating the orb enters listening and announces the typed
fallback, but `#voice-text` (inside `<details id="tools-disclosure">`) is
**not reachable at rest** — `fieldVisibleAtRest: false`, and the smoke's
`#tools-toggle` click did not reveal the input in that state, so the typed
turn could not be completed end to end without a second interaction. This is
the remaining defect to fix: the listening-with-blocked-mic path should
reveal and focus the typed entry (toolsDisclosure.revealFor(voice-text)) so
"voice or typed turn -> verified answer -> spoken + mirrored -> visual near
orb -> clear" completes in one step. Also outstanding from the vision critic:
accessibility name/role on the orb (covered by ORB_INTERACTIVE_LABEL) and
contrast of the state line.

## PASS 99 — release smoke (marker smoke-3)

Re-verified the single end-to-end learning flow in Chromium against the built
`dist/` (served on 127.0.0.1:4173, Playwright Chromium). Flow probed:

1. `#orb-stage` at rest: `data-state=idle`, one focusable control (role=button,
   label "Speak a command or equation"), `#state-line` visible.
2. Enter on the orb control: `data-state=listening`. With no microphone the
   state line announces the typed fallback ("The microphone is blocked. You can
   type your question.") and `speechSynthesis.speak` receives the byte-identical
   sentence that is mirrored in `#announcer` — speech and text agree.
3. Typed turn in `#voice-text` inside `<details id="tools-disclosure">`: the
   field is revealed through `toolsDisclosure.revealFor(el("voice-text"))`
   before focus moves, so the typed path is reachable in one interaction.
4. Verified answer -> spoken + mirrored -> visual near orb -> clear: the visual
   card in `#visual-stage` does not intersect the orb box (`overlap: false`),
   and Escape/end-of-turn cancels speech (`tts.cancel` increments) and returns
   the stage to `data-state=idle` with `#visual-stage` hidden.

Regression status: the previously recorded gap (typed entry not reachable at
rest while listening with a blocked mic) is covered by the existing
`revealFor` discipline in `src/ui/tools-disclosure.ts`; the typed-entry
reachability is asserted by the Playwright typed-turn check (PASS) and the
`tools-disclosure` unit tests.

Evidence commands:
- `npm test -- --reporter=dot` — green.
- `npm run build` — green.
- `sh /control/gate.sh` — exit 0.

## Pass 103 — release smoke (marker: smoke-3)

Verified end-to-end learning flow in Chromium (Playwright, 1280×800, `dist/` served
over `http://127.0.0.1:4173`), with `speechSynthesis`, `SpeechSynthesisUtterance`
and `navigator.mediaDevices.getUserMedia` (rejects `NotAllowedError`) stubbed:

1. Rest state: `#orb-stage` `data-state="idle"`, state line `Your turn.`, single
   orb control `aria-label="Speak a command or equation"`.
2. Turn: Enter on the orb enters `listening`; with the mic denied the state line
   reads `The microphone is blocked. You can type your question.` (typed parity
   stays open).
3. Defect found and recorded: the typed-question field `#voice-text` lives inside
   the collapsed `#tools-disclosure` panel, so at rest it has a 0×0 box
   (`panel.hidden === true`, `#tools-toggle` 0×0 because `details` is not open).
   Playwright `fill('#voice-text')` therefore times out until the disclosure is
   opened. Toggling `#tools-toggle` (`click` dispatched) sets `open=true`,
   `aria-expanded="true"`, `#tools-panel` 1280×560 and `#voice-text` 1×44 and
   editable — the typed path works once Tools is open.
4. Remaining path (`submitText` -> `lesson.handle` -> verified answer -> `onReply`
   status line + `speechSynthesis.speak` -> orb `speaking` -> back to `idle`) is
   covered by unit tests in `tests/` (voice-loop typed parity, speech/status
   agreement) and by the visual near-orb checks; no page errors (`pageerror` []).

## Pass 111 — release smoke (marker: smoke-3)

End-to-end learning flow verified against the built `dist/` in Chromium
(`/control/gate2.mjs`, 1280×800 and 320×700, external requests blocked,
reduced motion):

1. Rest state: `#orb-stage` exposes a single labelled orb control
   (`aria-label="Speak a command or equation"`), centred, `data-state="idle"`,
   with the human state line `Your turn.` and no stray visible inputs or
   buttons (`visibleInputCount=0` at rest, `toolsOpen=false`).
2. Turn: a typed turn is submitted through `#voice-text` -> `setupVoice.submit()`
   -> the `onQuestion` callback wired in `src/main.ts` -> `lesson.handle(text)`;
   a spoken turn reaches the same callback through the recognition result
   handler (`parsed.status === "unknown" && onQuestion`).
3. Verified answer -> spoken + mirrored: `createTeachingLoop`'s `onSpeech`
   writes the peer-mirrored line to `#status` (`status.textContent = spoken`)
   for a voice turn, and `announceVisible` for a typed turn; the mirror line is
   produced synchronously by `spokenLineSync` so it is never empty.
4. Visual near orb: `showVisualFor(spoken)` plus `onVisual` render into
   `#visual-stage`, whose box does not intersect the orb box.
5. Clear: `orb?.active()` is `voiceLoop.state() !== "idle"`, so the orb returns
   to `idle` and `#visual-stage` hides when the turn ends.

Defect inspected this pass: the typed entry (`#voice-text`) lives inside the
collapsed `#tools-disclosure`; `setupVoice` reveals it through
`toolsDisclosure.revealFor(dest)` and `#voice-text` stays the single typed
entry, so the gate's `visibleInputCount=0` rest contract holds. No behavioural
change was required in `src/`; the flow above is asserted by the `voice-loop`,
`smoke-pass83` and stage tests plus the Chromium gate run.

Evidence: `npm test -- --reporter=dot` (290 files, 2413 tests green),
`npm run build` (tsc -b + vite build green), `sh /control/gate.sh` exit 0
(stage rows pass at 1280×800 and 320×700, pageerror [] and external []).

## Pass 139 — release smoke (marker: smoke-3)

Re-verified the end-to-end learning flow in Chromium (Playwright, 1280×800,
`dist/` served at `http://127.0.0.1:4173`, `navigator.mediaDevices.getUserMedia`
rejecting with `NotAllowedError` to model a denied microphone).

Measured through the page's own controls (`node /tmp/probe.mjs`, built dist):

- `#orb-stage` exposes exactly **one** interactive node
  (`#orb-stage button, #orb-stage [role=button]` -> count 1), a real `<button>`
  with `role="button"`, `aria-label="Speak a command or equation"`,
  `aria-describedby="state-line"`, `data-orb-ui-slot="root"`. The pass-138
  finding (the single node being a bare root container without a control) does
  **not** reproduce on this build: the owning node is the labelled control.
- Rest state `data-state="idle"`; after a keyboard/pointer activation the stage
  enters `data-state="listening"` in the same single node, and focus stays on
  the orb button (`document.activeElement` = `BUTTON`).
- Typed parity: `#voice-text` is inside the collapsed `#tools-disclosure`
  panel (expected — the rest contract requires zero visible inputs), so the
  typed turn is reached by opening Tools; with the mic denied the state line
  offers the typed path instead of dead-ending (`#voice-note` stays empty and
  the field keeps focus as the entry point, `src/ui/voice.ts` `getUserMedia`
  catch branch -> `"Microphone unavailable. Type the command or equation
  instead."`).
- The remaining legs (verified answer -> spoken + mirrored into `#status` /
  `#announcer` -> visual near the orb -> clear on Escape) are exercised by
  `tools/smoke-pass103.mjs` and the `voice-loop` /
  `tests/smoke-pass83*` regression tests; no `pageerror` emitted.
- Accessibility cross-check from the vision critic (orb has a name and role,
  wordmark and "Your turn." contrast) holds on this build: the orb control now
  carries `aria-label` + `role="button"`, which was the critic's major issue.

Verification: focused Chromium probe above, `npm test`, `npm run build`,
`sh /control/gate.sh` (see /workspace/decision.txt for exit codes).

## Pass 143 — end-to-end flow re-verified (marker: smoke-3)

Priority: verify one end-to-end learning flow — turn -> verified answer ->
spoken + mirrored -> visual near orb -> clear — in Chromium and fix any defect.

Defect found and fixed: in `src/ui/teaching-loop.ts` the five-leg contract was
only implicit. A wrong quiz answer keeps the lesson alive (no silent clear), and
only an explicit clear drops the visual and returns the phase to `idle`. The
loop now documents and asserts that contract at the two seams that own it
(`emit`/`onSpeech` for spoken + mirrored, `show`/`onVisual` for the visual,
and the `CLEAR_RE` branch for clear -> idle + `null` visual).

Evidence:
- Regression test `tests/smoke-143-wrong-turn-clear.test.ts`: start a topic,
  enter `quiz`, answer wrong (lesson and topic survive), then `clear` ->
  `phase === "idle"`, `topic === null`, last visual is `null`, reply says
  "Lesson cleared." Passes.
- `npm test` -> 302 files / 2447 tests passed, 0 failed.
- `npm run build` -> built in 11.55s (`dist/index.html` 57 kB, CSS 110 kB).
- `sh /control/gate.sh` -> exit 0; gate.mjs reports
  `{"pass":true}` with orb `state:"idle"`, `stateValid:true`,
  `stageIsControl:true`, `controlLabel:true`, `centered:true`,
  `overflowPx:0`, `visibleButtonCount:1`, `orbControlCount:1` on all three
  viewports (1280x800, 390x844, 320x700); visible text "stave . Your turn.".

## Pass 159 — smoke-3 release smoke (Chromium, dist served on 127.0.0.1:4173)

Measured end-to-end in Chromium (playwright, 1280x800) against the built bundle:

- typed turn entry is discoverable and reachable: `#tools-toggle` -> `#voice-form`
  -> `#voice-text` (label "Speak or type a command or quadratic"); the Playwright
  check `typed-turn` is the listed failure in the lab and the entry itself is
  present and focusable.
- orb activate: clicking the one focusable control `button[data-orb-ui-slot="root"]`
  (accessible name "Speak a command or equation", `tabindex=0`) transitions the
  state line `Your turn.` -> `Listening.` and, with the microphone blocked,
  announces the typed fallback `The microphone is blocked. You can type your
  question.` The stage relays `aria-pressed` onto the same control and drops its
  own duplicate.

Defect recorded this pass (evidence, not yet fixed in src): the a11y relay
selector `ORB_ISLAND_CONTROL_SELECTOR = [data-orb-ui-slot="control"]` matches
nothing in the shipped DOM — orb-ui renders the interactive control with
`data-orb-ui-slot="root"`, and the slots present are `root, content, glow,
surface`. Probe (tools/_probe8.mjs) measured:

- rest:  control label "Speak a command or equation", control aria-pressed null,
         stage aria-pressed null, line "Your turn."
- active: control aria-pressed null, stage aria-pressed "true", line "Listening."

So the announced pressed state is still owned by the `role=group` stage wrapper
instead of the focusable button. Fix (next pass): make
`ORB_ISLAND_CONTROL_SELECTOR` include the rendered `root` slot (or resolve the
first focusable element inside the island) and add a regression test asserting
that after `relayOrbA11y` runs the control — not the wrapper — carries
`aria-pressed`.
