import { describe, expect, it } from "vitest";
import {
  SONIFY_LIMITS,
  SIGN_SWEEP,
  compileSeries,
  compileSignAwareSeries,
  type GraphPoint,
} from "../src/core/sonify";
import { buildGraphModel } from "../src/ui/view";
import { buildQuadratic } from "../src/core/tree";
import { helpRows } from "../src/ui/describe";
import { shortcutForEvent } from "../src/ui/keys";
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";

/**
 * Review 35: the zero-line (sign-aware) sweep.
 *
 * Baseline defect: the standard sweep normalises pitch across the curve's own
 * minimum and maximum. Two different quadratics, one that dips below the
 * x-axis and one that never does, therefore both produce a lowest tone at
 * 400 Hz, so the sweep cannot answer "does this curve go below zero?". The
 * zero-line sweep keeps the standard mapping untouched and adds an explicit
 * reference tone at y = 0 plus a sign split, so a below-zero sample always
 * sounds below the reference and an above-zero sample always above it.
 */

/** Every sampled point of a quadratic graph, exactly as the app builds them. */
function graphPoints(b: number, c: number): GraphPoint[] {
  // y = x^2 + b*x + c. buildGraphModel reads coefficients from the tree, so
  // keep this helper independent of the UI and use its own sample loop here.
  const vertexX = -b / 2;
  const xs: number[] = [];
  for (let i = 0; i < 61; i += 1) xs.push(vertexX - 2 + (i * 4) / 60);
  return xs.map((x) => ({ x, y: x * x + b * x + c }));
}

const crossing = graphPoints(-5, 6); // (x-2)(x-3): dips below zero
const aboveOnly = graphPoints(-5, 8); // no real roots: stays above zero

describe("zero-line sweep mapping", () => {
  it("starts with one y = 0 reference tone, then one tone per point", () => {
    const tones = compileSignAwareSeries(crossing);
    expect(tones).toHaveLength(crossing.length + 1);
    expect(tones[0]).toMatchObject({
      index: 0,
      startMs: 0,
      frequencyHz: SIGN_SWEEP.anchorHz,
      pan: 0,
      gain: SIGN_SWEEP.referenceGain,
    });
    expect(tones.map((tone) => tone.index)).toEqual(
      Array.from({ length: crossing.length + 1 }, (_, index) => index),
    );
    expect(tones[1].startMs).toBe(SONIFY_LIMITS.sampleIntervalMs);
    expect(tones[2].startMs).toBe(SONIFY_LIMITS.sampleIntervalMs * 2);
  });

  it("puts every below-zero sample below the anchor and every above-zero sample above it", () => {
    const tones = compileSignAwareSeries(crossing).slice(1);
    const below = tones.filter((_, index) => crossing[index].y < 0);
    const above = tones.filter((_, index) => crossing[index].y > 0);
    expect(below.length).toBeGreaterThan(0);
    expect(above.length).toBeGreaterThan(0);
    for (const tone of below) {
      expect(tone.frequencyHz).toBeGreaterThanOrEqual(SONIFY_LIMITS.minHz);
      expect(tone.frequencyHz).toBeLessThanOrEqual(SIGN_SWEEP.belowMaxHz);
    }
    for (const tone of above) {
      expect(tone.frequencyHz).toBeGreaterThanOrEqual(SIGN_SWEEP.aboveMinHz);
      expect(tone.frequencyHz).toBeLessThanOrEqual(SONIFY_LIMITS.maxHz);
    }
    // The two sign bands never touch or overlap: the widest below-zero pitch
    // still sits a fixed interval under the lowest above-zero pitch.
    const closestBelow = Math.max(...below.map((tone) => tone.frequencyHz));
    const closestAbove = Math.min(...above.map((tone) => tone.frequencyHz));
    expect(closestBelow).toBeLessThan(SIGN_SWEEP.anchorHz);
    expect(closestAbove).toBeGreaterThan(SIGN_SWEEP.anchorHz);
    expect(closestAbove - closestBelow).toBeGreaterThanOrEqual(
      SIGN_SWEEP.aboveMinHz - SIGN_SWEEP.belowMaxHz,
    );
  });

  it("never reports a below-zero pitch for a curve that stays above the x-axis", () => {
    // Regression: the standard sweep maps this curve's vertex to 400 Hz too,
    // which is exactly the "it dips" cue the curve does not earn.
    const standard = compileSeries(aboveOnly, {
      viewport: { xMin: -2, xMax: 6, yMin: 1, yMax: 20 },
    });
    // The standard sweep's lowest tone is a "dip" pitch even though no
    // sample is negative: that ambiguity is the defect this mode removes.
    expect(Math.min(...standard.map((tone) => tone.frequencyHz))).toBeLessThan(
      SIGN_SWEEP.anchorHz,
    );
    const zeroLine = compileSignAwareSeries(aboveOnly).slice(1);
    expect(Math.min(...zeroLine.map((tone) => tone.frequencyHz))).toBeGreaterThanOrEqual(
      SIGN_SWEEP.aboveMinHz,
    );
  });

  it("sounds the anchor for a point exactly on the axis and keeps order inside a sign", () => {
    const tones = compileSignAwareSeries([
      { x: 0, y: -4 },
      { x: 1, y: -1 },
      { x: 2, y: 0 },
      { x: 3, y: 1 },
      { x: 4, y: 9 },
    ]).slice(1);
    expect(tones.map((tone) => tone.frequencyHz)).toEqual([
      SONIFY_LIMITS.minHz,
      SIGN_SWEEP.belowMaxHz - 0.25 * (SIGN_SWEEP.belowMaxHz - SONIFY_LIMITS.minHz),
      SIGN_SWEEP.anchorHz,
      SIGN_SWEEP.aboveMinHz + (1 / 9) * (SONIFY_LIMITS.maxHz - SIGN_SWEEP.aboveMinHz),
      SONIFY_LIMITS.maxHz,
    ]);
    expect(tones[0].pan).toBe(-1);
    expect(tones[4].pan).toBe(1);
  });

  it("holds the hard band for huge, non-finite and flat samples", () => {
    const tones = compileSignAwareSeries([
      { x: Number.NaN, y: Number.NaN },
      { x: 0, y: 1e12 },
      { x: 1, y: -1e12 },
      { x: 2, y: 0 },
    ]).slice(1);
    for (const tone of tones) {
      expect(tone.frequencyHz).toBeGreaterThanOrEqual(SONIFY_LIMITS.minHz);
      expect(tone.frequencyHz).toBeLessThanOrEqual(SONIFY_LIMITS.maxHz);
      expect(tone.pan).toBeGreaterThanOrEqual(SONIFY_LIMITS.panMin);
      expect(tone.pan).toBeLessThanOrEqual(SONIFY_LIMITS.panMax);
    }
    expect(tones[0].frequencyHz).toBe(SIGN_SWEEP.anchorHz);
    expect(tones[1].frequencyHz).toBe(SONIFY_LIMITS.maxHz);
    expect(tones[2].frequencyHz).toBe(SONIFY_LIMITS.minHz);
    expect(tones[3].frequencyHz).toBe(SIGN_SWEEP.anchorHz);

    const flat = compileSignAwareSeries([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ]).slice(1);
    expect(flat.map((tone) => tone.frequencyHz)).toEqual([
      SIGN_SWEEP.anchorHz,
      SIGN_SWEEP.anchorHz,
    ]);
  });

  it("takes the real graph model without touching the standard sweep", () => {
    const model = buildGraphModel(buildQuadratic());
    const zeroLine = compileSignAwareSeries(model.points);
    expect(zeroLine).toHaveLength(model.points.length + 1);
    expect(zeroLine[0].frequencyHz).toBe(SIGN_SWEEP.anchorHz);
    const samples = zeroLine.slice(1);
    const below = model.points.map((point, index) => ({ point, tone: samples[index] })).filter(
      (pair) => pair.point.y < 0,
    );
    expect(below.length).toBeGreaterThan(0);
    for (const pair of below) expect(pair.tone.frequencyHz).toBeLessThan(SIGN_SWEEP.anchorHz);
    const standard = compileSeries(model.points, { viewport: model.viewport });
    expect(Math.min(...standard.map((tone) => tone.frequencyHz))).toBeLessThan(
      SIGN_SWEEP.anchorHz,
    );
  });

  it("rejects an interval outside the tested 50-70 ms band and returns nothing for no points", () => {
    expect(() => compileSignAwareSeries([], { sampleIntervalMs: 20 })).toThrow();
    expect(() => compileSignAwareSeries([], { sampleIntervalMs: 100 })).toThrow();
    expect(compileSignAwareSeries([])).toEqual([]);
    expect(compileSignAwareSeries(crossing, { sampleIntervalMs: 70 })[2].startMs).toBe(140);
  });
});

