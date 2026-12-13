/**
 * Pass 125: pointing at the plotted curve names the sample under the pointer.
 *
 * Before this change the graph could only be inspected with the scrub slider,
 * its arrow keys or the named-point keys: the SVG carried a fixed viewBox and
 * no inverse projection, so a click on a shape did nothing. The smallest honest
 * increment is the inverse of the existing `projectPoint` x-axis plus a snap
 * rule that prefers an exact landmark, and a click handler that reuses the
 * existing `speakCurrentPoint()` announcement path.
 *
 * These are static/unit checks. The "click lands on x = 2" measurement is a
 * headless-Chromium observation recorded in decision.txt, not AT evidence.
 */
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import mainSource from "../src/main.ts?raw";
import { helpRows } from "../src/ui/describe";
import { coordinateRows, sampleQuadratic } from "../src/ui/graph";
import { pickGraphSample } from "../src/ui/graph";
import { projectPoint, viewportFor, xAtPlotPixel } from "../src/ui/view";

const SIZE = { width: 600, height: 340, padding: 24 };
const coeffs = { a: 1, b: -5, c: 6 };
const points = sampleQuadratic(coeffs, { xMin: 0, xMax: 5, count: 61 });
const rows = coordinateRows();
const viewport = viewportFor([...points, ...rows], 0.06);

describe("review-125: inverse projection of the plot x-axis", () => {
  it("round-trips every sample back to its own x", () => {
    for (const point of points) {
      const px = projectPoint(point, viewport, SIZE).x;
      // projectPoint rounds pixels to 2 decimals, so the inverse is exact up
      // to that quantisation, not to floating-point precision.
      expect(xAtPlotPixel(px, viewport, SIZE)).toBeCloseTo(point.x, 2);
    }
  });

  it("clamps a click in the padding to the visible x range", () => {
    // 0 and 600 are the figure edges, 24 px outside the plotted inner box.
    expect(xAtPlotPixel(0, viewport, SIZE)).toBe(viewport.xMin);
    expect(xAtPlotPixel(SIZE.width, viewport, SIZE)).toBe(viewport.xMax);
    expect(xAtPlotPixel(-500, viewport, SIZE)).toBe(viewport.xMin);
    expect(xAtPlotPixel(99999, viewport, SIZE)).toBe(viewport.xMax);
  });

  it("never returns NaN for a degenerate size or viewport", () => {
    const flat = { xMin: 3, xMax: 3, yMin: 0, yMax: 0 };
    expect(xAtPlotPixel(300, flat, SIZE)).toBe(3);
    expect(xAtPlotPixel(Number.NaN, viewport, SIZE)).toBe(viewport.xMin);
    // A size narrower than the padding still maps somewhere inside the range.
    const tiny = { width: 10, height: 10, padding: 24 };
    const value = xAtPlotPixel(300, viewport, tiny);
    expect(value).toBeGreaterThanOrEqual(viewport.xMin);
    expect(value).toBeLessThanOrEqual(viewport.xMax);
  });
});

describe("review-125: pointer picking on the sample grid", () => {
  it("parks on an exact named point inside half a sample of it", () => {
    // 61 samples over 0..5 step 0.0833, so half a sample is ~0.0417.
    const picked = pickGraphSample(points, rows, 2.03);
    const step = Math.abs(points[1].x - points[0].x);
    expect(picked.row?.label).toBe("Left root");
    // The slider still parks on a grid sample; the row keeps the exact x.
    expect(Math.abs(points[picked.index].x - 2)).toBeLessThanOrEqual(step / 2 + 1e-9);
    expect(pickGraphSample(points, rows, 2.5).row?.label).toBe("Vertex");
    expect(pickGraphSample(points, rows, 0.02).row?.label).toBe("Y intercept");
  });

  it("keeps the nearest sample when no landmark is close", () => {
    const step = Math.abs(points[1].x - points[0].x);
    const picked = pickGraphSample(points, rows, 4.2);
    expect(picked.row).toBeNull();
    expect(Math.abs(points[picked.index].x - 4.2)).toBeLessThanOrEqual(step / 2 + 1e-9);
  });

  it("degrades honestly with no rows, one sample or no points", () => {
    expect(pickGraphSample(points, [], 2.03)).toEqual({
      index: pickGraphSample(points, rows, 2.03).index,
      row: null,
    });
    expect(pickGraphSample([{ x: 1, y: 2 }], rows, 1).index).toBe(0);
    expect(pickGraphSample([], rows, 1)).toEqual({ index: -1, row: null });
  });
});

describe("review-125: wiring and discoverability", () => {
  it("listens for a click on the graph and reuses the one readout path", () => {
    const handler = mainSource.slice(mainSource.indexOf('addEventListener("click", (event)'));
    expect(mainSource).toContain('el("graph") as unknown as SVGSVGElement');
    expect(mainSource).toContain("xAtPlotPixel(");
    expect(mainSource).toContain("pickGraphSample(");
    expect(handler).toContain("speakCurrentPoint()");
    // The click must not open a second announcement string of its own.
    expect(handler.slice(0, handler.indexOf("updateMarker();"))).not.toContain("announce(`");
  });

  it("shows the affordance as text and as a pointer cursor", () => {
    expect(html).toContain('id="graph-pointer-hint"');
    expect(html).toMatch(/Click or tap the curve to hear the sample under the pointer/);
    const row = helpRows().find((entry) => entry.keys === "Click or tap the curve");
    expect(row?.action).toContain("Hear the graph sample under the pointer");
  });
});
