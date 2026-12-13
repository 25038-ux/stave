import { describe, expect, it } from "vitest";
import { probeMarker, probeQuadratic } from "../src/ui/evaluate";
import { QUADRATIC_DEMO, evaluateQuadratic } from "../src/ui/graph";
import { projectPoint } from "../src/ui/view";
import type { Size, Viewport } from "../src/ui/view";

/**
 * Pass 62 regression: the probe answer used to be text only. A sighted
 * collaborator watching the screen saw the sweep marker move but never saw the
 * point the blind author had just asked about, so "f of 4 is 2" had no visible
 * referent. probeMarker() is the projection that puts the answered point on the
 * drawn curve, and it must decline when the answer was deliberately not
 * plotted (outside the window) or when the numbers are not finite.
 *
 * These are unit tests over the projection; the DOM wiring in main.ts (clearing
 * the layer on edit, refusal and piecewise mode) is verified by inspection and
 * the build, not by this file.
 */
const demo = QUADRATIC_DEMO.coefficients;
const viewport: Viewport = { xMin: -1.5, xMax: 6.5, yMin: -1.5, yMax: 8 };
const size: Size = { width: 600, height: 340 };

describe("pass 62: the probed x is shown on the plotted graph", () => {
  it("projects the answered point with the same map the curve is drawn with", () => {
    const result = probeQuadratic(demo, 4, viewport);
    const marker = probeMarker(result, viewport, size);
    expect(marker).not.toBeNull();
    // Not a second, approximate mapping: the marker must land exactly where the
    // drawn curve does at that x, or the dot would describe a different curve.
    const projected = projectPoint({ x: 4, y: 2 }, viewport, size);
    expect({ x: marker?.x, y: marker?.y }).toEqual(projected);
    expect(marker?.label).toBe("x = 4");
  });

  it("puts the dot at the same height as the curve's own series point", () => {
    const marker = probeMarker(probeQuadratic(demo, 4, viewport), viewport, size);
    const onCurve = projectPoint({ x: 4, y: evaluateQuadratic(demo, 4) }, viewport, size);
    expect(marker?.y).toBe(onCurve.y);
  });

  it("sits at a different place for different x, so the dot tracks the question", () => {
    const atFour = probeMarker(probeQuadratic(demo, 4, viewport), viewport, size);
    const atVertex = probeMarker(probeQuadratic(demo, 2.5, viewport), viewport, size);
    expect(atFour?.x).not.toBe(atVertex?.x);
    // A y the curve shares (the parabola is symmetric about x = 2.5): x = 4 and
    // x = 1 have the same y but must not share a pixel column.
    expect(probeQuadratic(demo, 1, viewport).y).toBe(probeQuadratic(demo, 4, viewport).y);
    const atOne = probeMarker(probeQuadratic(demo, 1, viewport), viewport, size);
    expect(atOne?.y).toBe(atFour?.y);
    expect(atOne?.x).not.toBe(atFour?.x);
  });

  it("draws nothing when the answer was outside the drawn window", () => {
    // The readout already says "outside the drawn window"; a dot clamped to the
    // edge would silently move the point, so there must be no dot at all.
    const result = probeQuadratic(demo, 40, viewport);
    expect(result.outsideWindow).toBe(true);
    expect(probeMarker(result, viewport, size)).toBeNull();
  });

  it("draws nothing for a non-finite answer", () => {
    expect(
      probeMarker({ x: Number.NaN, y: 0, outsideWindow: false }, viewport, size),
    ).toBeNull();
    expect(
      probeMarker({ x: 2, y: Number.POSITIVE_INFINITY, outsideWindow: false }, viewport, size),
    ).toBeNull();
  });

  it("labels the x in the same short vocabulary as the probe readout", () => {
    const result = probeQuadratic(demo, 1 / 3, viewport);
    const third = probeMarker(result, viewport, size);
    // The readout says "at x = ≈0.333", so the dot must not print 0.3333333333333333.
    expect(third?.label).toBe("x = ≈0.333");
    expect(result.readout).toContain(`at x = ${third?.label.slice(4)}:`);
    expect(probeMarker(probeQuadratic(demo, 4, viewport), viewport, size)?.label).toBe("x = 4");
  });
});
