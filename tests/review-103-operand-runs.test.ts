import { describe, expect, it } from "vitest";
import { createAppState, reduce } from "../src/ui/app";
import { exportTree } from "../src/core/export";
import { validateDocument, validateOperandRuns } from "../src/core/validate";
import { findNode } from "../src/core/tree";
import { issueStops } from "../src/ui/issue-nav";
import type { StaveTree } from "../src/core/types";

/**
 * Pass 103: a complete edit must not be able to hide a number.
 *
 * Reproduced first on the built default quadratic: inserting a term while the
 * numerator was selected wrapped the numerator in the new term, and every
 * exporter emits a term's own value before its children, so the authored
 * `\frac{5}{1}` became `\frac{75}{1}`. Removing the `+` left its two neighbours
 * side by side and exported `+63`. Both shapes reported `issues: []`.
 */

const select = (state: ReturnType<typeof createAppState>, nodeId: string) =>
  reduce(state, { type: "select", nodeId }).state;

const runOn = (tree: StaveTree) => validateOperandRuns(tree).issues;

describe("inserting a value kind beside a fraction operand (Pass 103)", () => {
  it("refuses to wrap a numerator in a term and keeps the tree untouched", () => {
    const before = createAppState();
    const state = select(before, "num");
    const result = reduce(state, { type: "insert", kind: "Term", value: "7" });
    expect(result.state.tree).toBe(state.tree);
    expect(result.state.history).toHaveLength(0);
    expect(exportTree(result.state.tree).latex).toBe(exportTree(before.tree).latex);
    expect(exportTree(result.state.tree).latex).toContain("\\frac{5}{1}");
    expect(result.state.speechLine).toMatch(/cannot be placed beside the numerator term 5/);
    expect(result.state.speechLine).toMatch(/nothing was inserted/i);
    // The reader is told what still works, not just refused.
    expect(result.state.speechLine).toMatch(/fraction, root, function or group/);
    expect(result.state.cursor.nodeId).toBe("num");
  });

  it("still wraps a numerator in a structural kind", () => {
    const state = select(createAppState(), "num");
    const result = reduce(state, { type: "insert", kind: "Frac" });
    // The wrapper is a new node and the authored operand keeps its id and value.
    const num = findNode(result.state.tree, "num");
    const wrapper = num?.parent ? findNode(result.state.tree, num.parent) : null;
    expect(wrapper?.kind).toBe("Frac");
    expect(num?.value).toBe("5");
    expect(result.state.speechLine).toMatch(/Fraction wrapped around the numerator term 5/);
    const issues = validateDocument(result.state.tree).issues;
    expect(issues.map((issue) => issue.code)).not.toContain("operand-run-on");
    expect(exportTree(result.state.tree).latex).toContain("\\frac{\\frac{5}{1}}{1}");
  });

  it("leaves the denominator refusable but writable through the value field", () => {
    const state = select(createAppState(), "den");
    const refused = reduce(state, { type: "insert", kind: "Vector", value: "v" });
    expect(refused.state.tree).toBe(state.tree);
    expect(refused.state.speechLine).toMatch(/cannot be placed beside the denominator term 1/);
    const edited = reduce(state, { type: "set-value", value: "2" });
    expect(exportTree(edited.state.tree).latex).toContain("\\frac{5}{2}");
    expect(runOn(edited.state.tree)).toHaveLength(0);
  });
});

describe("operands that run together after a removal (Pass 103)", () => {
  it("reports the surviving pair when the plus is removed", () => {
    const state = select(createAppState(), "plus");
    const result = reduce(state, { type: "remove" });
    const issues = runOn(result.state.tree);
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe("operand-run-on");
    expect(issues[0].severity).toBe("warning");
    expect(issues[0].nodeId).toBe("six");
    // The left operand is the whole term: its fraction denominator ends in 1.
    expect(issues[0].message).toMatch(/term x and term 6/);
    expect(issues[0].message).toMatch(/the 1 and the 6 are read and exported as 16/);
    expect(issues[0].accessibleMessage).toMatch(/press u to undo/i);
    // The export the reader would hand in is the one described by the warning.
    expect(exportTree(result.state.tree).latex).toContain("\\frac{5}{1}6");
  });

  it("is navigable with the issue key and clears on undo", () => {
    const state = select(createAppState(), "plus");
    const removed = reduce(state, { type: "remove" }).state;
    const stops = issueStops(removed.tree, validateDocument(removed.tree));
    const stop = stops.find((candidate) => candidate.issue.code === "operand-run-on");
    expect(stop?.nodeId).toBe("six");
    const undone = reduce(removed, { type: "undo" }).state;
    expect(validateDocument(undone.tree).issues.map((issue) => issue.code)).not.toContain("operand-run-on");
  });

  it("reports an inserted term that lands beside a digit-ending term", () => {
    const state = select(createAppState(), "six");
    const result = reduce(state, { type: "insert", kind: "Term", value: "3" });
    const insertedId = result.state.cursor.nodeId;
    const issues = runOn(result.state.tree);
    expect(issues).toHaveLength(1);
    expect(issues[0].nodeId).toBe(insertedId);
    expect(exportTree(result.state.tree).latex).toContain("+63");
  });
});

describe("operand-run detection stays narrow (Pass 103)", () => {
  it("says nothing about the untouched fixture", () => {
    expect(runOn(createAppState().tree)).toHaveLength(0);
  });

  it("allows implicit multiplication beside a letter operand", () => {
    const state = createAppState();
    const tree: StaveTree = {
      ...state.tree,
      nodes: {
        ...state.tree.nodes,
        lhs: { ...state.tree.nodes.lhs, children: ["lhsTerm", "two", "x"] },
        two: { id: "two", kind: "Term", pack: "algebra", value: "2", parent: "lhs", children: [] },
      },
    };
    expect(runOn(tree)).toHaveLength(0);
    expect(exportTree(tree).latex).toContain("2x");
  });

  it("separates a digit pair with an operator instead", () => {
    const state = createAppState();
    const tree: StaveTree = {
      ...state.tree,
      nodes: {
        ...state.tree.nodes,
        lhs: { ...state.tree.nodes.lhs, children: ["lhsTerm", "two", "times", "three"] },
        two: { id: "two", kind: "Term", pack: "algebra", value: "2", parent: "lhs", children: [] },
        times: { id: "times", kind: "Op", pack: "algebra", value: "*", parent: "lhs", children: [] },
        three: { id: "three", kind: "Term", pack: "algebra", value: "3", parent: "lhs", children: [] },
      },
    };
    expect(runOn(tree)).toHaveLength(0);
  });
});
