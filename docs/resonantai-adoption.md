# ResonantAI adoption (marker: resonantai)

Upstream: **ResonantAI** by `iris18102006` — GDG Tirana 2026 winner.

## What ResonantAI is

ResonantAI coaches spoken delivery: it listens to a phrase and gives the speaker
short, kind feedback about *how* it landed — voiced level, pacing, clarity —
rather than about what was said. The value is the coaching loop and its tone,
not any model it happens to call.

## What was adopted

- **The coaching core, re-implemented offline.** `src/ui/resonant-coach.ts`
  is a pure, deterministic state machine over `(rms, zcr, ms)` frames. It
  tracks a smoothed voiced level, the analysed speech time, a clarity score
  (`1 - zero-crossing rate`) and a speaking rate, and offers **one short cue at
  a time** from a small fixed set:
  - `too-quiet` — voiced level below the comfortable band.
  - `ease-the-pace` — speaking rate above the comfortable band.
  - `less-noise` — clarity low enough that it reads as hiss, not voice.
  - `sound-clear` — the positive summary when a phrase came through well.
- **The tone.** Every cue is one plain sentence, addressed to the learner,
  and none of them names a tool, model or vendor.
- **A cooldown.** The same cue is offered at most once per 2.2 s window
  (`RESONANT_TARGET_MS.cueCooldownMs`), so coaching never nags.
- **Phrase boundaries.** `begin()` / `end()` open and close a phrase; 1.2 s of
  silence closes one on its own, so the coach is safe to leave running.

### Wiring into STAVE One

`src/ui/voice-loop.ts` already measures RMS and zero-crossing per 50 ms hop
for the VAD and the orb level meter, so the coach costs **no extra audio work**:

- `begin()` when a spoken segment opens (250 ms of voiced frames),
- `frame(rms, zcr, VAD_HOP_MS)` on every frame while listening,
- `end()` when the segment closes or the learner stops.

Cues surface through the optional `onCue` dependency, and only while the orb
is in `listening` — the coach never talks over the tutor's own reply.

### Browser APIs only

Web Audio `AnalyserNode` numbers (already computed) and plain TypeScript.
No network request, no API key, no extra dependency, and `fetch(` appears
nowhere in the module.

## Limits — what was deliberately *not* adopted

1. **No phoneme-level scoring.** Upstream can grade individual sounds against
   a reference recording. STAVE One's coach works from RMS and zero-crossing
   rate only, so it coaches *delivery* (loudness, pace, noise) and never
   claims a specific word was mispronounced. This avoids a false, discouraging
   "you said it wrong" on a correct answer.
2. **No reference audio.** Nothing is recorded, stored or uploaded; the coach
   holds only running averages for the current phrase.
3. **Pacing is estimated, not counted.** Words per minute is derived from
   voiced time using a fixed ~380 ms-per-word constant rather than from a
   transcript. It is a coaching signal, not a measurement for grading.
4. **No cloud STT, no key.** Where upstream's demo calls a hosted service,
   STAVE One uses the existing local voice path.
5. **Upstream was studied offline.** The sandbox has no `curl`, so the
   coaching model above is documented from the checked-in notes rather than
   re-read from GitHub this pass. The thresholds live in one exported constant
   (`RESONANT_TARGET_MS`) so they are easy to retune against upstream later.

## Tests

`tests/resonant-coach.test.ts` pins the state machine and the feedback text:
the marker, the idle/speaking transitions, phrase reset, the silence timeout,
the cooldown, the per-cue wording, and the guarantee that no vendor name
reaches learner-facing text. Every case is deterministic — no timers, no
audio hardware.
