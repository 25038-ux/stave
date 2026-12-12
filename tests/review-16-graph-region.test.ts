/// <reference types="vite/client" />
/**
 * F003-1 (quadrant/axis naming): the graph read-out and speech now name where
 * the selected point sits, not just its two numbers.
 *
 * Baseline before this change (`markerReadout` / `speakCurrentPoint`): scrubbing
 * the demo spoke "Selected graph point 14 of 61. x equals 2.05, y equals -0.2."
 * A blind user had to derive the quadrant from two signs each time, and an
 * exact root was never named as "on the x-axis". No new key was added: the
 * existing scrub slider and `[`/`]` named points carry the new wording.
 *
 * Module-level evidence only; screen-reader delivery is NOTRUN.
 */
import { describe, expect, it } from "vitest";
import main from "../src/main.ts?raw";
import { buildQuadratic } from "../src/core/tree";
import { buildGraphModel } from "../src/ui/view";
import {
  QUADRATIC_DEMO,
  coordinateRows,
  graphPointSpeech,
  graphRegion,
} from "../src/ui/graph";

describe("F003-1 region: quadrants and axes are named exactly", () => {
  it("classifies all four quadrants from the signs", () => {
    expect(graphRegion({ x: 2, y: 3 })).toEqual({ quadrant: 1, label: "quadrant I" });
    expect(graphRegion({ x: -2, y: 3 })).toEqual({ quadrant: 2, label: "quadrant II" });
    expect(graphRegion({ x: -2, y: -3 })).toEqual({ quadrant: 3, label: "quadrant III" });
    expect(graphRegion({ x: 2.5, y: -0.25 })).toEqual({ quadrant: 4, label: "quadrant IV" });
  });

  it("names the side instead of a quadrant when a coordinate is zero", () => {
    expect(graphRegion({ x: 2, y: 0 })).toEqual({
      quadrant: null,
      label: "on the x-axis, right of the origin",
    });
    expect(graphRegion({ x: -3, y: 0 }).label).toBe("on the x-axis, left of the origin");
    expect(graphRegion({ x: 0, y: 6 }).label).toBe("on the y-axis, above the origin");
    expect(graphRegion({ x: 0, y: -6 }).label).toBe("on the y-axis, below the origin");
    expect(graphRegion({ x: 0, y: 0 })).toEqual({ quadrant: null, label: "at the origin" });
  });

  it("does not invent a position for a non-finite point", () => {
    expect(graphRegion({ x: Number.NaN, y: 1 })).toEqual({
      quadrant: null,
      label: "position unavailable",
    });
    expect(graphRegion({ x: 1, y: Number.POSITIVE_INFINITY }).quadrant).toBeNull();
  });

  it("keeps the exact coordinates first in speech", () => {
    expect(graphPointSpeech({ x: 2, y: 0 })).toBe(
      "x equals 2, y equals 0, on the x-axis, right of the origin",
    );
    expect(graphPointSpeech({ x: 2.5, y: -0.25 })).toBe(
      "x equals 2.5, y equals -0.25, quadrant IV",
    );
  });
});

describe("F003-1 region: the demo landmarks get the right relation", () => {
  it("maps roots, vertex and y intercept of x² - 5x + 6", () => {
    const rows = coordinateRows(QUADRATIC_DEMO.coefficients);
    expect(rows.map((row) => [row.label, graphRegion(row).label])).toEqual([
      ["Left root", "on the x-axis, right of the origin"],
      ["Vertex", "quadrant IV"],
      ["Right root", "on the x-axis, right of the origin"],
      ["Y intercept", "on the y-axis, above the origin"],
    ]);
  });

  it("agrees with every sample the scrub slider can reach", () => {
    const model = buildGraphModel(buildQuadratic());
    for (const point of model.points) {
      const region = graphRegion(point);
      if (point.y === 0) expect(region.quadrant).toBeNull();
      else expect(region.quadrant).not.toBeNull();
    }
  });
});

describe("F003-1 region: survives a coefficient edit without stale wording", () => {
  it("moves and renames the landmarks after changing the fraction numerator", () => {
    const tree = buildQuadratic();
    tree.nodes.num.value = "7"; // x² - 7x + 6, roots 1 and 6
    const rows = buildGraphModel(tree).coordinateRows;
    expect(rows.map((row) => row.label)).toEqual([
      "Left root",
      "Vertex",
      "Right root",
      "Y intercept",
    ]);
    expect(rows.map((row) => graphRegion(row).label)).toEqual([
      "on the x-axis, right of the origin",
      "quadrant IV",
      "on the x-axis, right of the origin",
      "on the y-axis, above the origin",
    ]);
  });

  it("drops root wording when a denominator edit removes the real roots", () => {
    const tree = buildQuadratic();
    tree.nodes.den.value = "2"; // x² - 3.5x + 6 has no real roots
    const rows = buildGraphModel(tree).coordinateRows;
    expect(rows.map((row) => row.label)).toEqual(["Vertex", "Y intercept"]);
    expect(graphRegion(rows[0]).label).toBe("quadrant I");
    expect(graphRegion(rows[1]).label).toBe("on the y-axis, above the origin");
  });

  it("keeps an irrational root exactly on the axis, not in a quadrant", () => {
    // x² - 3x + 1: evaluating a root in floating point leaves ~1.1e-16.
    const tree = buildQuadratic();
    tree.nodes.num.value = "3";
    tree.nodes.six.value = "1";
    const rows = buildGraphModel(tree).coordinateRows;
    const roots = rows.filter((row) => row.label.includes("root"));
    expect(roots).toHaveLength(2);
    for (const root of roots) {
      expect(root.y).toBe(0);
      expect(graphRegion(root).label).toContain("on the x-axis");
    }
  });
});

describe("F003-1 region: wired into the existing graph controls", () => {
  it("uses the shared wording in the scrub read-out and the spoken point", () => {
    expect(main).toContain("${graphPointSpeech(point)}");
    expect(main).toContain("${graphRegion(named).label}");
    // The named-point announcement still carries the exact x and y.
    expect(main).toContain("named.label}, ${graphPointSpeech(point)}");
  });
});
