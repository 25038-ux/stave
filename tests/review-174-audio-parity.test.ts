import { describe, expect, it } from "vitest";
import {
  NO_DELTA_GAIN,
  SIGN_SWEEP,
  compileSeries,
  compileSignAwareSeries,
  pointToTone,
} from "../src/core/sonify";
import { createWebAudioPlayer } from "../src/ui/audio";
import { QUADRATIC_DEMO, sampleQuadratic } from "../src/ui/graph";

/**
 * Regression tests for pass 174 (accessible audio).
 *
 * Baseline defect, measured in real Chromium against the built bundle: pressing
 * P scheduled every sweep voice at a 0.01 gain peak, while the zero-line sweep
 * (Z) and the earcons scheduled 0.125-0.15 - the same curve, about 22 dB apart.
 * Root cause: `pointToTone` read a missing delta channel as `delta: 0`, so an
 * absent channel collapsed onto the quiet end of the gain scale. These tests
 * pin the distinction: absent/finite-check failure is a neutral sampling level,
 * an explicit delta of 0 still means "flat step" and stays quiet.
 */

const VIEWPORT = { xMin: 0, xMax: 5, yMin: -5, yMax: 20 };

/** Minimal Web Audio fake that records only what the adapter schedules. */
function fakeContext() {
  const gains: Array<{ ramps: Array<{ value: number; time: number }> }> = [];
  const ctx = {
    currentTime: 0,
    state: "running" as string,
    destination: { name: "destination" },
    resume() {
      return Promise.resolve();
    },
    close() {
      return Promise.resolve();
    },
    createOscillator() {
      return {
        type: "sine",
        frequency: { value: 0 },
        onended: null as (() => void) | null,
        connect() {},
        disconnect() {},
        start() {},
        stop() {},
      };
    },
    createGain() {
      const record = { ramps: [] as Array<{ value: number; time: number }> };
      gains.push(record);
      return {
        gain: {
          value: 1,
          setValueAtTime() {},
          exponentialRampToValueAtTime(value: number, time: number) {
            record.ramps.push({ value, time });
          },
          cancelScheduledValues() {},
        },
        connect() {},
        disconnect() {},
      };
    },
  };
  return { ctx, gains };
}

/** Peak the adapter will schedule for one tone, i.e. the loudness the ear gets. */
function scheduledPeak(tone: { frequencyHz: number; pan: number; gain: number }): number {
  const { ctx, gains } = fakeContext();
  const player = createWebAudioPlayer({ context: ctx as never });
  void player.play({ index: 0, startMs: 0, ...tone });
  const peak = Math.max(...gains[0].ramps.map((r) => r.value));
  player.close();
  return peak;
}

describe("pass 174: absent delta is not a zero delta", () => {
  it("gives a point with no delta channel the neutral sampling level", () => {
    expect(pointToTone({ x: 2, y: 4 }, VIEWPORT).gain).toBe(NO_DELTA_GAIN);
    expect(NO_DELTA_GAIN).toBe(0.5);
  });

  it("keeps an explicit delta of 0 quiet, so a flat step stays distinguishable", () => {
    expect(pointToTone({ x: 2, y: 4, delta: 0 }, VIEWPORT).gain).toBe(0);
  });

  it("treats an unreadable delta as absent rather than scheduling NaN gain", () => {
    const tone = pointToTone({ x: 1, y: 1, delta: Number.NaN }, VIEWPORT);
    expect(Number.isFinite(tone.gain)).toBe(true);
    expect(tone.gain).toBe(NO_DELTA_GAIN);
  });

  it("sounds the standard sweep of the demo curve as loudly as the zero-line sweep", () => {
    const points = sampleQuadratic(QUADRATIC_DEMO.coefficients, { xMin: 0, xMax: 5, count: 61 });
    const plain = compileSeries(points, { viewport: VIEWPORT });
    const signAware = compileSignAwareSeries(points);

    expect(new Set(plain.map((tone) => tone.gain))).toEqual(new Set([NO_DELTA_GAIN]));
    // The zero-line sweep's reference tone is deliberately louder; its samples
    // must match the standard sweep of the same points.
    const samples = signAware.slice(1);
    expect(new Set(samples.map((tone) => tone.gain))).toEqual(new Set([SIGN_SWEEP.sampleGain]));

    const plainPeak = scheduledPeak(plain[0]);
    const signAwarePeak = scheduledPeak(samples[0]);
    expect(plainPeak).toBeCloseTo(signAwarePeak, 6);
    expect(plainPeak).toBeCloseTo(0.125, 6);
    expect(plainPeak).toBeLessThanOrEqual(0.25);
  });

  it("keeps the standard sweep above the old 0.01 floor that made it nearly silent", () => {
    const points = sampleQuadratic(QUADRATIC_DEMO.coefficients, { xMin: 0, xMax: 5, count: 61 });
    const plain = compileSeries(points, { viewport: VIEWPORT });
    expect(scheduledPeak(plain[0])).toBeGreaterThan(0.1);
  });
});
