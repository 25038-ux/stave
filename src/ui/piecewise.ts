import { coordinateSpeech } from "../core/sonify";
import { gridValue } from "./graph";
import type { CoordinateRow, GraphPoint } from "./graph";
import { formatExact, viewportFor } from "./view";
import type { CoordinateTableRow, Size, Viewport } from "./view";

/**
 * Piecewise fallback (acceptance A7).
 *
 * Piecewise and precise-coordinate functions are the documented sonification
 * failure mode: one left-to-right sweep implies a single continuous mapping, so
 * a branch jump would be heard as a slope that does not exist. The build spec
 * makes the fallback mandatory rather than optional. This module therefore
 * refuses to sonify a piecewise document and supplies exact, unrounded values
 * through speech and the coordinate table instead. Pure and DOM-free.
 */

export type PiecewiseBranch = {
  id: string;
  /** Spoken condition, e.g. "x less than 0". */
  condition: string;
  /** Printed condition used in table labels, e.g. "x < 0". */
  notation: string;
  xMin: number;
  xMax: number;
  includesMin: boolean;
  includesMax: boolean;
  evaluate: (x: number) => number;
};

export type PiecewiseSpec = {
  name: string;
  expression: string;
  branches: PiecewiseBranch[];
};

export type PiecewiseBreakpoint = {
  x: number;
  /** Value approached from the branch on the left, including an open end. */
  left: number;
  /** Value taken from the branch on the right. */
  right: number;
  continuous: boolean;
  /** True when the left branch excludes this x, so `left` is a limit, not a value. */
  open: boolean;
};

export type PiecewiseSamples = {
  segments: GraphPoint[][];
  points: GraphPoint[];
  breakpoints: PiecewiseBreakpoint[];
  window: { xMin: number; xMax: number };
};

export type PiecewiseFallback = {
  mode: "fallback";
  reason: string;
  speech: string;
  rows: CoordinateTableRow[];
  /** Always empty: the fallback replaces the sweep rather than approximating it. */
  tones: never[];
};

export type PiecewiseGraphModel = {
  expression: string;
  points: GraphPoint[];
  segments: GraphPoint[][];
  coordinateRows: CoordinateRow[];
  /** One entry per interior branch seam, with the one-sided values. */
  breakpoints: PiecewiseBreakpoint[];
  viewport: Viewport;
  size: Size;
  description: string;
};

/** Demo document: continuous at 0, a jump at 2. */
export const PIECEWISE_DEMO: PiecewiseSpec = {
  name: "f",
  expression: "f(x) = -x when x < 0; x² when 0 ≤ x < 2; 6 when x ≥ 2",
  branches: [
    {
      id: "branch-1",
      condition: "x less than 0",
      notation: "x < 0",
      xMin: -2,
      xMax: 0,
      includesMin: true,
      includesMax: false,
      evaluate: (x: number) => -x,
    },
    {
      id: "branch-2",
      condition: "x at least 0 and less than 2",
      notation: "0 ≤ x < 2",
      xMin: 0,
      xMax: 2,
      includesMin: true,
      includesMax: false,
      evaluate: (x: number) => x * x,
    },
    {
      id: "branch-3",
      condition: "x at least 2",
      notation: "x ≥ 2",
      xMin: 2,
      xMax: 4,
      includesMin: true,
      includesMax: true,
      evaluate: () => 6,
    },
  ],
};

/** Negative zero prints as "-0"; the tree and speech use plain zero. */
export function cleanZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

