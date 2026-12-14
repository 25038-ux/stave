import { vertexOf } from "./graph";
import type { QuadraticCoefficients } from "./graph";
import { cleanFloat, parseDecimalValue } from "./evaluate";
import { formatQuadratic, showValue, speakValue } from "./view";

/**
 * Pass 206 — reading the curve backwards.
 *
 * `probeQuadratic` answers "what is y at this x". The task that sent a student
 * to the plot in the first place is usually the other direction: "solve
 * f(x) = 3" — where does the curve reach this height? A sighted reader draws a
 * horizontal line and looks at the crossings; nothing in the speech channel
 * could produce those x values, although the same coefficients are already in
 * hand for the exact table and the sweep.
 *
 * This is arithmetic on the authored quadratic, not a new model: for
 * a x² + b x + (c - h) = 0 the two crossings are the ordinary quadratic
 * formula, a tangent is one crossing at the turning point, and a height below
 * the lowest point (or above the highest) has none. Every answer names the
 * curve it describes so the demo fallback can never be mistaken for the
 * author's equation. DOM-free, so the wording is unit tested exactly.
 */

export type HeightParse =
  | { ok: true; height: number }
  | { ok: false; message: string };

/** Says what is wrong with a typed height without echoing a long paste back. */
export function parseHeight(raw: string): HeightParse {
  const parsed = parseDecimalValue(raw, "y");
  return parsed.ok ? { ok: true, height: parsed.value } : parsed;
}

export type HeightKind = "two" | "tangent" | "linear" | "everywhere" | "none";

export type HeightSolution = {
  height: number;
  /** Crossings in left-to-right order; empty when the height is never reached. */
  xs: number[];
  kind: HeightKind;
  /** The curve that was solved, e.g. "y = x² - 5x + 6" (no "y =" prefix rule). */
  expression: string;
  /** Full sentence for the live region, mirror and speech channel. */
  speech: string;
  /** Compact visible line under the height field. */
  readout: string;
};

/** Relative slack for a discriminant that is zero up to float noise. */
const DISCRIMINANT_EPSILON = 1e-12;

/** True when the height field can describe this curve at all. */
export function heightIsAnswerable(coeffs: QuadraticCoefficients): boolean {
  return [coeffs.a, coeffs.b, coeffs.c].every(Number.isFinite);
}

export const HEIGHT_EMPTY =
  "The equation is empty, so there is no curve to solve. Add terms and try again.";

/** The piecewise example has no single formula, so x at a height is undefined. */
export const HEIGHT_PIECEWISE =
  "The piecewise example has no single formula, so it has no single x for a height. Press T to read the exact branch values instead.";

function turningPhrase(coeffs: QuadraticCoefficients): string {
  const vertex = vertexOf(coeffs);
  const name = coeffs.a > 0 ? "lowest" : "highest";
  return `Its ${name} point is y equals ${speakValue(vertex.y)} at x equals ${speakValue(
    vertex.x,
  )}.`;
}

function turningReadout(coeffs: QuadraticCoefficients): string {
  const vertex = vertexOf(coeffs);
  const name = coeffs.a > 0 ? "lowest" : "highest";
  return `${name} y = ${showValue(vertex.y)} at x = ${showValue(vertex.x)}`;
}

/**
 * Every x where the plotted curve reaches `height`, in left-to-right order.
 * A height the curve never reaches still answers, with the turning point that
 * explains why — the same honesty the probe applies to points off the plot.
 */
export function solveForHeight(
  coeffs: QuadraticCoefficients,
  height: number,
): HeightSolution {
  const expression = formatQuadratic(coeffs);
  const y = speakValue(height);
  const shown = showValue(height);

  if (!heightIsAnswerable(coeffs) || !Number.isFinite(height)) {
    const speech = `${expression}. This curve cannot be read as a quadratic, so a height has no x.`;
    return {
      height,
      xs: [],
      kind: "none",
      expression,
      speech,
      readout: `${expression} · cannot be read as a quadratic`,
    };
  }

  if (coeffs.a === 0) {
    if (coeffs.b === 0) {
      if (coeffs.c === height) {
        const speech = `${expression}. Every x is at height ${y}, because the curve is the horizontal line y equals ${y}.`;
        return {
          height,
          xs: [],
          kind: "everywhere",
          expression,
          speech,
          readout: `${expression} · every x is at y = ${shown}`,
        };
      }
      const speech = `${expression}. The curve stays at y equals ${speakValue(
        coeffs.c,
      )}, so it never reaches height ${y}.`;
      return {
        height,
        xs: [],
        kind: "none",
        expression,
        speech,
        readout: `${expression} · y = ${y} is never reached · stays at y = ${showValue(
          coeffs.c,
        )}`,
      };
    }
    const x = cleanFloat((height - coeffs.c) / coeffs.b);
    const speech = `${expression}. Height ${y} is reached once, at x equals ${speakValue(
      x,
    )}.`;
    return {
      height,
      xs: [x],
      kind: "linear",
      expression,
      speech,
      readout: `${expression} · y = ${shown} at x = ${showValue(x)}`,
    };
  }

  const discriminant = coeffs.b * coeffs.b - 4 * coeffs.a * (coeffs.c - height);
  const scale = Math.max(
    1,
    Math.abs(coeffs.b * coeffs.b),
    Math.abs(4 * coeffs.a * (coeffs.c - height)),
  );
  if (Math.abs(discriminant) <= DISCRIMINANT_EPSILON * scale) {
    // A tangent touches at the turning point, so there is exactly one x.
    const x = cleanFloat(-coeffs.b / (2 * coeffs.a));
    const speech = `${expression}. Height ${y} is reached at exactly one x, x equals ${speakValue(
      x,
    )}.`;
    return {
      height,
      xs: [x],
      kind: "tangent",
      expression,
      speech,
      readout: `${expression} · y = ${shown} at x = ${showValue(x)} (turning point)`,
    };
  }
  if (discriminant < 0) {
    const speech = `${expression}. The curve never reaches height ${y}. ${turningPhrase(
      coeffs,
    )}`;
    return {
      height,
      xs: [],
      kind: "none",
      expression,
      speech,
      readout: `${expression} · y = ${y} is never reached · ${turningReadout(coeffs)}`,
    };
  }
  const root = Math.sqrt(discriminant);
  const first = (-coeffs.b - root) / (2 * coeffs.a);
  const second = (-coeffs.b + root) / (2 * coeffs.a);
  // 2a can be negative, so sort on x: the answer is read left to right like
  // the exact table, not in formula order.
  const xs = [cleanFloat(Math.min(first, second)), cleanFloat(Math.max(first, second))];
  const speech = `${expression}. Height ${y} is reached at x equals ${speakValue(
    xs[0],
  )} and x equals ${speakValue(xs[1])}.`;
  return {
    height,
    xs,
    kind: "two",
    expression,
    speech,
    readout: `${expression} · y = ${shown} at x = ${showValue(xs[0])} and x = ${showValue(
      xs[1],
    )}`,
  };
}

/** What the empty field says instead of an answer. */
export const HEIGHT_HINT = "Enter a y to hear every x where this curve reaches it.";
