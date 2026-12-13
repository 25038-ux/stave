import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import {
  PITCH_SCALE,
  SONIFY_LIMITS,
  compileSeries,
  compileSignAwareSeries,
  pitchScaleFor,
  seriesViewport,
} from "../src/core/sonify";
import type { GraphPoint, Viewport } from "../src/core/sonify";
import { shortcutForEvent } from "../src/ui/keys";
import { helpRows } from "../src/ui/describe";

/**
 * Review 194 — F109-1, a reference scale for the Play sweep.
 *
 * Packet /evidence/packet-109.json (metadata + abstract only; no paper was read
 * and no participant study was run) frames the problem as estimating a data
 * point on an auditory graph. Before this pass the app could play the whole
 * shape once (P) or a y = 0 anchored variant (Z), and neither named the pitches
 * the plain sweep actually uses: the sweep normalises across the sampled curve,
 * so the same pitch means a different value on every document.
 *
 * These tests pin the properties the new cue has to hold, and measure the gap
 * it closes.
 */

const DEMO_VIEWPORT: Viewport = { xMin: -5, xMax: 5, yMin: -3, yMax: 12 };
const POINTS: GraphPoint[] = Array.from({ length: 11 }, (_, i) => {
  const x = -5 + i;
  return { x, y: 0.5 * x * x - 2 };
});

/** Inverts compileSeries' documented pitch map: value from a frequency. */
function valueFromPitch(frequencyHz: number, viewport: Viewport): number {
  const share = (frequencyHz - SONIFY_LIMITS.minHz) / (SONIFY_LIMITS.maxHz - SONIFY_LIMITS.minHz);
  return viewport.yMin + share * (viewport.yMax - viewport.yMin);
}

