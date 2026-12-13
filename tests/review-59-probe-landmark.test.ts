import { describe, expect, it } from "vitest";
import { landmarksAt, probeQuadratic } from "../src/ui/evaluate";
import { QUADRATIC_DEMO } from "../src/ui/graph";

/**
 * Pass 59 regression: a typed x that lands on a point the exact table already
 * lists is named as that point. Before this, probing x = 2.5 on the demo said
 * only "quadrant IV" while the table said "Vertex (2.5, -0.25)": two views of
 * one curve disagreeing about what the point is.
 */
const demo = QUADRATIC_DEMO.coefficients;

describe("pass 59: the probe names the landmark it lands on", () => {
  it("calls x = 2.5 the vertex and x = 2 / 3 the roots", () => {
    expect(landmarksAt(demo, 2.5)).toEqual(["vertex"]);
    expect(landmarksAt(demo, 2)).toEqual(["left root"]);
    expect(landmarksAt(demo, 3)).toEqual(["right root"]);
    expect(probeQuadratic(demo, 2.5).speech).toContain("This is the vertex.");
    expect(probeQuadratic(demo, 2.5).readout).toBe(
      "y = x² - 5x + 6 at x = 2.5: y = -0.25 · quadrant IV · vertex",
    );
  });

  it("calls x = 0 the y intercept", () => {
    expect(landmarksAt(demo, 0)).toEqual(["y intercept"]);
    expect(probeQuadratic(demo, 0).speech).toContain("This is the y intercept.");
  });

  it("does not claim a landmark for a near miss or an ordinary point", () => {
    // 2.5001 is visibly not the vertex, so the 1e-9 tolerance must refuse it.
    expect(landmarksAt(demo, 2.5001)).toEqual([]);
    expect(probeQuadratic(demo, 2.5001).speech).not.toContain("This is");
    expect(probeQuadratic(demo, 4.2).landmarks).toEqual([]);
    expect(probeQuadratic(demo, 4.2).speech).toBe(
      "y = x² - 5x + 6. At x equals 4.2, y equals 2.64; the point is quadrant I.",
    );
    expect(probeQuadratic(demo, 4.2).readout).toBe(
      "y = x² - 5x + 6 at x = 4.2: y = 2.64 · quadrant I",
    );
  });

  it("accepts the rounded decimal for a fractional vertex", () => {
    // Vertex 1/6 cannot be typed exactly; 1e-9 relative is enough to recognise
    // the decimal a reader can actually enter.
    const third = { a: 3, b: -1, c: 0 };
    expect(landmarksAt(third, 1 / 6)).toEqual(["vertex"]);
    expect(landmarksAt(third, 0.1666)).toEqual([]);
  });

  it("names one point once when a double root is also the vertex", () => {
    const square = { a: 1, b: -2, c: 1 };
    expect(landmarksAt(square, 1)).toEqual(["vertex"]);
    expect(probeQuadratic(square, 1).speech).toContain("This is the vertex.");
    expect(probeQuadratic(square, 1).speech).not.toContain("root");
  });

  it("joins two coincident landmarks and keeps the window note", () => {
    // y = x²: the vertex (0, 0) is also the y intercept.
    const parabola = { a: 1, b: 0, c: 0 };
    expect(landmarksAt(parabola, 0)).toEqual(["vertex", "y intercept"]);
    expect(probeQuadratic(parabola, 0).speech).toContain(
      "This is both the vertex and the y intercept.",
    );
    const outside = probeQuadratic(demo, 2.5, { xMin: -2, xMax: 7, yMin: 0, yMax: 8 });
    expect(outside.landmarks).toEqual(["vertex"]);
    expect(outside.speech).toBe(
      "y = x² - 5x + 6. At x equals 2.5, y equals -0.25; the point is quadrant IV." +
        " This is the vertex. The point is outside the drawn window from x equals -2 to x equals 7, so it was not plotted.",
    );
  });
});
