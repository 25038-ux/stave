// resonantai: offline pronunciation / resonance coach for spoken math.
//
// Adopted from ResonantAI (iris18102006/ResonantAI, GDG Tirana 2026 winner):
// the coaching core — frame-level voiced-level, pacing and clarity analysis
// with one short, kind cue at a time — reimplemented here with browser APIs
// only (no network, no key, no service name in the learner-facing text).
// See docs/resonantai-adoption.md for what was adopted and the limits.
//
// The module is a pure state machine over `(rms, zcr, ms)` frames. The voice
// loop already measures both numbers for the orb level meter, so the coach
// costs no extra audio work and is fully deterministic under test.

/** Proof-of-adoption marker. */
export const RESONANT_MARKER = "resonantai";

export type ResonantState = "idle" | "speaking";

export type ResonantCueId =
  | "too-quiet"
  | "ease-the-pace"
  | "less-noise"
  | "sound-clear";

export type ResonantCue = {
  id: ResonantCueId;
  /** One short sentence, safe to speak or show. */
  text: string;
  /** When the cue was raised, in analysed milliseconds. */
  atMs: number;
};

export type ResonantSnapshot = {
  state: ResonantState;
  /** Smoothed voiced level, 0..1. */
  voicedLevel: number;
  /** Voiced time analysed in the current phrase, in milliseconds. */
  speechMs: number;
  /** Estimated speaking rate over the current phrase. */
  wordsPerMinute: number;
  /** Mean clarity (1 - zero-crossing rate), 0..1. */
  clarity: number;
  /** Most recent cue, or null. */
  cue: ResonantCue | null;
};

/** Thresholds the coach coaches against. Exported so tests can pin them. */
export const RESONANT_TARGET_MS = {
  /** Voiced RMS below this reads as "too quiet". */
  quietBelow: 0.055,
  /** Voiced RMS above this reads as "too loud". */
  loudAbove: 0.32,
  /** Zero-crossing rate above this reads as hiss rather than voice. */
  noisyAbove: 0.35,
  /** Comfortable speaking rate band. */
  paceSlow: 95,
  paceFast: 170,
  /** A frame at or below this RMS counts as silence. */
  silenceRms: 0.02,
  /** This much silence ends the phrase on its own. */
  endAfterSilenceMs: 1200,
  /** Minimum gap between two cues of the same id. */
  cueCooldownMs: 2200,
  /** Minimum voiced time before the pace cue is offerable. */
  paceMinVoicedMs: 1400,
} as const;

const QUIET_TEXT = "Take a breath and speak a little louder for me.";
const FAST_TEXT = "Ease the pace a touch, so each number lands.";
const NOISE_TEXT = "There is some noise around you. Move closer to the mic.";
const CLEAR_TEXT = "That came through clearly.";

/** Length of one analyser hop; frames are clamped to this when passed in. */
const MAX_FRAME_MS = 200;
const LEVEL_INERTIA = 0.25;
const WORDS_PER_MINUTE_PER_VOICED_MS = 60 / 380; // ~380 ms per spoken word.

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export type ResonantCoach = {
  state(): ResonantState;
  /** Opens a phrase. Cheap: the voice loop calls it on every utterance. */
  begin(): void;
  /** Closes a phrase immediately (barge-in, stop, orbit change). */
  end(): void;
  /**
   * One analyser frame. Returns a cue only when one is worth saying, so the
   * caller can speak or render it verbatim.
   */
  frame(rms: number, zcr: number, ms?: number): ResonantCue | null;
  snapshot(): ResonantSnapshot;
};

export function createResonantCoach(): ResonantCoach {
  let state: ResonantState = "idle";
  let voicedLevel = 0;
  let voicedLevelSmooth = 0;
  let speechMs = 0;
  let silentMs = 0;
  let claritySum = 0;
  let clarityFrames = 0;
  let atMs = 0;
  let cue: ResonantCue | null = null;
  const lastCueAt: Partial<Record<ResonantCueId, number>> = {};

  function reset(): void {
    voicedLevel = 0;
    voicedLevelSmooth = 0;
    speechMs = 0;
    silentMs = 0;
    claritySum = 0;
    clarityFrames = 0;
    atMs = 0;
    cue = null;
  }

  function clarity(): number {
    return clarityFrames === 0 ? 0 : clamp01(claritySum / clarityFrames);
  }

  function wordsPerMinute(): number {
    return speechMs <= 0 ? 0 : (speechMs * WORDS_PER_MINUTE_PER_VOICED_MS) / 1;
  }

  /** Raises a cue unless the same id was just said. */
  function offer(id: ResonantCueId, text: string): ResonantCue | null {
    const last = lastCueAt[id];
    if (last !== undefined && atMs - last < RESONANT_TARGET_MS.cueCooldownMs) return null;
    lastCueAt[id] = atMs;
    cue = { id, text, atMs };
    return cue;
  }

  function frame(rms: number, zcr: number, ms = 50): ResonantCue | null {
    if (state !== "speaking") return null;
    const step = Number.isFinite(ms) ? Math.min(Math.max(ms, 0), MAX_FRAME_MS) : 0;
    const level = clamp01(rms);
    const crossing = clamp01(zcr);
    atMs += step;
    voicedLevel = level;

    if (level <= RESONANT_TARGET_MS.silenceRms) {
      silentMs += step;
      voicedLevelSmooth += (0 - voicedLevelSmooth) * LEVEL_INERTIA;
      if (silentMs >= RESONANT_TARGET_MS.endAfterSilenceMs) {
        state = "idle";
        reset();
      }
      return null;
    }

    silentMs = 0;
    speechMs += step;
    claritySum += 1 - crossing;
    clarityFrames += 1;
    voicedLevelSmooth += (Math.min(1, level * 2.4) - voicedLevelSmooth) * LEVEL_INERTIA;

    if (crossing > RESONANT_TARGET_MS.noisyAbove) return offer("less-noise", NOISE_TEXT);
    if (level < RESONANT_TARGET_MS.quietBelow) return offer("too-quiet", QUIET_TEXT);
    if (
      speechMs >= RESONANT_TARGET_MS.paceMinVoicedMs &&
      wordsPerMinute() > RESONANT_TARGET_MS.paceFast
    ) {
      return offer("ease-the-pace", FAST_TEXT);
    }
    return null;
  }

  return {
    state: () => state,
    begin() {
      reset();
      state = "speaking";
    },
    end() {
      state = "idle";
      reset();
    },
    frame,
    snapshot(): ResonantSnapshot {
      return {
        state,
        voicedLevel: voicedLevelSmooth,
        speechMs,
        wordsPerMinute: wordsPerMinute(),
        clarity: clarity(),
        cue,
      };
    },
  };
}

/** One-line summary of a finished phrase, for the orb's status line. */
export function resonantSummary(snapshot: ResonantSnapshot): string {
  if (snapshot.cue) return snapshot.cue.text;
  if (snapshot.speechMs <= 0) return "";
  if (snapshot.clarity >= 0.75 && snapshot.wordsPerMinute <= RESONANT_TARGET_MS.paceFast) {
    return CLEAR_TEXT;
  }
  return "";
}