describe("review-194 pitch scale: the cue describes the map the sweep uses", () => {
  it("names the lowest, the axis and the highest sample, in that order", () => {
    const scale = pitchScaleFor(POINTS, { viewport: DEMO_VIEWPORT });
    expect(scale).not.toBeNull();
    expect(scale!.anchors.map((anchor) => anchor.role)).toEqual(["lowest", "zero", "highest"]);
    expect(scale!.anchors.map((anchor) => anchor.y)).toEqual([-2, 0, 10.5]);
    // One tone per anchor, ascending in time and in pitch, samples in the middle.
    expect(scale!.tones.map((tone) => tone.index)).toEqual([0, 1, 2]);
    expect(scale!.tones.map((tone) => tone.startMs)).toEqual([
      0,
      SONIFY_LIMITS.sampleIntervalMs,
      2 * SONIFY_LIMITS.sampleIntervalMs,
    ]);
    const pitches = scale!.tones.map((tone) => tone.frequencyHz);
    expect(pitches).toEqual([...pitches].sort((a, b) => a - b));
    expect(scale!.speech).toContain("y equals -2");
    expect(scale!.speech).toContain("y equals 0");
    expect(scale!.speech).toContain("y equals 10.5");
  });

  it("plays the same frequencies as the sweep samples at the same heights", () => {
    const scale = pitchScaleFor(POINTS, { viewport: DEMO_VIEWPORT })!;
    const sweep = compileSeries(POINTS, { viewport: DEMO_VIEWPORT });
    expect(sweep).toHaveLength(POINTS.length);
    const lowestSample = sweep[POINTS.findIndex((point) => point.y === -2)];
    const highestSample = sweep[POINTS.findIndex((point) => point.y === 10.5)];
    expect(scale.anchors[0].frequencyHz).toBe(lowestSample.frequencyHz);
    expect(scale.anchors[2].frequencyHz).toBe(highestSample.frequencyHz);
    // Same kind of sound as the samples, not a louder marker.
    const gains = new Set(scale.tones.map((tone) => tone.gain));
    expect(gains.size).toBe(1);
    expect([...gains][0]).toBe(sweep[0].gain);
  });

  it("lets a heard pitch be read back as a value, which the axis-anchored sweep does not", () => {
    // Success criterion, measured rather than asserted in prose: inverting the
    // Play sweep's pitch map recovers every sample value; inverting the
    // zero-line sweep's map with the same formula does not.
    const sweep = compileSeries(POINTS, { viewport: DEMO_VIEWPORT });
    const plainWorst = Math.max(
      ...sweep.map((tone, i) => Math.abs(valueFromPitch(tone.frequencyHz, DEMO_VIEWPORT) - POINTS[i].y)),
    );
    expect(plainWorst).toBeLessThan(0.01);

    const signAware = compileSignAwareSeries(POINTS);
    const signWorst = Math.max(
      ...signAware.slice(1).map((tone, i) =>
        Math.abs(valueFromPitch(tone.frequencyHz, DEMO_VIEWPORT) - POINTS[i].y),
      ),
    );
    // The reference tone the app already had cannot calibrate the plain sweep:
    // its worst reading is off by more than a whole unit on this curve.
    expect(signWorst).toBeGreaterThan(1);
  });

  it("drops the axis tone when it would sit too close to an end tone to be a step", () => {
    // A curve that only just dips below zero: the axis tone would be a few
    // hertz from the lowest sample, so it is not played or claimed.
    const shallow: GraphPoint[] = [
      { x: -1, y: -0.2 },
      { x: 0, y: 0 },
      { x: 1, y: 20 },
    ];
    const scale = pitchScaleFor(shallow, { viewport: { xMin: -1, xMax: 1, yMin: -0.5, yMax: 20 } })!;
    expect(scale.anchors.map((anchor) => anchor.role)).toEqual(["lowest", "highest"]);
    expect(scale.tones).toHaveLength(2);
    const gap = Math.abs(scale.anchors[1].frequencyHz - scale.anchors[0].frequencyHz);
    expect(gap).toBeGreaterThan(PITCH_SCALE.minGapHz);
    expect(scale.speech).toContain("hertz");
    expect(scale.speech).toContain("no tone of its own");
    expect(scale.speech).not.toContain("middle tone");
  });

  it("keeps a two-tone scale for a curve that never reaches the axis", () => {
    const positive: GraphPoint[] = [
      { x: 0, y: 3 },
      { x: 1, y: 9 },
    ];
    const scale = pitchScaleFor(positive)!;
    expect(scale.anchors.map((anchor) => anchor.role)).toEqual(["lowest", "highest"]);
    expect(scale.anchors.map((anchor) => anchor.y)).toEqual([3, 9]);
    expect(scale.tones.map((tone) => tone.frequencyHz)).toEqual([
      ...scale.tones.map((tone) => tone.frequencyHz),
    ].sort((a, b) => a - b));
  });

  it("says one pitch, and plays one tone, when every sample is level", () => {
    const flat: GraphPoint[] = [
      { x: 0, y: 4 },
      { x: 1, y: 4 },
      { x: 2, y: 4 },
    ];
    const scale = pitchScaleFor(flat)!;
    expect(scale.anchors.map((anchor) => anchor.role)).toEqual(["only"]);
    expect(scale.tones).toHaveLength(1);
    expect(scale.speech).toContain("Every sample is y equals 4");
  });

  it("has nothing to play for an unreadable graph", () => {
    expect(pitchScaleFor([])).toBeNull();
    expect(pitchScaleFor([{ x: 0, y: Number.NaN }])).toBeNull();
  });

  it("rejects an out-of-band sample interval instead of drifting", () => {
    expect(() => pitchScaleFor(POINTS, { sampleIntervalMs: 1 })).toThrow(RangeError);
    expect(() => pitchScaleFor(POINTS, { sampleIntervalMs: 500 })).toThrow(RangeError);
  });

  it("does not mutate the points it describes", () => {
    const snapshot = JSON.stringify(POINTS);
    pitchScaleFor(POINTS, { viewport: DEMO_VIEWPORT });
    expect(JSON.stringify(POINTS)).toBe(snapshot);
  });
});

describe("review-194 pitch scale: reachable without the mouse", () => {
  it("answers Shift+P, and leaves plain P alone", () => {
    const key = (over: Partial<KeyboardEvent>) =>
      shortcutForEvent({ key: "p", shiftKey: false, target: null, ...over } as KeyboardEvent);
    expect(key({ key: "P", shiftKey: true })).toBe("pitch-scale");
    expect(key({})).toBe("play-graph");
    expect(key({ key: "P", shiftKey: false })).toBe("play-graph");
    // Typing in the equation still belongs to the field.
    const input = { tagName: "INPUT" } as unknown as EventTarget;
    expect(key({ key: "P", shiftKey: true, target: input })).toBeNull();
  });

  it("is documented in the help table and present as a button", () => {
    const row = helpRows().find((entry) => entry.keys === "Shift+P");
    expect(row).toBeDefined();
    expect(row!.action).toContain("pitch");
    expect(row!.action).toContain("unchanged");
    expect(html).toContain('id="pitch-scale-button"');
  });
});

describe("review-194 pitch scale: the sweep itself is unchanged", () => {
  it("still normalises across the points' own extent", () => {
    expect(seriesViewport(POINTS)).toEqual({ xMin: -5, xMax: 5, yMin: -2, yMax: 10.5 });
    const implicit = compileSeries(POINTS);
    const explicit = compileSeries(POINTS, { viewport: seriesViewport(POINTS) });
    expect(explicit).toEqual(implicit);
  });
});
