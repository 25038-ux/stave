// The demo script is a deliverable, so its key path is pinned here. The shared
// tsconfig lists only vitest globals in "types", so node:fs is untyped in this
// project (same pattern as tests/review-34-visual-hierarchy.test.ts).
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createAppState, reduce, type AppState } from "../src/ui/app";
import { buildGraphModel } from "../src/ui/view";
import { readQuadraticFromTree } from "../src/ui/graph";
import { toAltText, toLaTeX, toMathML } from "../src/core/export";

/**
 * Pass 43: the three-minute demo (docs/DEMO.md) is a script, so its key
 * sequences have to be executable exactly as written. Browser checks found one
 * broken beat: after editing the numerator, the script said "select the
 * denominator" without a key. From the numerator `ArrowDown` is a safe no-op
 * (leaf), so following the previously taught up/down pair left the author on
 * the numerator; the edit then produced 7/1 = 7 instead of the narrated
 * -3.5. `ArrowRight` is the key that reaches the denominator sibling.
 *
 * These tests drive the real reducer, not the docs: they pin the demo path,
 * the resulting coefficient/graph, and the exports shown at 1:42.
 */
function demoState(): AppState {
  let state = createAppState();
  // 0:52 — from the root, N three times lands on the numerator (5).
  for (let i = 0; i < 3; i += 1) {
    state = reduce(state, { type: "scan-operand", direction: "next" }).state;
  }
  expect(state.cursor.nodeId).toBe("num");
  return state;
}

describe("review-43 demo path", () => {
  it("walks numerator → fraction → numerator exactly as the script says", () => {
    let state = demoState();
    state = reduce(state, { type: "move", command: "up" }).state;
    expect(state.cursor.nodeId).toBe("frac");
    state = reduce(state, { type: "move", command: "down" }).state;
    expect(state.cursor.nodeId).toBe("num");
  });

  it("cannot reach the denominator with ArrowDown; ArrowRight is the key", () => {
    let state = demoState();
    // The trap the old script implied: down from the numerator stays put.
    state = reduce(state, { type: "move", command: "down" }).state;
    expect(state.cursor.nodeId).toBe("num");
    // The documented move that works.
    state = reduce(state, { type: "move", command: "right" }).state;
    expect(state.cursor.nodeId).toBe("den");
    expect(state.cursor.path).toEqual(["quad", "lhs", "x", "frac", "den"]);
  });

  it("5/1 → 7/2 moves the graph to the narrated -3.5 coefficient", () => {
    let state = demoState();
    state = reduce(state, { type: "set-value", value: "7" }).state;
    expect(state.cursor.nodeId).toBe("num");
    expect(readQuadraticFromTree(state.tree).b).toBe(-7);

    state = reduce(state, { type: "move", command: "right" }).state;
    expect(state.cursor.nodeId).toBe("den");
    state = reduce(state, { type: "set-value", value: "2" }).state;

    const coefficients = readQuadraticFromTree(state.tree);
    expect(coefficients).toEqual({ a: 1, b: -3.5, c: 6 });
    const model = buildGraphModel(state.tree);
    expect(model.expression).toBe("y = x² - 3.5x + 6");
    // Vertex x = -b/2a = 1.75, so the drawn curve and the spoken table agree.
    const vertex = model.coordinateRows.find((row) => row.label === "Vertex");
    expect(vertex?.x).toBeCloseTo(1.75, 10);
    expect(vertex?.y).toBeCloseTo(2.9375, 10);
  });

  it("keeps the edited fraction in every export shown at 1:42", () => {
    let state = demoState();
    state = reduce(state, { type: "set-value", value: "7" }).state;
    state = reduce(state, { type: "move", command: "right" }).state;
    state = reduce(state, { type: "set-value", value: "2" }).state;

    const { tree } = state;
    expect(toLaTeX(tree)).toContain(String.raw`\frac{7}{2}`);
    const mathml = toMathML(tree);
    expect(mathml).toContain("<mfrac>");
    expect(mathml).toMatch(/<mn>7<\/mn>/);
    expect(mathml).toMatch(/<mn>2<\/mn>/);
    const alt = toAltText(tree);
    expect(alt).toContain("numerator 7");
    expect(alt).toContain("denominator 2");
  });

  it("names a working denominator key in the demo script", () => {
    const demo = readFileSync(new URL("../docs/DEMO.md", import.meta.url), "utf8");
    const rows = demo.split("\n") as string[];
    const row = rows
      .find((line: string) => line.startsWith("| 1:13 |")) as string | undefined;
    expect(row, "the 1:13 demo row").toBeDefined();
    // A bare "select the denominator" is what shipped; the script must name the
    // sibling move because down is a no-op on the numerator leaf.
    expect(row).toMatch(/→|ArrowRight/);
    expect(row).toMatch(/3\.5/);
  });
});
