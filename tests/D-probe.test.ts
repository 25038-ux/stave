import { describe, expect, it } from "vitest";
import { buildQuadratic } from "../src/core/tree";
import {
  PROBE_EMPTY,
  PROBE_LIMIT,
  PROBE_PIECEWISE,
  cleanFloat,
  parseProbeX,
  probeQuadratic,
} from "../src/ui/evaluate";
import { QUADRATIC_DEMO, evaluateQuadratic } from "../src/ui/graph";
import { buildGraphModel } from "../src/ui/view";

const demo = QUADRATIC_DEMO.coefficients;

describe("pass 44 F020-1: value at a typed x", () => {
  it("parses plain decimals, trims space, and normalises negative zero", () => {
    expect(parseProbeX("4")).toEqual({ ok: true, x: 4 });
    expect(parseProbeX(" -1.5 ")).toEqual({ ok: true, x: -1.5 });
    expect(parseProbeX(".5")).toEqual({ ok: true, x: 0.5 });
    expect(parseProbeX("+2")).toEqual({ ok: true, x: 2 });
    expect(parseProbeX("7.")).toEqual({ ok: true, x: 7 });
    const negativeZero = parseProbeX("-0");
    expect(negativeZero.ok && Object.is(negativeZero.x, 0)).toBe(true);
  });

  it("refuses words, fractions and exponents by name instead of guessing", () => {
    for (const raw of ["x", "1/2", "1e3", "2,5", "0x10", "NaN", "Infinity", "1 2"]) {
      const parsed = parseProbeX(raw);
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) expect(parsed.message).toContain("decimal");
    }
  });

  it("treats an empty field as an instruction, not an error", () => {
    const parsed = parseProbeX("   ");
    expect(parsed).toEqual({
      ok: false,
      message: "Enter a number for x, for example 2.5.",
    });
  });

  it("clips a long pasted value so it cannot be spoken back in full", () => {
    const raw = `1,${"2".repeat(500)}`;
    const parsed = parseProbeX(raw);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      // The echoed value is clipped and quoted, so the refusal stays a sentence.
      expect(parsed.message.endsWith('…" is not a decimal number. Enter digits such as -1.5 or 2.')).toBe(
        true,
      );
      expect(parsed.message.startsWith('"1,222')).toBe(true);
      expect(parsed.message.length).toBeLessThan(140);
      expect(parsed.message).not.toContain("22222222222222222222");
    }
  });

  it("bounds the magnitude instead of evaluating noise", () => {
    expect(parseProbeX(String(PROBE_LIMIT))).toEqual({ ok: true, x: PROBE_LIMIT });
    expect(parseProbeX(String(PROBE_LIMIT + 1)).ok).toBe(false);
    expect(parseProbeX(String(-(PROBE_LIMIT + 1))).ok).toBe(false);
  });

  it("answers for an x the drawn curve never sampled", () => {
    const model = buildGraphModel(buildQuadratic());
    // The demo samples 61 points across x = -2 .. 7 in 0.15 steps, so 4.2 is
    // between samples and no keyboard path could previously speak it.
    expect(model.points.some((point) => point.x === 4.2)).toBe(false);
    expect(model.points.some((point) => point.x === 4)).toBeTruthy();

    const result = probeQuadratic(demo, 4.2, model.viewport);
    expect(result.y).toBe(2.64);
    expect(result.expression).toBe("y = x² - 5x + 6");
    expect(result.outsideWindow).toBe(false);
    expect(result.speech).toBe(
      "y = x² - 5x + 6. At x equals 4.2, y equals 2.64; the point is quadrant I.",
    );
    expect(result.readout).toBe("y = x² - 5x + 6 at x = 4.2: y = 2.64 · quadrant I");
  });

  it("names an axis or the origin instead of inventing a quadrant", () => {
    expect(probeQuadratic(demo, 3).speech).toBe(
      "y = x² - 5x + 6. At x equals 3, y equals 0; the point is on the x-axis, right of the origin. This is the right root.",
    );
    expect(probeQuadratic(demo, 0).speech).toBe(
      "y = x² - 5x + 6. At x equals 0, y equals 6; the point is on the y-axis, above the origin. This is the y intercept.",
    );
    expect(probeQuadratic({ a: -1, b: 0, c: 0 }, -3).speech).toBe(
      "y = -x². At x equals -3, y equals -9; the point is quadrant III.",
    );
  });

  it("says when the point falls outside the drawn window", () => {
    const viewport = { xMin: -2, xMax: 7, yMin: -1, yMax: 8 };
    // f(6) = 12, above the window; f(4) = 2, inside it.
    const outside = probeQuadratic(demo, 6, viewport);
    expect(outside.outsideWindow).toBe(true);
    expect(outside.speech).toBe(
      "y = x² - 5x + 6. At x equals 6, y equals 12; the point is quadrant I." +
        " The point is outside the drawn window from x equals -2 to x equals 7, so it was not plotted.",
    );
    expect(outside.readout).toBe(
      "y = x² - 5x + 6 at x = 6: y = 12 · quadrant I · outside the drawn window",
    );
    expect(probeQuadratic(demo, 4, viewport).outsideWindow).toBe(false);
    // No viewport supplied: nothing is claimed about plotting.
    expect(probeQuadratic(demo, 6).outsideWindow).toBe(false);
    expect(probeQuadratic(demo, 6).speech).not.toContain("outside the drawn window");
  });

  it("cleans binary noise and negative zero without hiding the value", () => {
    expect(cleanFloat(0.1 * 0.1 * 100)).toBe(1);
    expect(cleanFloat(-0)).toBe(0);
    expect(cleanFloat(Number.NaN)).toBeNaN();
    // 0.29 - 0.27 is 0.020000000000000004 in binary; the author typed 0.2.
    expect(probeQuadratic({ a: 1, b: -1, c: 0.2 }, 0.29 - 0.27).y).toBe(
      cleanFloat(evaluateQuadratic({ a: 1, b: -1, c: 0.2 }, 0.29 - 0.27)),
    );
    expect(probeQuadratic({ a: 1, b: 1, c: 0 }, 0.1).speech).toContain("y equals 0.11");
  });

  it("keeps the two fixed refusals distinct and actionable", () => {
    expect(PROBE_EMPTY).toContain("empty");
    expect(PROBE_PIECEWISE).toContain("Press T");
    expect(PROBE_EMPTY).not.toBe(PROBE_PIECEWISE);
  });
});
