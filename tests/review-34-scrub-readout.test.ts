import { describe, expect, it } from "vitest";
import { QUADRATIC_DEMO, graphPointSpeech, sampleQuadratic } from "../src/ui/graph";
import { buildQuadratic } from "../src/core/tree";
import { buildGraphModel } from "../src/ui/view";

/**
 * Review 34: the scrub read-out is spoken literally, so it must not read
 * binary float artifacts.
 *
 * Baseline defect, measured in headless Chromium against the built bundle:
 * pressing ArrowRight on #scrub made the visible and spoken sentence
 *   "point 32 of 61 · x equals 2.6500000000000004, y equals -0.22750000000000004"
 * The sample grid is a decimal labelling (the demo spans -2..7 in 60 steps of
 * 0.15); the long tail is lerp noise, not extra precision about the curve.
 * A screen reader reads those digits individually, so the sentence became
 * unusable exactly where a user navigates sample by sample.
 *
 * This test fixes the module-level contract only. Screen-reader delivery of
 * the cleaned sentence is NOTRUN.
 */

/** The demo range buildGraphModel actually uses: vertex 2.5, span 4.5. */
const DEMO_RANGE = { xMin: -2, xMax: 7, count: 61 };

describe("review 34: scrubbed coordinates carry no binary noise", () => {
  it("keeps the decimal grid the demo is sampled on", () => {
    const samples = sampleQuadratic(QUADRATIC_DEMO.coefficients, DEMO_RANGE);
    expect(samples).toHaveLength(61);
    expect(samples[0]).toEqual({ x: -2, y: 20 });
    expect(samples[30]).toEqual({ x: 2.5, y: -0.25 });
    // 31 steps of 0.15 from -2: the lerp produced 2.6500000000000004.
    expect(samples[31].x).toBe(2.65);
    expect(samples[31].y).toBe(-0.2275);
    expect(samples[60]).toEqual({ x: 7, y: 20 });
  });

  it("never leaves a 15-digit run in any sample coordinate", () => {
    const samples = sampleQuadratic(QUADRATIC_DEMO.coefficients, DEMO_RANGE);
    for (const point of samples) {
      expect(String(point.x)).not.toMatch(/\d{15,}/);
      expect(String(point.y)).not.toMatch(/\d{15,}/);
    }
  });

  it("speaks the cleaned pair for the model the app actually builds", () => {
    // The shipped demo tree, so a fixture change fails loudly here.
    const model = buildGraphModel(buildQuadratic());
    expect(model.points.length).toBe(61);
    const speech = graphPointSpeech(model.points[31]);
    expect(speech).toBe("x equals 2.65, y equals -0.2275, quadrant IV");
  });
});