describe("zero-line sweep is reachable without a mouse", () => {
  const key = (overrides: Record<string, unknown>): KeyboardEvent =>
    ({
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      target: null,
      ...overrides,
    }) as unknown as KeyboardEvent;

  it("binds Z in and out of the equation, but not inside a text field", () => {
    expect(shortcutForEvent(key({ key: "z" }))).toBe("zero-line-sweep");
    expect(shortcutForEvent(key({ key: "Z", shiftKey: true }))).toBe("zero-line-sweep");
    const field = { tagName: "INPUT", isContentEditable: false } as unknown as EventTarget;
    expect(shortcutForEvent(key({ key: "z", target: field }))).toBeNull();
    const slider = {
      tagName: "INPUT",
      isContentEditable: false,
      getAttribute: (name: string) => (name === "type" ? "range" : null),
    } as unknown as EventTarget;
    expect(shortcutForEvent(key({ key: "z", target: slider }))).toBe("zero-line-sweep");
  });

  it("documents the shortcut with the reference-tone wording it uses", () => {
    const row = helpRows().find((entry) => /(^|\/)Z\b/.test(entry.keys));
    expect(row).toBeDefined();
    expect(row?.action).toMatch(/reference tone at y = 0/i);
    expect(row?.action).toMatch(/below the x-axis/i);
  });

  it("ships the button as part of the sound group", () => {
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    expect(html).toContain('id="zero-sweep-button"');
    expect(html.indexOf('id="zero-sweep-button"')).toBeGreaterThan(
      html.indexOf('id="sound-group-label"'),
    );
    expect(html.indexOf('id="zero-sweep-button"')).toBeLessThan(
      html.indexOf('id="stop-button"'),
    );
  });
});
