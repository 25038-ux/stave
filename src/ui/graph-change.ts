import type { QuadraticCoefficients } from "./graph";
import { coordinateRows } from "./graph";
import { speakValue } from "./summary";
import { formatQuadratic } from "./view";

/**
 * Pass 47 (feature discovery, reviewed F021-2): what moved after an edit.
 *
 * The instrument answered "what is at this point" ([ / ], S), "what does the
 * curve do overall" (G) and "what is in the table" (T) — but nothing answered
 * the question a sighted author gets for free by watching the picture: *what
 * changed*. The demo script says "watch the graph move"; a blind author could
 * only re-ask for the whole shape and remember the previous answer.
 *
 * This module diffs two coefficient sets through the same exact coordinate rows
 * the accessible table already renders, so the spoken change can never name a
 * landmark the table does not have. Numbers are spoken with the rounded,
 * self-flagging forms from `summary.ts` (the table keeps the exact values), so
 * the sentence never implies more precision than it has.
 *
 * DOM-free and pure, so the wording is unit tested without a browser.
 */

export type GraphChange = {
  /** False when nothing about the drawn curve changed (or nothing is comparable). */
  changed: boolean;
  /** One complete spoken sentence. */
  speech: string;
};

type Row = { x: number; y: number };

function rowsByLabel(coeffs: QuadraticCoefficients): Map<string, Row> {
  const rows = new Map<string, Row>();
  for (const row of coordinateRows(coeffs)) rows.set(row.label, { x: row.x, y: row.y });
  return rows;
}

function moveSentence(label: string, before: Row, after: Row): string {
  if (before.x === after.x) {
    return `${label} stayed at x = ${speakValue(before.x)} and moved from y = ${speakValue(
      before.y,
    )} to y = ${speakValue(after.y)}.`;
  }
  if (before.y === after.y) {
    return `${label} stayed at y = ${speakValue(before.y)} and moved from x = ${speakValue(
      before.x,
    )} to x = ${speakValue(after.x)}.`;
  }
  return `${label} moved from x = ${speakValue(before.x)}, y = ${speakValue(before.y)} to x = ${speakValue(
    after.x,
  )}, y = ${speakValue(after.y)}.`;
}

/** Compares two quadratic coefficient sets; never invents a landmark. */
export function describeGraphChange(
  previous: QuadraticCoefficients,
  next: QuadraticCoefficients,
): GraphChange {
  // `readQuadraticFromTree` falls back to the demo when a is 0, so this guard is
  // defensive: a straight line has no vertex or root pair, and the row maths
  // would divide by zero rather than describe one.
  if (previous.a === 0 || next.a === 0) {
    return {
      changed: false,
      speech: "The drawn curve is not a quadratic, so there is no vertex or root pair to compare.",
    };
  }

  const before = rowsByLabel(previous);
  const after = rowsByLabel(next);

  const removed = [...before.keys()].filter((label) => !after.has(label));
  const added = [...after.keys()].filter((label) => !before.has(label));
  const parts: string[] = [];

  // Losing both roots is the change that matters most (the curve no longer
  // crosses the x-axis), and it reads better as one clause than as two.
  const rootsGone =
    removed.length === 2 && removed.includes("Left root") && removed.includes("Right root");
  if (rootsGone) {
    parts.push("The left and right roots are gone; the curve no longer crosses the x-axis.");
  } else {
    for (const label of removed) parts.push(`The ${label.toLowerCase()} is no longer a named point.`);
  }

  for (const label of added) {
    const row = after.get(label) as Row;
    parts.push(`${label} now appears at x = ${speakValue(row.x)}, y = ${speakValue(row.y)}.`);
  }

  for (const [label, row] of after) {
    const old = before.get(label);
    if (!old) continue;
    if (old.x === row.x && old.y === row.y) continue;
    parts.push(moveSentence(label, old, row));
  }

  if (parts.length === 0) {
    return {
      changed: false,
      speech: `The graph did not change: ${formatQuadratic(next)} is the same curve, so no named point moved.`,
    };
  }
  return {
    changed: true,
    speech: `Graph changed: ${formatQuadratic(next)}. ${parts.join(" ")}`,
  };
}

export type GraphChangeReading = {
  kind: "started" | "unchanged" | "changed";
  speech: string;
};

/**
 * Remembers the curve the author last heard about, so D can answer "what moved
 * since I last checked" across several edits rather than only the last one.
 * `reset(null)` marks a document the author has not been told about yet (empty,
 * freshly reset, or piecewise), and the next reading explains the command
 * instead of inventing a comparison against a curve they never heard.
 */
export class GraphChangeWatch {
  private baseline: QuadraticCoefficients | null;
  private readOnce = false;

  constructor(initial: QuadraticCoefficients | null = null) {
    this.baseline = initial ? { ...initial } : null;
  }

  /** Starts watching from `coeffs`, or from nothing when null. */
  reset(coeffs: QuadraticCoefficients | null): void {
    this.baseline = coeffs ? { ...coeffs } : null;
  }

  /** Compares with the baseline, then moves the baseline to `next`. */
  read(next: QuadraticCoefficients): GraphChangeReading {
    const baseline = this.baseline;
    this.baseline = { ...next };
    if (!baseline) {
      return {
        kind: "started",
        speech: `Watching the graph from here: ${formatQuadratic(
          next,
        )}. Edit a coefficient, then press D to hear which named points moved.`,
      };
    }
    const change = describeGraphChange(baseline, next);
    if (change.changed) return { kind: "changed", speech: change.speech };
    // First press on an untouched document: the reading is honest ("nothing
    // moved") but must also teach the command, or a new author learns nothing
    // from it. Later unchanged presses stay short.
    const speech = this.readOnce
      ? change.speech
      : `${change.speech} Edit a coefficient, then press D again to hear which named points moved.`;
    this.readOnce = true;
    return { kind: "unchanged", speech };
  }
}
