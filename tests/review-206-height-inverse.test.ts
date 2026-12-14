/**
 * Pass 206 — reading the curve backwards.
 *
 * The probe answers "what is y at this x". The question that actually sends a
 * student to the plot is the inverse one: "solve f(x) = 3", i.e. at which x
 * does the curve reach that height? Before this pass nothing could answer it:
 * the coordinate table samples every 0.1 and the sweep plays y values, so a
 * blind reader had to guess where the sign of (y - h) flips.
 *
 * These tests pin the arithmetic and the wording, plus the shell wiring that
 * makes the answer reachable from the equation with one key.
 */

// Vitest 4 stubs CSS imports, so the stylesheet is read from disk; node:fs is
// untyped in this project because the shared tsconfig lists only vitest globals.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import main from "../src/main.ts?raw";
import { helpRows } from "../src/ui/describe";
import { QUADRATIC_DEMO, evaluateQuadratic } from "../src/ui/graph";
import { shortcutForEvent } from "../src/ui/keys";
import {
  HEIGHT_EMPTY,
  HEIGHT_HINT,
  HEIGHT_PIECEWISE,
  heightIsAnswerable,
  parseHeight,
  solveForHeight,
} from "../src/ui/inverse";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

const demo = QUADRATIC_DEMO.coefficients;

describe("pass 206: parseHeight shares the probe's decimal rules on the y axis", () => {
  it("accepts the same shapes of typed number as Value at x", () => {
    expect(parseHeight("3")).toEqual({ ok: true, height: 3 });
    expect(parseHeight(" -1.5 ")).toEqual({ ok: true, height: -1.5 });
    expect(parseHeight(".5")).toEqual({ ok: true, height: 0.5 });
    expect(parseHeight("3.")).toEqual({ ok: true, height: 3 });
    const negativeZero = parseHeight("-0");
    expect(negativeZero.ok && Object.is(negativeZero.height, 0)).toBe(true);
  });

  it("names the y axis, so a refusal cannot be mistaken for an x refusal", () => {
    const empty = parseHeight("   ");
    expect(empty).toEqual({ ok: false, message: "Enter a number for y, for example 2.5." });
    const word = parseHeight("x");
    expect(word.ok).toBe(false);
    if (!word.ok) expect(word.message).toContain("decimal");
    const huge = parseHeight("1000001");
    expect(huge.ok).toBe(false);
    if (!huge.ok) expect(huge.message).toContain("y");
  });
});

describe("pass 206: x at a height", () => {
  it("answers with both crossings of the demo curve, left to right", () => {
    // y = x² - 5x + 6 crosses y = 0 at exactly 2 and 3.
    const solved = solveForHeight(demo, 0);
    expect(solved.kind).toBe("two");
    expect(solved.xs).toEqual([2, 3]);
    expect(solved.expression).toBe("y = x² - 5x + 6");
    expect(solved.speech).toContain("x equals 2");
    expect(solved.speech).toContain("x equals 3");
    expect(solved.readout).toContain("x = 2 and x = 3");
  });

  it("sorts crossings for a downward parabola, where the formula order is reversed", () => {
    // y = -x² + 4x reaches y = 1 at 2 - √3 and 2 + √3. With a < 0 the two
    // quadratic-formula branches come out in the opposite order, so a reader
    // walking the answer would start on the right-hand crossing.
    const solved = solveForHeight({ a: -1, b: 4, c: 0 }, 1);
    expect(solved.kind).toBe("two");
    expect(solved.xs[0]).toBeLessThan(solved.xs[1]);
    expect(solved.xs[0]).toBeCloseTo(0.268, 3);
    expect(solved.xs[1]).toBeCloseTo(3.732, 3);
  });

  it("reports one x at the turning point instead of two equal ones", () => {
    const solved = solveForHeight({ a: 1, b: 0, c: 0 }, 0);
    expect(solved.kind).toBe("tangent");
    expect(solved.xs).toEqual([0]);
    expect(solved.speech).toContain("exactly one x");
    expect(solved.readout).toContain("turning point");
  });

  it("absorbs floating-point noise in the discriminant so a tangent stays one x", () => {
    // (0.1x)² has its vertex at 0; a height of 0 is a tangent that binary
    // arithmetic can push to a tiny negative discriminant.
    const solved = solveForHeight({ a: 0.1, b: 0, c: 0 }, 0);
    expect(solved.kind).toBe("tangent");
    expect(solved.xs).toEqual([0]);
  });

  it("says which turning point puts an unreachable height out of reach", () => {
    const solved = solveForHeight({ a: 1, b: 0, c: 0 }, -1);
    expect(solved.kind).toBe("none");
    expect(solved.xs).toEqual([]);
    expect(solved.speech).toContain("never reaches height -1");
    expect(solved.speech).toContain("lowest point is y equals 0 at x equals 0");
    expect(solved.readout).toContain("never reached");
    const high = solveForHeight({ a: -1, b: 0, c: 0 }, 2);
    expect(high.kind).toBe("none");
    expect(high.speech).toContain("highest point");
  });

  it("answers a straight line once and a horizontal line everywhere or nowhere", () => {
    const linear = solveForHeight({ a: 0, b: 2, c: 1 }, 5);
    expect(linear.kind).toBe("linear");
    expect(linear.xs).toEqual([2]);
    expect(linear.speech).toContain("reached once, at x equals 2");

    const flat = solveForHeight({ a: 0, b: 0, c: 3 }, 3);
    expect(flat.kind).toBe("everywhere");
    expect(flat.speech).toContain("Every x is at height 3");

    const never = solveForHeight({ a: 0, b: 0, c: 3 }, 4);
    expect(never.kind).toBe("none");
    expect(never.speech).toContain("stays at y equals 3");
  });

  it("refuses to invent an x when the coefficients or the height are unusable", () => {
    expect(heightIsAnswerable({ a: 1, b: 0, c: 0 })).toBe(true);
    expect(heightIsAnswerable({ a: Number.NaN, b: 0, c: 0 })).toBe(false);
    const bad = solveForHeight({ a: Number.POSITIVE_INFINITY, b: 0, c: 0 }, 1);
    expect(bad.xs).toEqual([]);
    expect(bad.speech).toContain("cannot be read as a quadratic");
    const infiniteHeight = solveForHeight(demo, Number.NaN);
    expect(infiniteHeight.xs).toEqual([]);
  });

  it("keeps the answer rounded the same way the table and probe are", () => {
    // y = x² reaches 2 at ±√2: twelve significant digits, not fifteen.
    const solved = solveForHeight({ a: 1, b: 0, c: 0 }, 2);
    expect(solved.xs).toEqual([-1.41421356237, 1.41421356237]);
    expect(solved.readout).not.toMatch(/1\.4142135623\d{4}/);
  });

  it("always names the curve it solved, so the drawn fallback is not mistaken for the document", () => {
    const solved = solveForHeight(demo, 1);
    expect(solved.speech.startsWith(solved.expression)).toBe(true);
    // Every answer agrees with the forward evaluation it inverts.
    for (const x of solved.xs) {
      expect(evaluateQuadratic(demo, x)).toBeCloseTo(1, 9);
    }
  });
});

