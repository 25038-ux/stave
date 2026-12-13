/// <reference types="vite/client" />
/**
 * Review-19 (Pass 11, feature discovery): whole-shape graph summary.
 *
 * Baseline before this change: the speech channel could speak one exact point
 * (S), step named points ([ / ]), list every named point in the table (T), and
 * play the sweep (P), but never said what the curve does overall. The only
 * whole-shape sentence lived in the SVG <desc>, which is reachable only through
 * a screen reader's graphics mode, not through STAVE's own live region.
 *
 * Evidence class: module-level and source-wiring assertions only. Screen-reader
 * delivery, speech timing and human comprehension are NOTRUN.
 */
import { describe, expect, it } from "vitest";
import main from "../src/main.ts?raw";
import { shortcutForEvent } from "../src/ui/keys";
import { helpRows } from "../src/ui/describe";
import { buildQuadratic } from "../src/core/tree";
import { buildGraphModel } from "../src/ui/view";
import { QUADRATIC_DEMO } from "../src/ui/graph";
import { showValue, speakValue, summarizeQuadratic } from "../src/ui/summary";

describe("review-19: quadratic shape summary is exact and complete", () => {
  it("describes the demo parabola: direction, turning point, roots and signs", () => {
    const summary = summarizeQuadratic(QUADRATIC_DEMO.coefficients);
    expect(summary.opens).toBe("up");
    expect(summary.roots).toEqual([2, 3]);
    expect(summary.vertex).toEqual({ x: 2.5, y: -0.25 });
    expect(summary.speech).toBe(
      "y = x² - 5x + 6 opens upward, with a minimum at x equals 2.5, y equals -0.25. " +
        "Two real roots, at x equals 2 and x equals 3. " +
        "The curve is negative between the roots and positive outside them. " +
        "The curve decreases to the left of x equals 2.5 and increases to the right.",
    );
    expect(summary.readout).toContain("opens up");
    expect(summary.readout).toContain("minimum (2.5, -0.25)");
    expect(summary.readout).toContain("roots 2, 3");
    // The visible line must read as a sentence fragment, never "· is negative".
    expect(summary.readout).toContain("negative between roots, positive outside");
  });

  it("inverts direction, turning point and sign intervals when a is negative", () => {
    const summary = summarizeQuadratic({ a: -1, b: 0, c: 4 });
    expect(summary.opens).toBe("down");
    expect(summary.roots).toEqual([-2, 2]);
    expect(summary.vertex).toEqual({ x: 0, y: 4 });
    expect(summary.speech).toContain("opens downward");
    expect(summary.speech).toContain("maximum at x equals 0, y equals 4");
    expect(summary.speech).toContain("positive between the roots and negative outside them");
  });

  it("calls a double root a touch point instead of inventing two roots", () => {
    const summary = summarizeQuadratic({ a: 1, b: -2, c: 1 });
    expect(summary.roots).toEqual([1]);
    expect(summary.speech).toContain("One real root, a double root at x equals 1");
    expect(summary.speech).toContain("touches the x-axis");
    expect(summary.speech).toContain("positive everywhere except zero at that root");
    expect(summary.readout).toContain("double root 1");
  });

  it("says there are no real roots rather than reporting complex ones", () => {
    const summary = summarizeQuadratic({ a: 1, b: 0, c: 1 });
    expect(summary.roots).toEqual([]);
    expect(summary.speech).toContain("No real roots");
    expect(summary.speech).toContain("positive for every x");
    expect(summary.readout).toContain("no real roots");
  });

  it("refuses to call a linear document a quadratic", () => {
    const summary = summarizeQuadratic({ a: 0, b: 2, c: 1 });
    expect(summary.opens).toBe("neither");
    expect(summary.vertex).toBeNull();
    expect(summary.speech).toContain("not a quadratic because a equals 0");
  });

  it("marks rounded roots with 'about' and never drops the exact table", () => {
    const summary = summarizeQuadratic({ a: 1, b: 0, c: -2 });
    expect(summary.speech).toContain("about 1.414");
    expect(summary.readout).toContain("≈1.414");
    expect(speakValue(1 / 3)).toBe("about 0.333");
    expect(showValue(2.5)).toBe("2.5");
    // The exact route is unchanged: the table still carries full precision.
    const rows = buildGraphModel(buildQuadratic()).coordinateRows;
    expect(rows.some((row) => row.label === "Left root")).toBe(true);
  });

  it("follows the edited document instead of a captured constant", () => {
    const tree = buildQuadratic();
    tree.nodes.num.value = "7"; // x² - 7x + 6, roots 1 and 6
    const model = buildGraphModel(tree);
    expect(model.coefficients).toBeDefined();
    const summary = summarizeQuadratic(model.coefficients!);
    expect(summary.roots).toEqual([1, 6]);
    expect(summary.vertex).toEqual({ x: 3.5, y: -6.25 });
  });
});

describe("review-19: the summary is reachable from the interface", () => {
  it("binds G and its shifted form as a free, non-text shortcut", () => {
    expect(shortcutForEvent({ key: "g" })).toBe("graph-summary");
    expect(shortcutForEvent({ key: "G" })).toBe("graph-summary");
    expect(shortcutForEvent({ key: "g", ctrlKey: true })).toBeNull();
    expect(shortcutForEvent({ key: "g", target: { tagName: "INPUT" } as unknown as EventTarget })).toBeNull();
  });

  it("documents G in the help table", () => {
    const row = helpRows().find((entry) => entry.keys === "G");
    expect(row).toBeDefined();
    expect(row?.action).toContain("opens up or down");
  });

  it("wires a pointer control, the key handler, the live region and the read-out", () => {
    expect(main).toContain('el("summary-button").addEventListener("click", speakGraphSummary)');
    expect(main).toContain('case "graph-summary":');
    // Pass 53: the announcement and read-out now carry the demo provenance
    // prefix when the curve is not the author's; both branches must stay wired.
    expect(main).toContain("announce(fallback ? `${fallback} ${summary.speech}` : summary.speech)");
    expect(main).toContain("el(\"graph-summary\").textContent = fallback ? `${fallback} ${summary.readout}` : summary.readout");
  });
});
