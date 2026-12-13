import type { QuadraticCoefficients } from "./graph";
import { formatQuadratic, showValue, speakValue } from "./view";
import { vertexOf } from "./graph";

/**
 * Whole-shape summary of a quadratic graph, in one spoken sentence.
 *
 * The exact named points ([ / ], S) and the coordinate table (T) answer
 * "what is at this point"; nothing in the instrument answered "what does the
 * curve do overall" through its own speech channel. The SVG description is not
 * a substitute: it is only reachable through a screen reader's graphics mode,
 * which several combinations do not expose. This module is DOM-free so the
 * wording can be unit tested exactly.
 */
export type GraphSummary = {
  /** Full sentence for the live region, mirror and speech channel. */
  speech: string;
  /** Compact visible read-out under the graph. */
  readout: string;
  opens: "up" | "down" | "neither";
  roots: number[];
  vertex: { x: number; y: number } | null;
};

/**
 * Number wording lives in `view.ts` so the coordinate table and the whole-shape
 * summary cannot drift apart: the same value must read the same way in both.
 */
export { showValue, speakValue };

function rootsOf(coeffs: QuadraticCoefficients): number[] {
  const discriminant = coeffs.b * coeffs.b - 4 * coeffs.a * coeffs.c;
  if (discriminant < 0) return [];
  const root = Math.sqrt(discriminant);
  const left = (-coeffs.b - root) / (2 * coeffs.a);
  const right = (-coeffs.b + root) / (2 * coeffs.a);
  if (left === right) return [left];
  return [Math.min(left, right), Math.max(left, right)];
}

/**
 * Pass 164 (feature discovery, reviewed F092-1): the direction of the curve on
 * each side of its turning point.
 *
 * Measured before this change: the whole-shape summary named the vertex and
 * the sign of y ("negative between the roots"), and the exact table gave every
 * named point, but no sentence anywhere in `src/` said "increasing" or
 * "decreasing". A student asked for the interval on which the function
 * decreases had to derive it from two other facts, and a low-vision reader had
 * only the drawn line. F092-1 proposed hatching the regions; that is extra
 * decoration over a picture the app already draws, while the missing fact is
 * verbal. This pure helper states the two monotonic intervals at the exact
 * vertex x that `vertexOf` already returns, and returns null for a straight
 * line so no claim is invented when a equals 0.
 *
 * The interval is open at the vertex on purpose: at the turning point the curve
 * is neither increasing nor decreasing, so "left of" and "right of" are the
 * honest words. Rounded vertex values use the same `speakValue`/`showValue`
 * wording as the turning point, including the "about"/"≈" flag.
 */
export type MonotonicShape = {
  /** Spoken sentence fragment. */
  speech: string;
  /** Compact visible fragment, in the style of the summary read-out. */
  readout: string;
};

export function monotonicShape(coeffs: QuadraticCoefficients): MonotonicShape | null {
  // A straight line has no turning point, and a non-finite coefficient is not a
  // model of any curve: `a = Infinity, b = 0` still yields a finite vertex x of
  // -0, so checking only the vertex would state a direction for nonsense.
  if (!Number.isFinite(coeffs.a) || !Number.isFinite(coeffs.b) || !Number.isFinite(coeffs.c)) {
    return null;
  }
  if (coeffs.a === 0) return null;
  const vertex = vertexOf(coeffs);
  if (!Number.isFinite(vertex.x)) return null;
  const left = coeffs.a > 0 ? "decreases" : "increases";
  const right = coeffs.a > 0 ? "increases" : "decreases";
  return {
    speech: `The curve ${left} to the left of x equals ${speakValue(
      vertex.x,
    )} and ${right} to the right.`,
    readout: `${left} left of ${showValue(vertex.x)}, ${right} right`,
  };
}

/** Builds the spoken and visible summary for a quadratic. Pure. */
export function summarizeQuadratic(coeffs: QuadraticCoefficients): GraphSummary {
  const expression = formatQuadratic(coeffs);
  if (coeffs.a === 0) {
    return {
      speech: `${expression} is not a quadratic because a equals 0, so its graph is a straight line.`,
      readout: `${expression} · not a quadratic (a = 0) · straight line`,
      opens: "neither",
      roots: [],
      vertex: null,
    };
  }

  const opensUp = coeffs.a > 0;
  const vertex = vertexOf(coeffs);
  const roots = rootsOf(coeffs);
  const vertexName = opensUp ? "minimum" : "maximum";
  const turning = `${vertexName} at x equals ${speakValue(vertex.x)}, y equals ${speakValue(vertex.y)}`;

  let rootsSpeech: string;
  let signSpeech: string;
  let signReadout: string;
  if (roots.length === 2) {
    rootsSpeech = `Two real roots, at x equals ${speakValue(roots[0])} and x equals ${speakValue(roots[1])}.`;
    signSpeech = opensUp
      ? "The curve is negative between the roots and positive outside them."
      : "The curve is positive between the roots and negative outside them.";
    signReadout = opensUp
      ? "negative between roots, positive outside"
      : "positive between roots, negative outside";
  } else if (roots.length === 1) {
    rootsSpeech = `One real root, a double root at x equals ${speakValue(roots[0])}, where the curve touches the x-axis.`;
    signSpeech = opensUp
      ? "The curve is positive everywhere except zero at that root."
      : "The curve is negative everywhere except zero at that root.";
    signReadout = `${opensUp ? "positive" : "negative"} except zero at the root`;
  } else {
    rootsSpeech = "No real roots, so the curve never crosses the x-axis.";
    signSpeech = opensUp ? "It is positive for every x." : "It is negative for every x.";
    signReadout = `${opensUp ? "positive" : "negative"} for every x`;
  }

  const rootReadout =
    roots.length === 0
      ? "no real roots"
      : roots.length === 1
        ? `double root ${showValue(roots[0])}`
        : `roots ${showValue(roots[0])}, ${showValue(roots[1])}`;
  const monotonic = monotonicShape(coeffs);

  return {
    speech: `${expression} opens ${opensUp ? "upward" : "downward"}, with a ${turning}. ${rootsSpeech} ${signSpeech}${
      monotonic ? ` ${monotonic.speech}` : ""
    }`,
    readout: `${opensUp ? "opens up" : "opens down"} · ${vertexName} (${showValue(vertex.x)}, ${showValue(vertex.y)}) · ${rootReadout} · ${signReadout}${
      monotonic ? ` · ${monotonic.readout}` : ""
    }`,
    opens: opensUp ? "up" : "down",
    roots,
    vertex,
  };
}