describe("pass 206: shell wiring", () => {
  it("places the height field beside the probe, labelled and described", () => {
    expect(html).toContain('id="height-form"');
    expect(html).toContain('id="height-y"');
    expect(html).toContain('id="height-output"');
    expect(html).toMatch(/for="height-y"[^>]*>Value at y</);
    expect(html).toContain('aria-describedby="height-hint"');
    // The answer is announced by the submit handler, not by a live region that
    // would re-read a stale height while the reader is typing.
    expect(html).toMatch(/id="height-output"[^>]*aria-live="off"/);
  });

  it("wires the form through the shared solver and the fallback notice", () => {
    expect(main).toContain('el<HTMLFormElement>("height-form")');
    expect(main).toContain("solveForHeight(");
    expect(main).toContain("parseHeight(");
    const handler = main.slice(
      main.indexOf('heightForm.addEventListener("submit"'),
      main.indexOf('scrub.addEventListener("input"'),
    );
    expect(handler).toContain("event.preventDefault()");
    expect(handler).toContain("HEIGHT_PIECEWISE");
    expect(handler).toContain("HEIGHT_EMPTY");
    expect(handler).toContain("graphFallbackNotice()");
    expect(handler).toContain("announce(");
    expect(handler).toContain('setAttribute("aria-invalid", "true")');
  });

  it("re-solves silently on every render so the readout cannot go stale", () => {
    const render = main.slice(main.indexOf("function render("), main.indexOf("function render(") + 6000);
    expect(render).toContain("refreshHeightReadout()");
    const refresh = main.slice(
      main.indexOf("function refreshHeightReadout("),
      main.indexOf('heightForm.addEventListener("submit"'),
    );
    expect(refresh).toContain("lastHeight = null");
    expect(refresh).toContain("HEIGHT_HINT");
    // An edit must never speak an answer the reader did not ask for.
    expect(refresh).not.toContain("announce(");
  });

  it("reaches the field with Q and documents the key", () => {
    expect(shortcutForEvent({ key: "q" })).toBe("solve-height");
    expect(shortcutForEvent({ key: "Q" })).toBe("solve-height");
    expect(shortcutForEvent({ key: "q", ctrlKey: true })).toBeNull();
    const solveCase = main.slice(
      main.indexOf('case "solve-height":'),
      main.indexOf('case "remove-part":'),
    );
    expect(solveCase).toContain("heightInput.focus(");
    expect(solveCase).toContain("HEIGHT_PROMPT");
    const row = helpRows().find((entry) => entry.keys === "Q");
    expect(row).toBeDefined();
    expect(row?.action).toContain("height");
    expect(row?.action).toContain("left to right");
  });

  it("keeps the copy inside the offline shell with no network primitive", () => {
    for (const text of [HEIGHT_HINT, HEIGHT_EMPTY, HEIGHT_PIECEWISE]) {
      expect(text.length).toBeGreaterThan(20);
      expect(text).not.toMatch(/https?:/);
    }
    expect(css).toContain(".probe-row");
  });
});
