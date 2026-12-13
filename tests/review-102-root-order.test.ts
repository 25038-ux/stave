import { describe, expect, it } from "vitest";
import { createTree, insertChild } from "../src/core/tree";
import type { StaveTree } from "../src/core/types";
import { coordinateRows, graphPointSpeech, stepNamedPoint } from "../src/ui/graph";
import { buildGraphModel } from "../src/ui/view";

/**
 * Pass 102: an authored downward parabola used to swap its root labels.
 * "Left root" was the larger x, so the exact table, the S-key readout and the
 * named-point order all described the wrong side of the vertex.
 */
describe("review-102: root labels follow the x axis for downward parabolas", () => {
  it("sorts the roots before naming them when a is negative", () => {
    // -x^2 + 5x - 6: roots 2 and 3, so 2 is the left one.
    const rows = coordinateRows({ a: -1, b: 5, c: -6 });
    const left = rows.find((row) => row.label === "Left root");
    const right = rows.find((row) => row.label === "Right root");
    expect(left?.x).toBe(2);
    expect(right?.x).toBe(3);
    expect(left!.x).toBeLessThan(right!.x);
    // The same labels must survive the upward case unchanged.
    const up = coordinateRows({ a: 1, b: -5, c: 6 });
    expect(up.find((row) => row.label === "Left root")?.x).toBe(2);
    expect(up.find((row) => row.label === "Right root")?.x).toBe(3);
  });

  it("names each root on the side of the axis the label claims", () => {
    const rows = coordinateRows({ a: -2, b: 0, c: 8 });
    const left = rows.find((row) => row.label === "Left root")!;
    const right = rows.find((row) => row.label === "Right root")!;
    expect([left.x, right.x]).toEqual([-2, 2]);
    // The spoken pair used by S must not say "Left root ... right of the origin".
    expect(graphPointSpeech(left)).toContain("on the x-axis, left of the origin");
    expect(graphPointSpeech(right)).toContain("on the x-axis, right of the origin");
    expect(graphPointSpeech(left)).not.toContain("right of the origin");
  });

  it("keeps the named-point walk in the sorted table order", () => {
    const rows = coordinateRows({ a: -1, b: 5, c: -6 });
    const first = stepNamedPoint(rows, null, 1);
    expect(first?.row.label).toBe("Left root");
    expect(first?.row.x).toBe(2);
    const second = stepNamedPoint(rows, "Left root", 1);
    expect(second?.row.label).toBe("Vertex");
    const third = stepNamedPoint(rows, "Vertex", 1);
    expect(third?.row.label).toBe("Right root");
    expect(third?.row.x).toBe(3);
  });

  it("reads a minus sign out of a authored document and orders its roots", () => {
    let t: StaveTree = createTree({ id: "root", kind: "Row", pack: "algebra" });
    t = insertChild(t, "root", { id: "lhs", kind: "Row", pack: "algebra" });
    t = insertChild(t, "lhs", { id: "minus", kind: "Op", pack: "algebra", value: "-" });
    t = insertChild(t, "lhs", { id: "x2", kind: "Term", pack: "algebra", value: "x" });
    t = insertChild(t, "x2", { id: "sup", kind: "Sup", pack: "algebra", value: "2" });
    t = insertChild(t, "lhs", { id: "plus4", kind: "Op", pack: "algebra", value: "+" });
    t = insertChild(t, "lhs", { id: "four", kind: "Term", pack: "algebra", value: "4" });
    t = insertChild(t, "root", { id: "eq", kind: "Op", pack: "algebra", value: "=" });
    t = insertChild(t, "root", { id: "rhs", kind: "Term", pack: "algebra", value: "0" });

    const model = buildGraphModel(t);
    expect(model.source).toBe("document");
    expect(model.coefficients).toEqual({ a: -1, b: 0, c: 4 });
    const left = model.coordinateRows.find((row) => row.label === "Left root");
    const right = model.coordinateRows.find((row) => row.label === "Right root");
    expect(left?.x).toBe(-2);
    expect(right?.x).toBe(2);
    expect(left!.x).toBeLessThan(model.coordinateRows.find((row) => row.label === "Vertex")!.x);
    expect(right!.x).toBeGreaterThan(model.coordinateRows.find((row) => row.label === "Vertex")!.x);
  });

  it("leaves a double root and a rootless downward parabola alone", () => {
    // -x^2 + 4x - 4 touches the x-axis once at x = 2: no gap, no undefined row.
    const double = coordinateRows({ a: -1, b: 4, c: -4 });
    expect(double.map((row) => row.label)).toEqual([
      "Left root",
      "Vertex",
      "Right root",
      "Y intercept",
    ]);
    expect(double.filter((row) => row.label.endsWith("root")).map((row) => row.x)).toEqual([2, 2]);
    // -x^2 - 1 never crosses: only the vertex and the y intercept remain.
    const none = coordinateRows({ a: -1, b: 0, c: -1 });
    expect(none.map((row) => row.label)).toEqual(["Vertex", "Y intercept"]);
    expect(none.every((row) => Number.isFinite(row.x) && Number.isFinite(row.y))).toBe(true);
  });

  it("stays consistent with the rendered model the UI ships", () => {
    const model = buildGraphModel(createTree({ id: "root", kind: "Row", pack: "algebra" }));
    expect(model.coordinateRows.map((row) => row.label)).toEqual([
      "Left root",
      "Vertex",
      "Right root",
      "Y intercept",
    ]);
    const rootXs = model.coordinateRows
      .filter((row) => row.label.endsWith("root"))
      .map((row) => row.x);
    expect(rootXs[0]).toBeLessThan(rootXs[1]);
  });
});
