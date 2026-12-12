import type { QuadraticCoefficients } from "./graph";
import { formatQuadratic } from "./view";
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

/** True when `value` survives three-decimal rounding without a measurable loss. */
function exactAt3(value: number): boolean {
  const rounded = Math.round(value * 1000) / 1000;
  return Math.abs(rounded - value) <= 1e-12 * Math.max(1, Math.abs(value));
}

/**
 * Spoken number. Integers stay exact; repeating decimals are rounded to three
 * decimals and prefixed with "about" so the sentence never implies more
 * precision than it has. The exact value is still available from the table.
 */
export function speakValue(value: number): string {
  if (!Number.isFinite(value)) return "undefined";
  if (Object.is(value, -0)) return "0";
  if (Number.isInteger(value)) return String(value);
  if (exactAt3(value)) return String(Math.round(value * 1000) / 1000);
  return `about ${Math.round(value * 1000) / 1000}`;
}

/** Compact visible form; never hides the fact that a value was rounded. */
export function showValue(value: number): string {
  const spoken = speakValue(value);
  return spoken.startsWith("about ") ? `≈${spoken.slice(6)}` : spoken;
}

function rootsOf(coeffs: QuadraticCoefficients): number[] {
  const discriminant = coeffs.b * coeffs.b - 4 * coeffs.a * coeffs.c;
  if (discriminant < 0) return [];
  const root = Math.sqrt(discriminant);
  const left = (-coeffs.b - root) / (2 * coeffs.a);
  const right = (-coeffs.b + root) / (2 * coeffs.a);
  if (left === right) return [left];
  return [Math.min(left, right), Math.max(left, right)];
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

  return {
    speech: `${expression} opens ${opensUp ? "upward" : "downward"}, with a ${turning}. ${rootsSpeech} ${signSpeech}`,
    readout: `${opensUp ? "opens up" : "opens down"} · ${vertexName} (${showValue(vertex.x)}, ${showValue(vertex.y)}) · ${rootReadout} · ${signReadout}`,
    opens: opensUp ? "up" : "down",
    roots,
    vertex,
  };
}
