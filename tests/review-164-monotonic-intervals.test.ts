/**
 * Review-164 (Pass 164, feature discovery): the direction of the curve on each
 * side of its turning point.
 *
 * Reviewed hypothesis F092-1 ("Graph Structural Region Hatch Overlay", score 10,
 * /evidence/packet-092.json) names a real gap: graph structure is carried by a
 * thin line and by audio, so the increasing/decreasing intervals are not
 * available as a stated fact. The packet's proposed mechanism is a hatch
 * overlay; that adds decoration over the drawn curve. The app already computes
 * the exact turning point, so the missing capability is verbal and can be added
 * without a new visual channel. This file pins that wording.
 *
 * Baseline before the change: `grep -rn "increas|decreas" src` found only the
 * sonification sample interval; `summarizeQuadratic` said "opens upward" and
 * "negative between the roots" but never where the curve falls or rises.
 *
 * Evidence class: module-level assertions only. Human comprehension, screen
 * reader delivery and low-vision use are NOTRUN.
 */
import { describe, expect, it } from "vitest";
import { QUADRATIC_DEMO } from "../src/ui/graph";
import { monotonicShape, summarizeQuadratic } from "../src/ui/summary";
import { helpRows } from "../src/ui/describe";

describe("review-164: monotonic intervals of a quadratic", () => {
  it("states the demo parabola decreases before the vertex and increases after", () => {
    const summary = summarizeQuadratic(QUADRATIC_DEMO.coefficients);
    expect(summary.speech).toContain(
      "The curve decreases to the left of x equals 2.5 and increases to the right.",
    );
    expect(summary.readout).toContain("decreases left of 2.5, increases right");
    // The vertex itself is a turning point, so neither word may claim it.
    expect(summary.speech).not.toContain("less than or equal");
    expect(summary.speech).not.toContain("greater than or equal");
  });

  it("inverts both intervals when a is negative", () => {
    const summary = summarizeQuadratic({ a: -1, b: 0, c: 4 });
    expect(summary.speech).toContain(
      "The curve increases to the left of x equals 0 and decreases to the right.",
    );
    expect(summary.readout).toContain("increases left of 0, decreases right");
  });

  it("keeps the intervals on a double root and on a curve with no real roots", () => {
    const double = summarizeQuadratic({ a: 1, b: -2, c: 1 });
    expect(double.roots).toEqual([1]);
    expect(double.speech).toContain("decreases to the left of x equals 1");
    expect(double.speech).toContain("increases to the right");

    const none = summarizeQuadratic({ a: 1, b: 0, c: 1 });
    expect(none.roots).toEqual([]);
    expect(none.speech).toContain("decreases to the left of x equals 0");
    expect(none.speech).toContain("increases to the right");
  });

  it("reads a fractional vertex exactly when it survives three decimals", () => {
    const summary = summarizeQuadratic({ a: 2, b: 3, c: -1 });
    expect(summary.vertex).toEqual({ x: -0.75, y: -2.125 });
    expect(summary.speech).toContain("to the left of x equals -0.75");
    expect(summary.speech).toContain("increases to the right");
    expect(summary.readout).toContain("decreases left of -0.75, increases right");
  });

  it("flags a rounded vertex with the same about/≈ wording as the turning point", () => {
    const summary = summarizeQuadratic({ a: 3, b: -4, c: 1 });
    expect(summary.vertex!.x).toBeCloseTo(2 / 3, 12);
    expect(summary.speech).toContain("to the left of x equals about 0.667");
    expect(summary.speech).not.toContain("0.6666666666666666");
    expect(summary.readout).toContain("decreases left of ≈0.667, increases right");
    expect(summary.readout).toContain("minimum (≈0.667");
  });

  it("makes no direction claim for a straight line", () => {
    expect(monotonicShape({ a: 0, b: 2, c: 1 })).toBeNull();
    const summary = summarizeQuadratic({ a: 0, b: 2, c: 1 });
    expect(summary.speech).not.toContain("decreases");
    expect(summary.speech).not.toContain("increases");
    expect(summary.readout).not.toContain("left of");
  });

  it("does not claim a direction when the vertex is not finite", () => {
    expect(monotonicShape({ a: 1, b: Number.NaN, c: 0 })).toBeNull();
    expect(monotonicShape({ a: Number.POSITIVE_INFINITY, b: 0, c: 0 })).toBeNull();
  });

  it("is discoverable in the G row of the help table", () => {
    const row = helpRows().find((entry) => entry.keys === "G");
    expect(row?.action).toContain("increases and decreases");
  });
});
