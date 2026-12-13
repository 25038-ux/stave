/// <reference types="vite/client" />
/**
 * F900-1: keyboard users can now step to the exact named points of the graph.
 *
 * Baseline (measured before this change, `nearestSampleIndex` probe): the
 * 61-sample sweep grid never lands on x = 2 or x = 3, only on 2.05 and 2.95,
 * so the announced "roots" of the demo were never reachable by scrubbing.
 * These tests pin the exact values, the non-wrapping step order, the label
 * anchoring that survives a coefficient edit, and the keyboard routing.
 *
 * Module-level evidence only: no browser or screen reader is present here.
 * The rendered marker position and focus order were checked separately in
 * Chromium against the built `dist/`.
 */
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import main from "../src/main.ts?raw";
import { shortcutForEvent } from "../src/ui/keys";
import { helpRows } from "../src/ui/describe";
import {
  QUADRATIC_DEMO,
  coordinateRows,
  nearestSampleIndex,
  stepNamedPoint,
} from "../src/ui/graph";
import type { CoordinateRow } from "../src/ui/graph";
import { buildGraphModel } from "../src/ui/view";
import { createAppState } from "../src/ui/app";

const rows = coordinateRows(QUADRATIC_DEMO.coefficients);

describe("F900-1 named points: exact values are not sample values", () => {
  it("keeps the exact demo landmarks in coordinate-table order", () => {
    expect(rows.map((row) => [row.label, row.x, row.y])).toEqual([
      ["Left root", 2, 0],
      ["Vertex", 2.5, -0.25],
      ["Right root", 3, 0],
      ["Y intercept", 0, 6],
    ]);
  });

  it("shows that the scrub grid misses both roots", () => {
    const points = buildGraphModel(createAppState({}).tree).points;
    const left = points[nearestSampleIndex(points, 2)];
    const right = points[nearestSampleIndex(points, 3)];
    // Documents the gap the feature closes; do not "fix" this by resampling.
    expect(left.x).not.toBe(2);
    expect(right.x).not.toBe(3);
    expect(Math.abs(left.x - 2)).toBeLessThanOrEqual(0.1000001);
    expect(Math.abs(right.x - 3)).toBeLessThanOrEqual(0.1000001);
  });

  it("uses only the slider index for the sample grid and never mutates values", () => {
    expect(nearestSampleIndex([], 2)).toBe(-1);
    expect(nearestSampleIndex([{ x: 1.9, y: 0 }, { x: 2.1, y: 0 }], 2)).toBe(0);
    expect(nearestSampleIndex([{ x: 1.9, y: 0 }, { x: 2.1, y: 0 }], 2.05)).toBe(1);
  });
});

describe("F900-1 named points: step order is predictable and does not wrap", () => {
  it("starts at the near edge when nothing is selected", () => {
    const forward = stepNamedPoint(rows, null, 1);
    const backward = stepNamedPoint(rows, null, -1);
    expect(forward?.row.label).toBe("Left root");
    expect(forward?.index).toBe(0);
    expect(forward?.count).toBe(4);
    expect(backward?.row.label).toBe("Y intercept");
    expect(backward?.index).toBe(3);
  });

  it("walks roots, vertex and intercept in table order", () => {
    let label: string | null = null;
    const seen: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      const step = stepNamedPoint(rows, label, 1);
      expect(step?.atEdge).toBe(false);
      label = step!.row.label;
      seen.push(label);
    }
    expect(seen).toEqual(["Left root", "Vertex", "Right root", "Y intercept"]);
  });

  it("reports the edge instead of cycling back to the start", () => {
    const last = stepNamedPoint(rows, "Y intercept", 1);
    expect(last?.atEdge).toBe(true);
    expect(last?.row.label).toBe("Y intercept");
    expect(last?.index).toBe(3);

    const first = stepNamedPoint(rows, "Left root", -1);
    expect(first?.atEdge).toBe(true);
    expect(first?.row.label).toBe("Left root");
    expect(first?.index).toBe(0);
  });

  it("treats a vanished label as no selection and reports an empty graph", () => {
    const restarted = stepNamedPoint(rows, "Left root", 1);
    expect(restarted?.row.label).toBe("Vertex");
    // A root label that no longer exists (complex roots) restarts at the edge.
    expect(stepNamedPoint(rows, "Imaginary root", 1)?.row.label).toBe("Left root");
    expect(stepNamedPoint([], null, 1)).toBeNull();
  });

  it("keeps labels unique so label anchoring is unambiguous", () => {
    const labels = rows.map((row) => row.label);
    expect(new Set(labels).size).toBe(labels.length);
    const labelled: CoordinateRow[] = rows;
    expect(labelled.every((row) => row.label.trim().length > 0)).toBe(true);
  });
});

describe("F900-1 named points: keyboard routing and shipped controls", () => {
  it("maps the bracket keys and leaves every existing shortcut intact", () => {
    expect(shortcutForEvent({ key: "]" })).toBe("next-named-point");
    expect(shortcutForEvent({ key: "[" })).toBe("previous-named-point");
    // Unchanged neighbours: S still speaks exact coordinates, P still plays.
    expect(shortcutForEvent({ key: "s" })).toBe("speak-coordinates");
    expect(shortcutForEvent({ key: "p" })).toBe("play-graph");
    // Brackets inside a text field must not steal typing.
    const textField = { tagName: "INPUT" } as unknown as EventTarget;
    expect(shortcutForEvent({ key: "]", target: textField })).toBeNull();
    // Command modifiers are never hijacked.
    expect(shortcutForEvent({ key: "]", ctrlKey: true })).toBeNull();
  });

  it("ships labelled buttons and documents the keys in the help table", () => {
    expect(html).toContain('id="named-prev-button"');
    expect(html).toContain('id="named-next-button"');
    expect(html).toMatch(/>\s*Previous named point\s*</);
    expect(html).toMatch(/>\s*Next named point\s*</);
    const help = helpRows().find((row) => row.keys === "[ / ]");
    expect(help?.action).toContain("named point");
    // The graph caption already promises exact named points; keep the words aligned.
    expect(main).toContain("Named point ${step.index + 1} of ${step.count}");
    // Pass 161 moved this parking step into `parkOnNamedPoint` so the
    // exact-coordinates table could reuse it; the behaviour pinned here (the
    // slider snaps to the nearest sample, speech keeps the exact row) is
    // unchanged, so the assertion follows it rather than being dropped.
    expect(main).toContain("function parkOnNamedPoint(row: CoordinateRow)");
    expect(main).toContain("nearestSampleIndex(graphModel.points, row.x)");
    expect(main).toContain("parkOnNamedPoint(step.row);");
  });
});
