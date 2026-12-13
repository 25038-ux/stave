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

/**
 * Pass 170 (feature discovery, reviewed F095-1 and F094-1): where the selected
 * point sits *inside* the curve's shape.
 *
 * Measured before this change: the per-point read-out said "x equals 4, y
 * equals 2, quadrant I". The quadrant is geometry of the picture frame, not of
 * the curve: it cannot tell a reader whether they are on the way up or the way
 * down, or whether they have passed the roots. A sighted reader gets both from
 * the drawn line; a blind reader had no sentence for either, even though the
 * whole-shape summary (G) and the monotonic intervals (pass 164) already hold
 * the same two facts. This helper states them for one point, in the same
 * wording family, so pressing the point read-out answers "where am I on this
 * curve" as well as "what are my coordinates".
 *
 * F095-1 proposed binding pointer movement to audio tones; that is a different
 * channel for the same fact and adds auditory fatigue, so the fact is verbal
 * here instead. F094-1's whole-graph summary already ships as G and is not
 * duplicated: this is one point, not the shape.
 *
 * The sign of y is deliberately absent. For two real roots it follows from the
 * root relation, and without real roots the whole-shape summary already states it, so
 * repeating it would be the verbosity F095-2 complains about.
 */
export type PointStructure = {
  /** Spoken and visible sentence about this point. */
  speech: string;
  /** Compact visible fragment for the read-out line. */
  readout: string;
};

/**
 * Half of the three decimals `speakValue` prints. Two coordinates that read the
 * same are the same point to the reader, so the structural claim and the spoken
 * coordinates agree by construction instead of by float luck.
 */
const SAME_SPOT = 0.0005;

export function pointStructure(
  coeffs: QuadraticCoefficients,
  point: { x: number; y: number },
): PointStructure | null {
  if (!Number.isFinite(coeffs.a) || !Number.isFinite(coeffs.b) || !Number.isFinite(coeffs.c)) {
    return null;
  }
  // A straight line has no turning point, so "falling side" would be a claim
  // the curve does not support. The whole-shape summary already says so.
  if (coeffs.a === 0) return null;
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  const vertex = vertexOf(coeffs);
  if (!Number.isFinite(vertex.x)) return null;

  const near = (value: number): boolean => Math.abs(point.x - value) <= SAME_SPOT;
  let side: string;
  if (near(vertex.x)) side = "at the turning point";
  else if (point.x < vertex.x) side = coeffs.a > 0 ? "on the falling side" : "on the rising side";
  else side = coeffs.a > 0 ? "on the rising side" : "on the falling side";

  const roots = rootsOf(coeffs);
  let relation = "";
  if (roots.length === 2) {
    if (near(roots[0])) relation = "at the left root";
    else if (near(roots[1])) relation = "at the right root";
    else if (point.x < roots[0]) relation = "left of both roots";
    else if (point.x > roots[1]) relation = "right of both roots";
    else relation = "between the roots";
  } else if (roots.length === 1) {
    if (near(roots[0])) relation = "at the only root";
    else relation = point.x < roots[0] ? "left of the root" : "right of the root";
  }

  const parts = relation ? [side, relation] : [side];
  const sentence = parts.join(", ");
  return {
    speech: `${sentence[0].toUpperCase()}${sentence.slice(1)}.`,
    readout: sentence,
  };
}
