import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import {
  NO_DELTA_GAIN,
  SONIFY_LIMITS,
  compileSeries,
  pitchOfPoint,
  pitchScaleFor,
} from "../src/core/sonify";
import type { GraphPoint, Viewport } from "../src/core/sonify";
import { shortcutForEvent } from "../src/ui/keys";
import { helpRows } from "../src/ui/describe";

/**
 * Review 197 — F109-1 read backwards: the pitch of the point you are on.
 *
 * The reviewed feature packets (packet-107/108/109.json) are metadata plus
 * abstract excerpts only: no paper was read and no participant study was run,
 * so nothing here borrows a number or a claim from them. They were used as
 * problem statements only, and this file measures only what the app does.
 *
 * Before this pass the reference scale named the tones the sweep runs between,
 * but a student standing on one sample could not ask "and this one?". These
 * tests pin the two properties that make the answer trustworthy: it is the same
 * map the sweep uses (not a second scale), and it is reachable by keyboard.
 */

const VIEWPORT: Viewport = { xMin: -5, xMax: 5, yMin: -3, yMax: 12 };
const POINTS: GraphPoint[] = Array.from({ length: 11 }, (_, i) => {
  const x = -5 + i;
  return { x, y: 0.5 * x * x - 2 };
});

describe("review-197 point pitch: it is the sweep's map, not a second one", () => {
  it("agrees with the frequency compileSeries gives that sample", () => {
    const tones = compileSeries(POINTS, { viewport: VIEWPORT });
    POINTS.forEach((point, index) => {
      const pitch = pitchOfPoint(point, { viewport: VIEWPORT });
      expect(pitch).not.toBeNull();
      expect(pitch!.frequencyHz).toBeCloseTo(tones[index].frequencyHz, 10);
    });
  });

  it("agrees with the reference scale at the two ends it names", () => {
    const scale = pitchScaleFor(POINTS, { viewport: VIEWPORT });
    expect(scale).not.toBeNull();
    for (const anchor of scale!.anchors) {
      if (anchor.role === "zero") continue;
      const pitch = pitchOfPoint({ x: 0, y: anchor.y }, { viewport: VIEWPORT });
      expect(pitch!.frequencyHz).toBeCloseTo(anchor.frequencyHz, 10);
    }
  });

  it("reads the middle of the map as the middle of the band", () => {
    const pitch = pitchOfPoint({ x: 0, y: 4.5 }, { viewport: VIEWPORT });
    expect(pitch).not.toBeNull();
    expect(pitch!.mapPosition).toBeCloseTo(0.5, 10);
    expect(pitch!.frequencyHz).toBeCloseTo(900, 6);
    expect(pitch!.speech).toContain("y equals 4.5");
    expect(pitch!.speech).toContain("900 hertz");
    expect(pitch!.speech).toContain("50 percent of the way");
    // The sentence has to say where the band comes from, or the number is
    // unanchored: both ends and both hertz values are named.
    expect(pitch!.speech).toContain(`y equals -3 at ${SONIFY_LIMITS.minHz} hertz`);
    expect(pitch!.speech).toContain(`y equals 12 at ${SONIFY_LIMITS.maxHz} hertz`);
  });

  it("names the ends as ends instead of '0 percent of the way'", () => {
    const bottom = pitchOfPoint({ x: -5, y: -3 }, { viewport: VIEWPORT })!;
    const top = pitchOfPoint({ x: 5, y: 12 }, { viewport: VIEWPORT })!;
    expect(bottom.frequencyHz).toBeCloseTo(SONIFY_LIMITS.minHz, 6);
    expect(bottom.speech).toContain("at the bottom of the pitch map");
    expect(top.frequencyHz).toBeCloseTo(SONIFY_LIMITS.maxHz, 6);
    expect(top.speech).toContain("at the top of the pitch map");
  });

  it("clamps a sample outside the map instead of leaving the band", () => {
    // A named point can sit outside the sampled viewport; the cue must still
    // report a pitch the sweep could actually play.
    const below = pitchOfPoint({ x: 0, y: -40 }, { viewport: VIEWPORT })!;
    const above = pitchOfPoint({ x: 0, y: 40 }, { viewport: VIEWPORT })!;
    expect(below.frequencyHz).toBe(SONIFY_LIMITS.minHz);
    expect(above.frequencyHz).toBe(SONIFY_LIMITS.maxHz);
    expect(below.mapPosition).toBe(0);
    expect(above.mapPosition).toBe(1);
    expect(below.speech).toContain("y equals -40");
  });

  it("says a flat curve has one pitch rather than a percentage of nothing", () => {
    const pitch = pitchOfPoint({ x: 2, y: 3 }, { viewport: { xMin: 0, xMax: 4, yMin: 3, yMax: 3 } })!;
    expect(pitch.frequencyHz).toBeCloseTo(900, 6);
    expect(pitch.mapPosition).toBeCloseTo(0.5, 10);
    expect(pitch.speech).toContain("one pitch");
    expect(pitch.speech).not.toContain("percent");
  });

  it("refuses a sample with no readable y", () => {
    expect(pitchOfPoint({ x: 0, y: Number.NaN })).toBeNull();
    expect(pitchOfPoint({ x: 0, y: Number.POSITIVE_INFINITY })).toBeNull();
  });

  it("does not mutate the point it describes", () => {
    const point: GraphPoint = { x: 1.5, y: 2.25, delta: 0.5 };
    const snapshot = JSON.stringify(point);
    pitchOfPoint(point, { viewport: VIEWPORT });
    expect(JSON.stringify(point)).toBe(snapshot);
  });
});

describe("review-197 point pitch: reachable without the mouse", () => {
  const key = (over: Partial<KeyboardEvent>) =>
    shortcutForEvent({ key: "s", shiftKey: false, target: null, ...over } as KeyboardEvent);

  it("answers Shift+S and leaves plain S and Caps Lock alone", () => {
    expect(key({})).toBe("speak-coordinates");
    // Caps Lock reports the uppercase character with shiftKey false.
    expect(key({ key: "S" })).toBe("speak-coordinates");
    expect(key({ key: "S", shiftKey: true })).toBe("point-pitch");
    // The pair with Shift+P is intact.
    expect(
      shortcutForEvent({ key: "P", shiftKey: true, target: null } as KeyboardEvent),
    ).toBe("pitch-scale");
  });

  it("leaves the equation field its own typing", () => {
    const input = { tagName: "INPUT" } as unknown as EventTarget;
    expect(key({ key: "S", shiftKey: true, target: input })).toBeNull();
  });

  it("is documented in the help table next to S", () => {
    const rows = helpRows();
    const index = rows.findIndex((entry) => entry.keys === "Shift+S");
    expect(index).toBeGreaterThan(-1);
    expect(rows[index].action).toContain("hertz");
    expect(rows[index].action).toContain("sweep");
    expect(rows[index - 1].keys).toBe("S");
    expect(html).toContain("Shift+S names the pitch of the point you are on");
  });
});

describe("review-197 point pitch: the gain of the single tone matches the sweep", () => {
  it("uses the no-delta sampling gain the sweep uses for the same curve", () => {
    // Same value the standard sweep gives a sample that carries no delta.
    const tones = compileSeries(POINTS, { viewport: VIEWPORT });
    expect(tones[0].gain).toBeCloseTo(NO_DELTA_GAIN, 10);
  });
});
