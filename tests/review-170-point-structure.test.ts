/// <reference types="vite/client" />
/**
 * Pass 170 (feature discovery, reviewed F095-1 and F094-1).
 *
 * Baseline, measured on the shipped bundle before this change: pressing the
 * point read-out ("Speak point", id `coords-button`) on the demo parabola at
 * x = 4 said
 *   "Selected graph point 57 of 61. x equals 4, y equals 2, quadrant I."
 * Quadrant I is geometry of the picture frame. It does not say whether the
 * reader is before or after the turn, or inside or outside the roots, which is
 * exactly what a sighted reader takes from the drawn line. `G` (whole shape)
 * and the pass-164 monotonic intervals describe the curve; nothing described
 * one point *within* it.
 *
 * These tests pin the wording of that new sentence, the cases where it must
 * refuse to speak (straight line, non-finite coefficients), and that the
 * shipped read-out actually uses it in both its named and unnamed branches.
 * Module-level only: no browser, audio device or screen reader is present, so
 * audible delivery of the sentence stays NOTRUN.
 */
import { describe, expect, it } from "vitest";
import mainSource from "../src/main.ts?raw";
import { QUADRATIC_DEMO } from "../src/ui/graph";
import { buildGraphModel } from "../src/ui/view";
import { buildQuadratic } from "../src/core/tree";
import { pointStructure } from "../src/ui/summary";

const DEMO = QUADRATIC_DEMO.coefficients; // x² − 5x + 6: roots 2 and 3, vertex 2.5
const DOWN = { a: -1, b: 5, c: 6 }; // −x² + 5x + 6: vertex 2.5, y 12.25

describe("review-170: one point placed inside the curve's shape", () => {
  it("names the rising side and the far side of both roots", () => {
    expect(pointStructure(DEMO, { x: 4, y: 2 })).toEqual({
      speech: "On the rising side, right of both roots.",
      readout: "on the rising side, right of both roots",
    });
  });

  it("names the falling side to the left of the roots", () => {
    expect(pointStructure(DEMO, { x: 0, y: 6 })?.speech).toBe(
      "On the falling side, left of both roots.",
    );
  });

  it("names the stretch between the roots from both sides of the turn", () => {
    // 2.05 is still left of the vertex 2.5; 2.65 has passed it.
    expect(pointStructure(DEMO, { x: 2.05, y: -0.0475 })?.speech).toBe(
      "On the falling side, between the roots.",
    );
    expect(pointStructure(DEMO, { x: 2.65, y: -0.2275 })?.speech).toBe(
      "On the rising side, between the roots.",
    );
  });

  it("calls the turning point what G calls it, without a direction", () => {
    expect(pointStructure(DEMO, { x: 2.5, y: -0.25 })?.speech).toBe(
      "At the turning point, between the roots.",
    );
  });

  it("marks the roots instead of claiming a side of them", () => {
    expect(pointStructure(DEMO, { x: 2, y: 0 })?.speech).toBe("On the falling side, at the left root.");
    expect(pointStructure(DEMO, { x: 3, y: 0 })?.speech).toBe(
      "On the rising side, at the right root.",
    );
  });

  it("mirrors the direction on a downward parabola", () => {
    // −x² + 5x + 6 = 0 has roots at −1 and 6, vertex 2.5: the same x position
    // that falls on the upward parabola now rises, and the far side flips.
    expect(pointStructure(DOWN, { x: -2, y: -8 })?.speech).toBe(
      "On the rising side, left of both roots.",
    );
    expect(pointStructure(DOWN, { x: 4, y: 10 })?.speech).toBe(
      "On the falling side, between the roots.",
    );
    expect(pointStructure(DOWN, { x: 2.5, y: 12.25 })?.speech).toBe(
      "At the turning point, between the roots.",
    );
  });

  it("keeps the root relation for a double root", () => {
    // x² − 4x + 4 = 0: one root at 2, which is also the vertex.
    expect(pointStructure({ a: 1, b: -4, c: 4 }, { x: 3, y: 1 })?.speech).toBe(
      "On the rising side, right of the root.",
    );
    expect(pointStructure({ a: 1, b: -4, c: 4 }, { x: 2, y: 0 })?.speech).toBe(
      "At the turning point, at the only root.",
    );
  });

  it("drops the root relation when the curve has no real roots", () => {
    // x² + 1: vertex (0, 1), never crosses the axis.
    expect(pointStructure({ a: 1, b: 0, c: 1 }, { x: -1, y: 2 })).toEqual({
      speech: "On the falling side.",
      readout: "on the falling side",
    });
  });

  it("refuses to invent a turn on a straight line or from nonsense", () => {
    expect(pointStructure({ a: 0, b: 2, c: 1 }, { x: 1, y: 3 })).toBeNull();
    expect(pointStructure({ a: Number.POSITIVE_INFINITY, b: 0, c: 1 }, { x: 1, y: 1 })).toBeNull();
    expect(pointStructure(DEMO, { x: Number.NaN, y: 0 })).toBeNull();
    expect(pointStructure(DEMO, { x: 1, y: Number.NaN })).toBeNull();
  });

  it("agrees with the demo model the app actually plots", () => {
    const model = buildGraphModel(buildQuadratic());
    const at = (x: number) => {
      const point = model.points.find((candidate) => candidate.x === x);
      expect(point, `no demo sample at x = ${x}`).toBeDefined();
      return pointStructure(model.coefficients ?? DEMO, point!)!.readout;
    };
    // 1.9 is the nearest sample left of the root 2 on the demo grid.
    expect(at(1.9)).toBe("on the falling side, left of both roots");
    expect(at(2.5)).toBe("at the turning point, between the roots");
    expect(at(4)).toBe("on the rising side, right of both roots");
  });

  it("is what the shipped point read-out speaks, in both branches", () => {
    // The helper sits above speakCurrentPoint, so the slice starts at the helper
    // and covers both the guard and the two sentences that call it.
    const start = mainSource.indexOf("function withPointPlace(");
    expect(start).toBeGreaterThan(-1);
    const body = mainSource.slice(start, mainSource.indexOf("function togglePiecewise(", start));
    // Guarded by the model's own coefficients, so the piecewise fallback and a
    // blank document (which carry no quadratic) never get a structural claim.
    expect(body).toContain("pointStructure(graphModel.coefficients, point)");
    // Both the named-point and the plain-point sentence go through the clause.
    expect(body.match(/withPointPlace\(/g)?.length).toBe(3); // 1 definition + 2 calls
  });
});
