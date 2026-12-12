import { describe, expect, it } from "vitest";
import { buildQuadratic } from "../src/core/tree";
import { SONIFY_LIMITS } from "../src/core/sonify";
import {
  QUADRATIC_DEMO,
  coordinateRows,
  evaluateQuadratic,
  graphPath,
  sampleQuadratic,
  vertexOf,
  readQuadraticFromTree,
} from "../src/ui/graph";

describe("C quadratic demo view model", () => {
  it("reads x^2 - 5x + 6 from the shared fixture tree", () => {
    const coeffs = readQuadraticFromTree(buildQuadratic());
    expect(coeffs).toEqual({ a: 1, b: -5, c: 6 });
  });

  it("computes exact roots and vertex without rounding", () => {
    expect(QUADRATIC_DEMO.roots).toEqual([2, 3]);
    expect(vertexOf({ a: 1, b: -5, c: 6 })).toEqual({ x: 2.5, y: -0.25 });
    expect(evaluateQuadratic({ a: 1, b: -5, c: 6 }, 2)).toBe(0);
    expect(evaluateQuadratic({ a: 1, b: -5, c: 6 }, 3)).toBe(0);
  });

  it("provides an exact-coordinate table with roots, vertex and intercept", () => {
    const rows = coordinateRows();
    expect(rows.map((row) => row.label)).toEqual(["Left root", "Vertex", "Right root", "Y intercept"]);
    expect(rows[0]).toMatchObject({ x: 2, y: 0 });
    expect(rows[1]).toMatchObject({ x: 2.5, y: -0.25 });
    expect(rows[2]).toMatchObject({ x: 3, y: 0 });
    expect(rows[3]).toMatchObject({ x: 0, y: 6 });
  });

  it("samples a serial parabola inside the sonification band", () => {
    const samples = sampleQuadratic({ a: 1, b: -5, c: 6 }, { xMin: 0, xMax: 5, count: 41 });
    expect(samples).toHaveLength(41);
    expect(samples[0]).toMatchObject({ x: 0, y: 6 });
    expect(samples[40]).toMatchObject({ x: 5, y: 6 });
    expect(Math.min(...samples.map((p) => p.y))).toBe(-0.25);
    expect(SONIFY_LIMITS.minHz).toBeLessThan(SONIFY_LIMITS.maxHz);
  });

  it("builds an SVG path in a padded viewBox with no NaN", () => {
    const points = sampleQuadratic({ a: 1, b: -5, c: 6 }, { xMin: 0, xMax: 5, count: 21 });
    const path = graphPath(points, { width: 600, height: 360, padding: 24 });
    expect(path.startsWith("M")).toBe(true);
    expect(path).not.toMatch(/NaN|Infinity/);
    expect(path.split("L")).toHaveLength(21);
  });
});
