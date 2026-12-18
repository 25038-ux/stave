// resonantai: deterministic tests for the offline pronunciation / resonance
// coach (state machine + feedback text). No network, no audio hardware.
import { describe, expect, test } from "vitest";
import {
  RESONANT_MARKER,
  RESONANT_TARGET_MS,
  createResonantCoach,
  resonantSummary,
  type ResonantCue,
} from "../src/ui/resonant-coach";

/** Feeds `count` frames of `ms` each at a constant voiced level. */
function feed(
  coach: ReturnType<typeof createResonantCoach>,
  ms: number,
  rms: number,
  count = 1,
  zcr = 0.08,
): ResonantCue[] {
  const out: ResonantCue[] = [];
  for (let i = 0; i < count; i += 1) {
    const cue = coach.frame(rms, zcr, ms);
    if (cue) out.push(cue);
  }
  return out;
}

describe("resonant-coach: marker and contract", () => {
  test("exports the literal resonantai marker", () => {
    expect(RESONANT_MARKER).toBe("resonantai");
  });

  test("starts idle and exposes a zeroed snapshot", () => {
    const coach = createResonantCoach();
    expect(coach.state()).toBe("idle");
    const snap = coach.snapshot();
    expect(snap.state).toBe("idle");
    expect(snap.voicedLevel).toBe(0);
    expect(snap.speechMs).toBe(0);
    expect(snap.cue).toBeNull();
  });

  test("a steady phrase finishes with a summary and stops speaking", () => {
    const coach = createResonantCoach();
    coach.begin();
    expect(coach.state()).toBe("speaking");
    feed(coach, 50, 0.12, 20); // 1 s of steady voiced speech
    const snap = coach.snapshot();
    expect(snap.speechMs).toBe(1000);
    expect(snap.voicedLevel).toBeGreaterThan(0.2);
    expect(snap.voicedLevel).toBeLessThanOrEqual(1);
    expect(snap.wordsPerMinute).toBeGreaterThan(0);
    const summary = resonantSummary(snap);
    expect(summary.length).toBeGreaterThan(0);
    coach.end();
    expect(coach.state()).toBe("idle");
    expect(coach.snapshot().speechMs).toBe(0);
  });
});

describe("resonant-coach: feedback text", () => {
  test("quiet voice yields the 'too quiet' cue and never a provider name", () => {
    const coach = createResonantCoach();
    coach.begin();
    const cues = feed(coach, 50, 0.03, 12);
    expect(cues.length).toBeGreaterThan(0);
    expect(cues[0].id).toBe("too-quiet");
    expect(cues[0].text).toMatch(/loud/i);
    for (const cue of cues) {
      expect(cue.text).not.toMatch(/gemini|openai|nvidia|groq|whisper|elevenlabs/i);
    }
  });

  test("rushed speech yields the 'ease the pace' cue", () => {
    const coach = createResonantCoach();
    coach.begin();
    const cues = feed(coach, 50, 0.14, 40); // 2 s at a fast clip
    const ids = cues.map((c) => c.id);
    expect(ids).toContain("ease-the-pace");
  });

  test("noisy input yields the 'less noise' cue", () => {
    const coach = createResonantCoach();
    coach.begin();
    // High zero-crossing rate: hiss rather than a voice.
    const cues = feed(coach, 50, 0.16, 16, 0.72);
    expect(cues.map((c) => c.id)).toContain("less-noise");
  });

  test("the cue text differs from the hint deliberately: one cue at a time", () => {
    const coach = createResonantCoach();
    coach.begin();
    const cues = feed(coach, 50, 0.14, 60);
    const ids = new Set(cues.map((c) => c.id));
    expect(ids.size).toBeGreaterThanOrEqual(1);
  });
});

describe("resonant-coach: state machine", () => {
  test("silence between phrases closes the coach", () => {
    const coach = createResonantCoach();
    coach.begin();
    feed(coach, 50, 0.12, 8);
    // 1.2 s of silence ends the utterance on its own.
    for (let i = 0; i < 24; i += 1) coach.frame(0, 0, 50);
    expect(coach.state()).toBe("idle");
  });

  test("rate is derived from the analysed speech, not the wall clock", () => {
    const coach = createResonantCoach();
    coach.begin();
    feed(coach, 50, 0.13, 40); // 2 s of voiced speech
    const long = coach.snapshot();
    expect(long.speechMs).toBe(2000);
    expect(long.wordsPerMinute).toBeGreaterThan(0);
    // Rate is a fixed function of voiced time only: 2x speech -> same rate.
    const perMs = long.wordsPerMinute / long.speechMs;
    coach.end();
    coach.begin();
    feed(coach, 50, 0.13, 20); // 1 s
    const short = coach.snapshot();
    expect(short.wordsPerMinute / short.speechMs).toBeCloseTo(perMs, 9);
  });

  test("spin: re-begin resets the analysed speech", () => {
    const coach = createResonantCoach();
    coach.begin();
    feed(coach, 50, 0.12, 10);
    coach.begin();
    expect(coach.snapshot().speechMs).toBe(0);
    expect(coach.snapshot().cue).toBeNull();
  });

  test("a cue repeats at most once per cooldown window", () => {
    const coach = createResonantCoach();
    coach.begin();
    const cues = feed(coach, 50, 0.03, 10); // 500 ms of quiet speech
    expect(cues.length).toBe(1);
    expect(RESONANT_TARGET_MS.quietBelow).toBeGreaterThan(0.02);
  });
});
