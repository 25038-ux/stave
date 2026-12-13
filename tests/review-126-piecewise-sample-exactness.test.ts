/**
 * Pass 126: exact coordinates on the piecewise example.
 *
 * Priority check was "test exact coordinate fallback and transitions between
 * piecewise and continuous data". The quadratic sample grid already cleans the
 * binary noise its own lerp accumulates (`gridValue` in src/ui/graph.ts), so
 * `x equals 2.65` is never spoken as `2.6500000000000004`. The piecewise
 * sampler never got the same treatment, and its raw values are spoken and
 * shown verbatim by the S key and the scrub readout (`coordinateSpeech` uses
 * String(), not a formatter). Measured through the shipped module before the
 * fix: sample 2 of the piecewise example read
 *   "x equals 0.05, y equals 0.0025000000000000005"
 * and branch 1 sample 23 read
 *   "x equals -0.8999999999999999, y equals 0.8999999999999999".
 *
 * The fallback's contract is exact values, so the fix removes only that
 * artefact (twelve significant digits, the same rule as the quadratic grid) and
 * evaluates y at the cleaned x, so the spoken pair can never disagree. These are
 * unit checks on the DOM-free model; no AT or human evidence is implied.
 */
import { describe, expect, it } from "vitest";
import { coordinateSpeech } from "../src/core/sonify";
import { sampleQuadratic } from "../src/ui/graph";
import {
  PIECEWISE_DEMO,
  openEndNote,
  piecewiseCoordinateRows,
  piecewiseGraphModel,
  piecewisePointSpeech,
  samplePiecewise,
} from "../src/ui/piecewise";

/**
 * The gridValue rule from src/ui/graph.ts: a sample carries at most twelve
 * significant digits, so re-rounding it is a no-op. A raw binary artefact such
 * as 0.0025000000000000005 fails this; a genuine repeating decimal such as the
 * quadratic grid's 0.0833333333333 passes.
 */
function alreadyClean(value: number): boolean {
  return Number(value.toPrecision(12)) === value;
}

const sampled = samplePiecewise(PIECEWISE_DEMO, { perBranch: 41 });
const model = piecewiseGraphModel(PIECEWISE_DEMO);

describe("review-126: piecewise samples are spoken without float noise", () => {
  it("every sample coordinate is already rounded to twelve significant digits", () => {
    const offenders = sampled.points
      .filter((point) => !alreadyClean(point.x) || !alreadyClean(point.y))
      .map((point) => `${point.x} / ${point.y}`);
    expect(offenders, offenders.join(", ")).toEqual([]);
  });

  it("the second sample of branch 2 speaks x = 0.05 and y = 0.0025", () => {
    // 41 samples per branch, so branch 2 starts at index 41.
    const point = model.points[42];
    expect(point.x).toBe(0.05);
    expect(point.y).toBe(0.0025);
    expect(coordinateSpeech(point)).toBe("x equals 0.05, y equals 0.0025");
  });

  it("a negative-x branch sample keeps its sign and magnitude", () => {
    // Branch 1 is -x on [-2, 0]; sample 23 is the old -0.8999999999999999.
    const point = model.points[22];
    expect(point.x).toBe(-0.9);
    expect(point.y).toBe(0.9);
    expect(piecewisePointSpeech(point, 22, model.points.length)).toBe(
      `Selected graph point 23 of ${model.points.length}. x equals -0.9, y equals 0.9.`,
    );
  });

  it("y is evaluated at the x that is spoken, so the pair cannot disagree", () => {
    sampled.segments.forEach((segment, branchIndex) => {
      const branch = PIECEWISE_DEMO.branches[branchIndex];
      for (const point of segment) {
        // Compared at twelve significant digits, the precision the spoken
        // value carries, so the -0 that `-x` returns at the seam still matches.
        const atSpokenX = Number(branch.evaluate(point.x).toPrecision(12));
        expect(
          point.y === 0 ? 0 : point.y,
          `branch ${branchIndex + 1} at x = ${point.x}`,
        ).toBe(atSpokenX === 0 ? 0 : atSpokenX);
      }
    });
  });
});

describe("review-126: cleaning does not break the one-sided readings", () => {
  it("the open end of branch 2 is still recognised after cleaning", () => {
    const entry = sampled.breakpoints.find((candidate) => candidate.x === 2);
    expect(entry).toMatchObject({ left: 4, right: 6, open: true, continuous: false });
    // The last sample of branch 2 is the open end at x = 2, y = 4 (a limit).
    const openEnd = sampled.segments[1][sampled.segments[1].length - 1];
    expect(openEnd).toEqual({ x: 2, y: 4 });
    expect(openEndNote(sampled.breakpoints, openEnd)).toContain(
      "the function's value at x equals 2 is 6",
    );
  });

  it("the continuous seam at x = 0 still reports a meeting point", () => {
    const entry = sampled.breakpoints.find((candidate) => candidate.x === 0);
    expect(entry).toMatchObject({ left: 0, right: 0, continuous: true });
    const seam = sampled.segments[0][sampled.segments[0].length - 1];
    expect(openEndNote(sampled.breakpoints, seam)).toBe("");
  });

  it("keeps the exact table and the graph inside the branch windows", () => {
    const rows = piecewiseCoordinateRows(PIECEWISE_DEMO);
    expect(rows.map((row) => [row.x, row.y])).toEqual([
      [-2, 2],
      [0, 0],
      [0, 0],
      [2, 4],
      [2, 6],
      [4, 6],
    ]);
    for (const point of model.points) {
      expect(point.x).toBeGreaterThanOrEqual(model.viewport.xMin);
      expect(point.x).toBeLessThanOrEqual(model.viewport.xMax);
    }
  });
});

describe("review-126: the continuous grid is unchanged", () => {
  it("still speaks clean decimal samples for the quadratic", () => {
    const points = sampleQuadratic({ a: 1, b: -5, c: 6 }, { xMin: 0, xMax: 5, count: 61 });
    for (const point of points) {
      expect(alreadyClean(point.x), String(point.x)).toBe(true);
      expect(alreadyClean(point.y), String(point.y)).toBe(true);
    }
  });
});