/** Evenly spaced samples per branch. Segments stay separate so nothing bridges a jump. */
export function samplePiecewise(
  spec: PiecewiseSpec,
  options: { perBranch?: number } = {},
): PiecewiseSamples {
  const perBranch = Math.max(2, Math.floor(options.perBranch ?? 21));
  const segments: GraphPoint[][] = spec.branches.map((branch) => {
    const points: GraphPoint[] = [];
    for (let index = 0; index < perBranch; index += 1) {
      const t = index / (perBranch - 1);
      // The same twelve-significant-digit rule as the quadratic grid: the lerp
      // accumulates binary noise (x² at 0.05 is 0.0025000000000000005) and the
      // S key and the scrub readout speak these numbers verbatim. y is
      // evaluated at the cleaned x, so the spoken pair can never disagree.
      const x = cleanZero(gridValue(branch.xMin + (branch.xMax - branch.xMin) * t));
      const y = branch.evaluate(x);
      points.push({ x, y: Number.isFinite(y) ? cleanZero(gridValue(y)) : 0 });
    }
    return points;
  });

  const breakpoints: PiecewiseBreakpoint[] = [];
  for (let index = 0; index < spec.branches.length - 1; index += 1) {
    const leftBranch = spec.branches[index];
    const rightBranch = spec.branches[index + 1];
    const x = leftBranch.xMax;
    if (x !== rightBranch.xMin) continue;
    // Cleaned the same way as the samples, so the seam comparison above and
    // openEndNote below still match the last sample of each branch.
    const left = cleanZero(gridValue(leftBranch.evaluate(x)));
    const right = cleanZero(gridValue(rightBranch.evaluate(x)));
    breakpoints.push({
      x: cleanZero(x),
      left,
      right,
      continuous: left === right,
      // The sample grid ends each branch at its window end, so a branch that
      // excludes that end contributes a limit sample, not a value sample.
      open: leftBranch.includesMax === false,
    });
  }

  const xs = spec.branches.flatMap((branch) => [branch.xMin, branch.xMax]);
  return {
    segments,
    points: segments.flat(),
    breakpoints,
    window: { xMin: Math.min(...xs), xMax: Math.max(...xs) },
  };
}

function branchLabel(index: number, branch: PiecewiseBranch): string {
  return `Branch ${index + 1}, ${branch.notation}`;
}

/**
 * Exact rows: every branch start and end, so an open end appears twice with
 * different values. Values are never rounded and never sampled approximately.
 */
export function piecewiseCoordinateRows(spec: PiecewiseSpec): CoordinateRow[] {
  const rows: CoordinateRow[] = [];
  spec.branches.forEach((branch, index) => {
    const isFirst = index === 0;
    const isLast = index === spec.branches.length - 1;
    rows.push(
      labelled(
        `${branchLabel(index, branch)}: ${isFirst ? "window start" : `value at x = ${formatExact(branch.xMin)}`}`,
        branch.xMin,
        branch.evaluate(branch.xMin),
      ),
    );
    rows.push(
      labelled(
        `${branchLabel(index, branch)}: ${
          isLast ? "window end" : `limit as x approaches ${formatExact(branch.xMax)}`
        }`,
        branch.xMax,
        branch.evaluate(branch.xMax),
      ),
    );
  });
  return rows;
}

function labelled(label: string, x: number, y: number): CoordinateRow {
  // -0 and 0 are the same value but different table cells; the module already
  // speaks plain zero, so the stored rows use it too and match the samples.
  const cleanX = cleanZero(x);
  const cleanY = cleanZero(y);
  const exactX = formatExact(cleanX);
  const exactY = formatExact(cleanY);
  return { label, x: cleanX, y: cleanY, speech: `${label}: x equals ${exactX}, y equals ${exactY}` };
}

/** Table rows for the shared coordinate table body. */
export function piecewiseTableRows(spec: PiecewiseSpec): CoordinateTableRow[] {
  return piecewiseCoordinateRows(spec).map((row, index) => ({
    id: `piecewise-${index + 1}`,
    label: row.label,
    x: formatExact(row.x),
    y: formatExact(row.y),
    speech: row.speech,
  }));
}

