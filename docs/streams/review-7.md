# Stream review-7 — integration ownership, attempt 1

## Inspected first
`docs/BUILD-SPEC-v1.md`, `docs/ENGINEERING-NOTES.md`, `src/core/CONTRACT.md`, `docs/STATUS.md`,
`docs/MORNING-REPORT.md`, `src/main.ts` (announce, apply, render, mirror message, keydown),
`src/ui/app.ts` (`transition` / `speechLine`), `src/ui/state.ts` (`resetState`), `src/ui/mirror.ts`,
`src/core/haptics|haptic`, and the review-4/5 stub-surface harnesses.
`logs/review-7-1..3` contain only gateway 503s (`invalid_or_oversized_request`) and there is no
`logs/review-7-*-verification.log`, so there was no failed independent check to resume.

Baseline re-measured before any edit: `npx vitest run` -> 31 files / 271 tests pass;
`npm run build` succeeded. Working code was not rewritten and no contract type was touched.
Review-6's in-tree A14 haptic-class fix (`lastHaptic = result.announcement.hapticClass ?? ""`)
is present and green; it was verified, not redone.

## Item taken: A14 mirror speech-line fidelity (highest unresolved item testable here)
BUILD-SPEC-v1 §10 requires the mirror to show "the current speech line as text".
`docs/STATUS.md` credited A14 from publish/heartbeat mechanics plus review-6's haptic fix, but
`state.speechLine` was written only by tree transitions (`transition()` in `src/ui/app.ts`).
Every imperative line — `S` exact coordinates, the vertex cue, `T` coordinate table, the
piecewise fallback, stop/play notices, mirror-preview announcements — was spoken while the
mirror kept the last structural sentence. Same defect class as the sticky haptic class.

Test-first: `tests/review-7-a14-mirror-speech.test.ts` (5 tests), booting the real `src/main.ts`
against a stub document whose ids are parsed from the shipped `index.html`, dispatching real
keydown/click events and a real `BroadcastChannel` listener. Observed failing first: 4 of 5
(the structural-move baseline passed). One failure was my own stub (`scrollIntoView` missing),
the other three were the real defect (stale `#mirror-speech-line` after `S`, vertex cue and `T`,
and a stale `speechLine` in the published message).

### Fix (src/main.ts only, no contract change)
- `announce()` is now the single writer of the current speech line: it sets
  `state = { ...state, speechLine: text }` before speaking, so the mirror follows every line,
  not only transitions.
- New `publishMirror()` helper: refreshes the inline preview, serialises the message and posts
  it only when the payload changed (`lastMirrorPayload`), so one change is not published twice
  by `announce()` + `render()`. `render()` and `openMirrorWindow()` keep publishing.
- No new dependency, no network, no change to public types.

## Verification actually run
- `npx vitest run tests/review-7-a14-mirror-speech.test.ts` -> 5/5 pass (after the fix).
- `npx vitest run` -> 32 files / 276 tests pass.
- `npm run build` (`tsc -b && vite build`) -> succeeds; sizes recorded in the morning report.

## Not run / remaining gaps (unchanged honesty)
- **NOTRUN:** NVDA/JAWS/VoiceOver delivery (A9), 400 % zoom / 320 CSS px reflow (A12), real
  browser console (A18), cold start (A20), vibration hardware, and all human-user testing.
- A14 remains **PARTIAL**: same-process `BroadcastChannel` fidelity and now speech-line
  fidelity are tested; cross-window latency and a real second viewport were not measured.
- A2's literal "5 keys to any node" still fails on one demo node (`num`, 6 minimal); closing it
  needs cursor semantics owned by stream A, not an integration edit.
- The mirror speech line is now correct at module level; audible/visual parity in a browser is
  unverified. No "first"/superiority claim is made anywhere in this stream.
