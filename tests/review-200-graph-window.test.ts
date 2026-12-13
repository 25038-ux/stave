/// <reference types="vite/client" />
/**
 * Review-200 (Pass 200, feature discovery): G states the window the picture is
 * drawn in.
 *
 * Baseline before this change: G described direction, turning point, roots,
 * sign and monotonic intervals; S named one exact point; T listed the named
 * points and P swept the curve. Nothing said where any of that sits in the
 * drawing. The frame is not fixed - `buildGraphModel` samples vertex ±
 * max(2, |vertex.x| + 2) and `viewportFor` pads that data by 6% - so "the
 * sweep ran from -2.54 to 7.54" was not derivable from any read-out, and a
 * zero axis outside the frame (hidden by `axisPositions`) was silent.
 *
 * Evidence class: module-level, source-wiring and built-document assertions.
 * Screen-reader delivery and comprehension are NOTRUN.
 */
import { describe, expect, it } from "vitest";
import main from "../src/main.ts?raw";
import { shortcutForEvent } from "../src/ui/keys";
import { helpRows } from "../src/ui/describe";
import { buildQuadratic } from "../src/core/tree";
import { buildGraphModel } from "../src/ui/view";
import { appendGraphFrame, graphFrame, summarizeQuadratic } from "../src/ui/summary";
import { QUADRATIC_DEMO } from "../src/ui/graph";

describe("review-200: the drawn window is stated, not assumed", () => {
  it("names all four bounds and says the origin is inside", () => {
    const frame = graphFrame({ xMin: -2, xMax: 7, yMin: -1, yMax: 21 });
    expect(frame).not.toBeNull();
    expect(frame?.speech).toBe(
      "The picture is drawn from x equals -2 to x equals 7, and from y equals -1 to y equals 21. " +
        "The origin is inside the picture.",
    );
    expect(frame?.readout).toBe("window x -2 to 7, y -1 to 21");
  });

  it("says which side a missing axis is on instead of claiming an origin", () => {
    const frame = graphFrame({ xMin: -1, xMax: -0.5, yMin: 2, yMax: 5 });
    expect(frame?.speech).toBe(
      "The picture is drawn from x equals -1 to x equals -0.5, and from y equals 2 to y equals 5. " +
        "The y-axis is right of the picture. The x-axis is below the picture.",
    );
    expect(frame?.readout).toBe(
      "window x -1 to -0.5, y 2 to 5 · y-axis right of frame, x-axis below frame",
    );
    expect(frame?.speech).not.toContain("origin is inside");
  });

  it("marks a rounded bound with the same 'about' wording as a coordinate", () => {
    const frame = graphFrame({ xMin: -2.54, xMax: 7.5404, yMin: 0, yMax: 20 });
    expect(frame?.speech).toContain("about 7.54");
    expect(frame?.readout).toContain("≈7.54");
  });

  it("makes no claim for a non-finite or inverted window", () => {
    expect(graphFrame({ xMin: Number.NaN, xMax: 7, yMin: -1, yMax: 21 })).toBeNull();
    expect(graphFrame({ xMin: -2, xMax: 7, yMin: -1, yMax: Number.POSITIVE_INFINITY })).toBeNull();
    expect(graphFrame({ xMin: 3, xMax: -3, yMin: -1, yMax: 21 })).toBeNull();
    expect(graphFrame({ xMin: -2, xMax: 7, yMin: 21, yMax: -1 })).toBeNull();
  });

  it("appends to a summary without mutating it, and leaves it alone for a bad window", () => {
    const shape = summarizeQuadratic(QUADRATIC_DEMO.coefficients);
    const withFrame = appendGraphFrame(shape, { xMin: -2, xMax: 7, yMin: -1, yMax: 21 });
    expect(shape.speech).not.toContain("picture is drawn");
    expect(withFrame.speech.startsWith(shape.speech)).toBe(true);
    expect(withFrame.speech).toContain("The picture is drawn from x equals -2 to x equals 7");
    expect(withFrame.readout).toBe(`${shape.readout} · window x -2 to 7, y -1 to 21`);

    const broken = appendGraphFrame(shape, { xMin: Number.NaN, xMax: 7, yMin: -1, yMax: 21 });
    expect(broken).toBe(shape);
  });

  it("states a window that contains every point the renderer draws", () => {
    const model = buildGraphModel(buildQuadratic());
    const frame = graphFrame(model.viewport);
    expect(frame).not.toBeNull();
    const drawn = [...model.points, ...model.coordinateRows];
    for (const point of drawn) {
      expect(point.x).toBeGreaterThanOrEqual(model.viewport.xMin);
      expect(point.x).toBeLessThanOrEqual(model.viewport.xMax);
      expect(point.y).toBeGreaterThanOrEqual(model.viewport.yMin);
      expect(point.y).toBeLessThanOrEqual(model.viewport.yMax);
    }
    // The sentence is built from the same four numbers the renderer uses.
    expect(frame?.speech).toContain(`x equals ${model.viewport.xMin}`);
  });

  it("stays on the existing G key and keeps the demo fallback branch wired", () => {
    expect(shortcutForEvent({ key: "g" })).toBe("graph-summary");
    expect(shortcutForEvent({ key: "G" })).toBe("graph-summary");
    expect(main).toContain("appendGraphFrame(");
    expect(main).toContain("graphFrame(model.viewport)");
    // Both provenance branches of the spoken summary must still exist.
    expect(main).toContain("announce(fallback ? `${fallback} ${summary.speech}` : summary.speech)");
    const row = helpRows().find((entry) => entry.keys === "G");
    expect(row?.action).toContain("opens up or down");
    expect(row?.action).toContain("window the picture is drawn in");
  });
});