function breakpointSentence(entry: PiecewiseBreakpoint): string {
  const x = formatExact(entry.x);
  if (entry.continuous) {
    return `At x equals ${x} both branches meet at ${formatExact(entry.left)}.`;
  }
  const jump = formatExact(entry.right - entry.left);
  return `At x equals ${x} the left branch approaches ${formatExact(
    entry.left,
  )} and the right branch is ${formatExact(entry.right)}, a jump of ${jump}.`;
}

/**
 * Qualifies a scrubbed sample that landed on an open branch end.
 *
 * The sample grid runs each branch to its window end, so the last sample of a
 * branch that excludes that end is the one-sided *limit*. Left unqualified the
 * marker reports "x equals 2, y equals 4" for a function whose value at 2 is 6,
 * which is the one thing the fallback must never do: state a false exact value.
 * Interior samples and closed ends stay silent.
 */
export function openEndNote(
  breakpoints: PiecewiseBreakpoint[],
  point: GraphPoint,
): string {
  const x = cleanZero(point.x);
  const y = cleanZero(point.y);
  const entry = breakpoints.find(
    (candidate) => candidate.open && !candidate.continuous && candidate.x === x && candidate.left === y,
  );
  if (!entry) return "";
  return `That sample is the open end of the branch on the left: it approaches ${formatExact(
    entry.left,
  )} without reaching it, and the function's value at x equals ${formatExact(
    entry.x,
  )} is ${formatExact(entry.right)}.`;
}

/**
 * Spoken refusal for the Vertex cue button while the piecewise example is on
 * screen. The cue is a rising "minimum" earcon compiled from quadratic
 * coefficients, so in piecewise mode it would name a vertex the drawing does
 * not have and sound a tone the panel calls withheld.
 */
export const PIECEWISE_VERTEX_REFUSAL =
  "The piecewise example has no single quadratic vertex, so there is no vertex cue. Press T for its exact branch values.";

/** The mandatory fallback: withhold the sweep, speak exact structure instead. */
export function piecewiseFallback(spec: PiecewiseSpec = PIECEWISE_DEMO): PiecewiseFallback {
  const sampled = samplePiecewise(spec, { perBranch: 2 });
  const sentences = sampled.breakpoints.map(breakpointSentence).join(" ");
  const speech = [
    `Piecewise function ${spec.name} of x.`,
    "Sonification is withheld: one left-to-right sweep would imply values between branches that the function does not have.",
    "Exact values follow.",
    sentences,
    "Always exact and never rounded.",
    "Press T for the exact coordinate table.",
  ]
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return {
    mode: "fallback",
    reason:
      "Piecewise function: a single left-to-right sweep would imply values the function does not have, so the sweep is withheld in favour of exact speech and the table.",
    speech,
    rows: piecewiseTableRows(spec),
    tones: [],
  };
}

/** Graph model for a piecewise document: separate segments, exact rows, no tones. */
export function piecewiseGraphModel(
  spec: PiecewiseSpec = PIECEWISE_DEMO,
  size: Size = { width: 600, height: 340, padding: 30 },
): PiecewiseGraphModel {
  const sampled = samplePiecewise(spec, { perBranch: 41 });
  const rows = piecewiseCoordinateRows(spec);
  const viewport = viewportFor([
    ...sampled.points,
    ...rows.map((row) => ({ x: row.x, y: row.y })),
  ]);
  const description = [
    spec.expression,
    rows.map((row) => row.speech).join(". "),
    "Sonification is withheld for piecewise functions; the coordinate table and the exact-coordinate key repeat every value exactly.",
  ].join(". ");
  return {
    expression: spec.expression,
    points: sampled.points,
    segments: sampled.segments,
    coordinateRows: rows,
    breakpoints: sampled.breakpoints,
    viewport,
    size,
    description,
  };
}

/** Exact speech for one scrubbed sample, used by the S key and the slider. */
export function piecewisePointSpeech(point: GraphPoint, index: number, total: number): string {
  return `Selected graph point ${index + 1} of ${total}. ${coordinateSpeech(point)}.`;
}
