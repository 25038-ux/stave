# Stream B — Channels (speech, sonification, haptics)

Status: implemented, unit-tested. No real screen-reader, browser-audio, or user testing has been run.

## Owned files

- `src/core/speech.ts` — three ClearSpeak-derived registers for all 16 `NODE_KINDS`, utterance compiler (`{text, rate, pitch, gapAfterMs}`), FIFO queue with move coalescing, cancellable playback adapter, announcement routing, cursor position announcer, persisted announcement mode.
- `src/core/sonify.ts` — normalisation, pitch/pan/gain mapping, serial sweep compiler, earcons, exact-coordinate fallback, serial playback with stop.
- `src/core/haptic.ts` — five haptic classes, node→class map, feature detection, visible/text fallback, persisted preference.
- `tests/B-speech.test.ts`, `tests/B-sonify.test.ts`, `tests/B-haptic.test.ts` — 59 tests.
- This report.

## Contract corrections applied

- **Pitch is a ratio, not Hz.** `SpeechSynthesisUtterance.pitch` is dimensionless in `[0, 2]` (1 = voice default). `compileUtterance`/`compileNode` therefore emit `pitch` ratios; container entry adds `+0.08` and exit `-0.08` as tunable defaults and the result is clamped to `[0, 2]`. No Hz value is ever passed to the browser pitch field. Hz appears only in the sonification path, where it is a real audio frequency.
- **16 node kinds, not 15.** `SPEECH_TEMPLATES` and the haptic node map are keyed by the authoritative `NODE_KINDS` union; tests iterate all 16.
- **No duplicate voices.** `routeAnnouncement(mode, text)` gives each announcement exactly one owner (`instrument` → browser speech, `screen-reader` → live region, `off` → neither). The UI must use this route rather than publishing to both channels. Mode persists under `stave.speech.mode`; blocked storage falls back to `instrument`.
- **Coalescing, not unbounded chatter.** `UtteranceQueue.enqueueMove` replaces a pending rapid move; `CursorAnnouncer` reports position every 3 moves and `finalize()` guarantees the final node is announced.

## Design defaults (not universal optima)

These follow the build specification but are treated as tunable engineering defaults, not scientifically proven constants:

- Register rates: terse 1.15, standard 0.95, verbose 0.90. Structural gap 90 ms.
- Pitch offsets: ±0.08 ratio on container entry/exit.
- Sonification band 400–1400 Hz inclusive; stereo pan −1…+1; serial sample spacing 60 ms, accepted range 50–70 ms.
- Mapping: pitch = normalised y, pan = normalised x, gain = |delta|. Auto-scale to the supplied viewport (or the data extent when no viewport is given). Flat ranges map to centre.
- Earcons: rising pair = minimum, falling pair = maximum, single pop = intersection, centre 900 Hz ± 120 Hz.
- Haptics: frac bar 40 ms; superscript 20/20/20; group 15 ms triple; error 200 ms; intersection 10 ms tick.

## Public functions for the UI

Speech: `compileUtterance`, `compileNode`, `UtteranceQueue`, `CancellablePlayback`, `createBrowserSpeechAdapter`, `routeAnnouncement`, `readAnnouncementMode`, `writeAnnouncementMode`, `CursorAnnouncer`, `SpeechPlayer`.
Sonification: `compileSeries`, `pointToTone`, `compileEarcon`, `coordinateSpeech`, `SonificationPlayer`, `normalizeRange`, `clampFrequency`.
Haptics: `hapticForClass`, `hapticForNode`, `fallbackForClass`, `detectHapticSupport`, `triggerHaptic`, `readHapticPreference`, `writeHapticPreference`.

## Changes made this attempt (tests first)

Existing code was mostly sound; focused tests initially showed 2 failures.

1. **`CancellablePlayback` cancellation was stored in shared mutable state.** A late-settling older play wrote `isCancelled = true` over a newer play, so the new play reported cancelled. Now each play carries a token and a pending marker; `cancel()` marks only the in-flight token, a settling play never mutates newer state, and `isCancelled` is a getter for the latest token. Also fixes the case where a synchronous, already-finished play was incorrectly marked cancelled. (2 new/existing ordering tests now pass.)
2. **`SonificationPlayer` could overlap two sweeps.** A second `playSeries` started its first tone while the previous sweep's tone was still sounding. Now a replacement sweep bumps a generation, stops the previous one, and waits for it to settle before its own first tone; `stop()` still halts the remainder. (New test: replacement sweep.)
3. **Exact-coordinate fallback could speak `NaN`/`Infinity`.** Non-finite coordinates now speak as "unknown" instead of invalid values. (New test.)
4. **`State` mapped to the 200 ms error haptic.** A phase state such as `(aq)` would buzz like a validation error. `State` now returns no structural cue; the error class is reserved for validation, which passes its class explicitly. (Test updated.)

## Verification

No `logs/B-*-verification.log` files exist in this sandbox, so no prior independent verification failures were available to inspect. Commands run:

- `npx vitest run tests/B-speech.test.ts tests/B-sonify.test.ts tests/B-haptic.test.ts` → **3 files passed, 59 tests passed**.
- `npx tsc -b` → no errors attributed to `src/core/speech.ts`, `src/core/sonify.ts`, or `src/core/haptic.ts`.
- Full `npx vitest run` → 104 passed, 1 failed; the failure is `tests/D-export.test.ts` ("serialises every one of the 16 node kinds", missing `data-stave-kind="Row"` in `src/core/export.ts`), owned by Stream D. `tests/C-*.test.ts` cannot load because `src/ui/graph`, `src/ui/keys` and `src/ui/state` do not exist yet (Stream C).
- `npm run build` → **blocked outside Stream B**, not by B code:
  - `tests/A-packs.test.ts` and `tests/D-export.test.ts` import `node:fs`, but no `@types/node` is installed/declared.
  - `tests/C-graph.test.ts`, `tests/C-keys.test.ts`, `tests/C-state.test.ts` import missing `src/ui/*` modules.
  - Stream B does not own `tests/A-*`, `tests/C-*`, `tests/D-*`, `src/ui/`, or `package.json`, so these are recorded rather than edited.

Covered by tests: all 16 kinds × 3 registers, pitch-ratio bounds and clamping, structural gaps, FIFO and bounded queue, rapid-move coalescing, cancellation plus late-settlement ordering, one-owner announcement routing, persisted preferences with blocked storage, 400–1400 Hz and pan clamping, 60 ms serial spacing, interval rejection outside 50–70 ms, exact-coordinate speech (including non-finite input), serial playback stop/restart/replacement, all five haptic patterns, support detection, non-mutating pattern firing, and fallback text.

## Remaining gaps / unverified

- **No screen-reader testing.** NVDA/JAWS/Firefox were not available here, so duplicate-voice behavior with a live reader is unverified. Only single-owner routing is unit-tested.
- **No browser audio verification.** Web Speech and Web Audio behavior (voice availability, pitch honoring, stereo pan law, actual loudness) was not exercised in a browser. Tests use injected adapters.
- **No user study.** The band, spacing, mapping, and haptic durations are defaults from the spec, not validated for any user group; no efficacy claims are made.
- **Not integrated into a UI.** Stream B exposes typed functions, but no Surface (C) code consumes them yet, so end-to-end keystroke-to-announcement behavior is untested.
- `npm run build` remains red until Streams A/C/D resolve the pre-existing `node:fs` typing and missing `src/ui/*` issues listed above.
