/**
 * Pass 161 (feature discovery). The exact-coordinates table could speak a row
 * but not show it: measured in Chromium, pressing the Vertex row's "Speak row"
 * left the graph where the scrub was ("point 31 of 61 · x equals 2.5"). A
 * keyboard user reading "Vertex, x equals 2.5" had to leave the table and press
 * Next named point until the graph agreed, and the row could never move the
 * shared position. Each row that really is a named point on the plotted curve
 * now offers "Trace on graph".
 *
 * These tests pin the decision that keeps that honest — only labels the graph
 * itself calls a named point are traceable, so the piecewise branch table keeps
 * "Speak row" alone — and pin that tracing reuses the named-point stepping
 * state and sentence instead of growing a second readout that can drift.
 */
import { describe, expect, it } from "vitest";
import mainSource from "../src/main.ts?raw";
import {
  QUADRATIC_DEMO,
  coordinateRows,
  traceTarget,
  vertexOf,
} from "../src/ui/graph";
import type { CoordinateRow } from "../src/ui/graph";
import { PIECEWISE_DEMO, piecewiseTableRows } from "../src/ui/piecewise";

/** Body of one top-level `function name(` in src/main.ts, braces balanced. */
function functionBody(name: string): string {
  const start = mainSource.indexOf(`function ${name}(`);
  expect(start, `missing function ${name}`).toBeGreaterThan(-1);
  const open = mainSource.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < mainSource.length; i += 1) {
    if (mainSource[i] === "{") depth += 1;
    else if (mainSource[i] === "}") {
      depth -= 1;
      if (depth === 0) return mainSource.slice(open, i + 1);
    }
  }
  throw new Error(`unbalanced body for ${name}`);
}

const rows = coordinateRows();

describe("review-161: only real named points are traceable", () => {
  it("resolves every exact-coordinates row of the default quadratic", () => {
    expect(rows.map((row) => row.label)).toEqual([
      "Left root",
      "Vertex",
      "Right root",
      "Y intercept",
    ]);
    for (const row of rows) {
      const target = traceTarget(rows, row.label);
      expect(target).not.toBeNull();
      // Tracing must land on the same exact numbers the row shows.
      expect(target?.x).toBe(row.x);
      expect(target?.y).toBe(row.y);
      expect(target?.speech).toBe(row.speech);
    }
  });

  it("refuses a label the graph does not call a named point", () => {
    expect(traceTarget(rows, "")).toBeNull();
    expect(traceTarget(rows, "vertex")).toBeNull(); // case is part of the key
    expect(traceTarget(rows, "Branch 2, 0 ≤ x < 2: value at x = 0")).toBeNull();
    expect(traceTarget([], "Vertex")).toBeNull();
  });

  it("offers nothing for the piecewise branch table, which is not landmarks", () => {
    const branchLabels = piecewiseTableRows(PIECEWISE_DEMO).map((row) => row.label);
    expect(branchLabels.length).toBeGreaterThan(0);
    // The renderer shares one function for both tables; this is the data
    // property its gate relies on. If a branch row were ever labelled "Vertex",
    // the button would announce that row and park the marker on a different
    // value — the failure this assertion exists to prevent.
    for (const label of branchLabels) expect(traceTarget(rows, label)).toBeNull();
  });

  it("keeps row labels unique, because the label is the lookup key", () => {
    const shapes = [
      QUADRATIC_DEMO.coefficients,
      { a: -1, b: 5, c: -6 }, // downward parabola, same roots
      { a: 1, b: 0, c: 0 }, // double root 0, vertex at the origin
      { a: 0, b: 2, c: 1 }, // not quadratic: no roots, linear vertex fallback
      { a: 1, b: 0, c: 1 }, // no real roots: vertex plus y intercept only
    ];
    for (const coefficients of shapes) {
      const labels = coordinateRows(coefficients).map((row) => row.label);
      expect(new Set(labels).size).toBe(labels.length);
      // And the vertex row still carries the exact turning point, so tracing it
      // cannot land on a sampled approximation.
      const vertex: CoordinateRow | undefined = traceTarget(
        coordinateRows(coefficients),
        "Vertex",
      ) ?? undefined;
      if (vertex) {
        const exact = vertexOf(coefficients);
        expect(vertex.x).toBe(exact.x);
        expect(vertex.y).toBe(exact.y);
      }
    }
  });
});

describe("review-161: the trace action shares the named-point position", () => {
  it("gates on a resolvable named point, not on the row being present", () => {
    const renderer = functionBody("renderCoordinateRows");
    expect(renderer).toContain('trace.textContent = "Trace on graph"');
    expect(renderer).toContain("const named = namedPointFor(row.label);");
    expect(renderer).toMatch(/if \(named\) \{/);
    // The two actions stay separate: speaking a row must not move the graph.
    // Pass 178: the row sentence is now composed with the demo-provenance
    // notice and routed through the visible read-out, so the old single-line
    // `announce(row.speech, null)` no longer exists. Its intent — the button
    // speaks this row's own sentence — is unchanged and pinned below and in
    // tests/review-178-row-speech-notice.test.ts.
    expect(renderer).toContain("rowSpeech(graphFallbackNotice(), row.speech)");

    const gate = functionBody("namedPointFor");
    expect(gate).toContain("if (piecewiseMode || equationIsEmpty()) return null;");
    expect(gate).toContain("return traceTarget(graphModel.coordinateRows, label);");
  });

  it("parks the same state named-point stepping parks", () => {
    const park = functionBody("parkOnNamedPoint");
    expect(park).toContain("namedPointLabel = row.label;");
    expect(park).toContain("scrubIndex = nearest;");
    expect(park).toContain("updateMarker();");

    // Both entry points go through it, so Previous/Next continues from the row
    // the author traced instead of from a private cursor.
    expect(functionBody("moveNamedPoint")).toContain("parkOnNamedPoint(step.row);");
    expect(functionBody("traceNamedRow")).toContain("parkOnNamedPoint(parked);");
  });

  it("speaks the row with the named-point sentence and landmark cue", () => {
    const trace = functionBody("traceNamedRow");
    expect(trace).toContain("landmarkCue(parked, graphModel.coefficients)");
    expect(trace).toContain("landmarkPhrase(cue)");
    expect(trace).toContain("Named point ${index + 1} of ${graphModel.coordinateRows.length}:");
    expect(trace).toContain("y equals ${formatExact(parked.y)}${tail}.");
    // The move happens before the sentence, so the readout and the mirror state
    // the new position when the announcement lands.
    expect(trace.indexOf("parkOnNamedPoint(parked);")).toBeLessThan(
      trace.indexOf("announce("),
    );
    // An unresolvable label is a no-op rather than a jump to row zero.
    expect(trace).toContain("if (!parked) return;");
    expect(trace).not.toContain("graphModel.coordinateRows[0]");
  });

  it("names both buttons with their visible label first (WCAG 2.5.3)", () => {
    const renderer = functionBody("renderCoordinateRows");
    expect(renderer).toContain("`Speak row: ${row.speech}`");
    expect(renderer).toContain("`Trace on graph: ${named.speech}`");
    expect(renderer).toContain("trace.dataset.traceRow = named.label;");
  });
});
