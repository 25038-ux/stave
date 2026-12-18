
## single-tts — one TTS owner, no overlap

Marker: **single-tts**.

The voice router (`src/ui/voice-router.ts`) is the single TTS owner for the
whole app. Every speech path — the voice loop's replies, the Presenter, and
the orb's `#speak-equation` tap (typed parity via `submitText`) — calls
`router.speak(...)`. Nothing else may talk to `speechSynthesis` or play PCM.

Rules enforced by the router and covered by
`tests/single-tts.test.ts`:

1. `speak()` calls `stop()` first: a new reply aborts the previous turn's
   `AbortController`, cancels every racing provider (server PCM Web Audio and
   browser `speechSynthesis` alike) and zeroes the orb level. Two rapid replies
   therefore never overlap.
2. `stop()` cancels all providers, aborts their signals and emits `onLevel(0)`;
   the orb level falls to zero when speech ends.
3. The browser-native `speechSynthesis` provider is a hedge/fallback only: when
   the server provider produces first audio inside the hedge window the native
   utterance is aborted, so a healthy server voice means no native audio.
4. Provider ids are diagnostics only; they never appear in visible text.
