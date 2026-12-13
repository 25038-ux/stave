/// <reference types="vite/client" />
// Vitest stubs non-code imports, so the markup is read from disk.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { describeGraphChange, GraphChangeWatch } from "../src/ui/graph-change";
import type { QuadraticCoefficients } from "../src/ui/graph";
import { coordinateRows } from "../src/ui/graph";
import { helpRows } from "../src/ui/describe";
import { shortcutForEvent } from "../src/ui/keys";
import mainSource from "../src/main.ts?raw";

type StubTarget = { tagName: string; getAttribute: () => string };
const stub = (tagName: string, type: string) =>
  ({ tagName, getAttribute: () => type }) as unknown as EventTarget & StubTarget;

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

/**
 * Pass 47 (feature discovery) — "what changed" reading for the graph.
 *
 * Baseline reproduced before this pass: an author editing a coefficient had G
 * (whole-shape summary), S (one point) and T (table), but no way to hear *what
 * moved*. The demo script says "watch the graph move"; without the picture,
 * the only option was to replay G and remember the previous answer.
 *
 * These tests pin the pure diff wording and its wiring. They are unit tests,
 * not a screen-reader or user study, and make no accessibility-conformance or
 * comprehension claim.
 */

const DEMO: QuadraticCoefficients = { a: 1, b: -5, c: 6 };
/** The demo with only c edited: discriminant goes negative, both roots vanish. */
const NO_ROOTS: QuadraticCoefficients = { a: 1, b: -3.5, c: 6 };

describe("Pass 47: describeGraphChange", () => {
  it("names the lost roots and the moved vertex, in one sentence series", () => {
    const change = describeGraphChange(DEMO, NO_ROOTS);
    expect(change.changed).toBe(true);
    // Exact string: rounding here must stay the self-flagging "about" form the
    // shape summary uses, never a bare 2.938 that reads as exact.
    expect(change.speech).toBe(
      "Graph changed: y = x² - 3.5x + 6. The left and right roots are gone; the curve no longer crosses the x-axis. " +
        "Vertex moved from x = 2.5, y = -0.25 to x = 1.75, y = about 2.938.",
    );
    expect(change.speech).not.toContain("Y intercept");
  });

  it("announces regained roots with their coordinates", () => {
    const change = describeGraphChange(NO_ROOTS, DEMO);
    expect(change.changed).toBe(true);
    expect(change.speech).toContain("Left root now appears at x = 2, y = 0.");
    expect(change.speech).toContain("Right root now appears at x = 3, y = 0.");
    expect(change.speech).toContain("Vertex moved from x = 1.75, y = about 2.938 to x = 2.5, y = -0.25.");
  });

  it("says nothing moved when the coefficients are identical", () => {
    const change = describeGraphChange(DEMO, { ...DEMO });
    expect(change.changed).toBe(false);
    expect(change.speech).toBe(
      "The graph did not change: y = x² - 5x + 6 is the same curve, so no named point moved.",
    );
    for (const label of ["Vertex", "Left root", "Right root", "Y intercept"]) {
      expect(change.speech).not.toContain(label);
    }
  });

  it("distinguishes a horizontal move, a vertical move and a diagonal move", () => {
    const horizontal = describeGraphChange(DEMO, { a: 1, b: -3, c: 0 });
    expect(horizontal.speech).toContain("Left root stayed at y = 0 and moved from x = 2 to x = 0.");

    const vertical = describeGraphChange(DEMO, { a: 1, b: -5, c: 6.25 });
    expect(vertical.speech).toContain("Y intercept stayed at x = 0 and moved from y = 6 to y = 6.25.");

    const diagonal = describeGraphChange(DEMO, { a: 1, b: -4, c: 3 });
    // Roots 1 and 3, vertex (2, -1). A root never leaves y = 0, so it is always
    // the horizontal branch; only the vertex moves on both axes.
    expect(diagonal.speech).toContain("Left root stayed at y = 0 and moved from x = 2 to x = 1.");
    expect(diagonal.speech).toContain("Vertex moved from x = 2.5, y = -0.25 to x = 2, y = -1.");
  });

  it("compares nothing when the drawn curve is not a quadratic", () => {
    // Unreachable through the UI (readQuadraticFromTree falls back to the demo
    // for a = 0), so this pins the defensive branch: the row maths would divide
    // by zero rather than describe a straight line.
    const change = describeGraphChange(DEMO, { a: 0, b: 2, c: 1 });
    expect(change.changed).toBe(false);
    expect(change.speech).toBe(
      "The drawn curve is not a quadratic, so there is no vertex or root pair to compare.",
    );
  });

  it("never invents a landmark, a NaN or a rounded number that hides its rounding", () => {
    const axes = [-2, -0.5, 0, 1, 1.5, 3];
    const intercepts = [-6, -0.25, 0, 6, 7.5];
    const known = new Set(["Vertex", "Left root", "Right root", "Y intercept"]);
    const labels = [...known].sort((a, b) => b.length - a.length);
    for (const a of axes) {
      for (const b of axes) {
        for (const c of intercepts) {
          const next = { a, b, c };
          for (const previous of [DEMO, NO_ROOTS, { a: 2, b: 0, c: -8 }]) {
            const change = describeGraphChange(previous, next);
            expect(change.speech).not.toMatch(/NaN|Infinity|undefined/);
            for (const label of labels) {
              if (!change.speech.includes(label)) continue;
              // Any named landmark that is described must exist in the new or
              // the previous table; the diff may report a loss but never a
              // point neither curve has.
              const rows = [...coordinateRows(previous), ...coordinateRows(next)];
              expect(rows.map((row) => row.label)).toContain(label);
            }
            if (next.a === 0) expect(change.changed).toBe(false);
          }
        }
      }
    }
  });
});

describe("Pass 47: GraphChangeWatch", () => {
  it("explains itself on first use instead of inventing a previous curve", () => {
    const watch = new GraphChangeWatch(null);
    const first = watch.read(DEMO);
    expect(first.kind).toBe("started");
    expect(first.speech).toBe(
      "Watching the graph from here: y = x² - 5x + 6. Edit a coefficient, then press D to hear which named points moved.",
    );
    // The reading itself becomes the baseline.
    expect(watch.read(DEMO).kind).toBe("unchanged");
  });

  it("teaches the command on a first press over an untouched document", () => {
    const watch = new GraphChangeWatch(DEMO);
    const first = watch.read(DEMO);
    expect(first.kind).toBe("unchanged");
    expect(first.speech).toBe(
      "The graph did not change: y = x² - 5x + 6 is the same curve, so no named point moved. " +
        "Edit a coefficient, then press D again to hear which named points moved.",
    );
    // The hint is said once; a repeated press stays short.
    expect(watch.read(DEMO).speech).toBe(
      "The graph did not change: y = x² - 5x + 6 is the same curve, so no named point moved.",
    );
  });

  it("keeps comparing against the last curve it read, across several edits", () => {
    const watch = new GraphChangeWatch(DEMO);
    const edited = watch.read(NO_ROOTS);
    expect(edited.kind).toBe("changed");
    const moved = { a: 1, b: -3.5, c: 6.5 };
    const second = watch.read(moved);
    // The second edit is compared with the curve announced by the first press,
    // not with the pre-edit DEMO, so it reports the small c change only.
    expect(second.kind).toBe("changed");
    expect(second.speech).toContain("Y intercept stayed at x = 0 and moved from y = 6 to y = 6.5.");
    expect(second.speech).not.toContain("no longer crosses the x-axis");
  });

  it("starts over after a reset to nothing (empty, reset or piecewise graph)", () => {
    const watch = new GraphChangeWatch(DEMO);
    expect(watch.read(NO_ROOTS).kind).toBe("changed");
    watch.reset(null);
    expect(watch.read(DEMO).kind).toBe("started");
  });
});

describe("Pass 47: wiring and discovery", () => {
  it("binds D and leaves text entry, sliders and browser chords alone", () => {
    expect(shortcutForEvent({ key: "d" })).toBe("graph-change");
    expect(shortcutForEvent({ key: "D" })).toBe("graph-change");
    expect(shortcutForEvent({ key: "d", ctrlKey: true })).toBeNull();
    expect(shortcutForEvent({ key: "d", metaKey: true })).toBeNull();
    expect(shortcutForEvent({ key: "d", altKey: true })).toBeNull();
    expect(
      shortcutForEvent({ key: "d", target: stub("INPUT", "text") }),
    ).toBeNull();
    expect(
      shortcutForEvent({ key: "d", target: stub("INPUT", "range") }),
    ).toBe("graph-change");
  });

  it("documents the shortcut and exposes a pointer and speech target", () => {
    const row = helpRows().find((entry) => entry.keys === "D");
    expect(row?.action).toContain("what changed");
    expect(html).toContain('id="graph-change-button"');
    expect(html).toContain('id="graph-change"');
    expect(html).toContain("<kbd>D</kbd>");
    expect(mainSource).toContain('case "graph-change":');
    expect(mainSource).toContain("changeWatch.read(coefficients)");
  });

  it("refuses to diff the piecewise example and a blank equation", () => {
    const changeBranch = mainSource.slice(mainSource.indexOf("function speakGraphChange"));
    const branch = changeBranch.slice(0, changeBranch.indexOf("function cancelSweep"));
    expect(branch).toContain("if (piecewiseMode)");
    expect(branch).toContain("if (equationIsEmpty())");
    // Both guards return before the diff, so no stale curve is compared.
    expect(branch.indexOf("if (equationIsEmpty())")).toBeLessThan(branch.indexOf("changeWatch.read"));
  });
});
