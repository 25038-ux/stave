import { describe, expect, it } from "vitest";
import { createAppState, reduce } from "../src/ui/app";
import { exportTree } from "../src/core/export";
import { validateDocument, validateOperatorOperands } from "../src/core/validate";
import { buildQuadratic, createTree, insertChild } from "../src/core/tree";
import { issueStops } from "../src/ui/issue-nav";
import type { StaveTree } from "../src/core/types";

/**
 * Pass 120: an operator that lost one of its sides must not be silent.
 *
 * Reproduced on the built demo (Chromium, `?mirror=1` probe of the same
 * reducer): focus the expression, select the left row `x^2 - 5x + 6`, press
 * Delete twice. The root row was then left holding `= 0` with the left operand
 * gone; `validateDocument` reported `issues: []`, no status line mentioned it,
 * and MathML, LaTeX and the alt text each began with a bare `=`, so the
 * document read and exported an equation with no left-hand side.
 *
 * Edge probed first, tests written after: the defect is real, not hypothesised.
 */

const select = (state: ReturnType<typeof createAppState>, nodeId: string) =>
  reduce(state, { type: "select", nodeId }).state;

const operands = (tree: StaveTree) => validateOperatorOperands(tree).issues;

describe("removing the left side of an equation (Pass 120)", () => {
  it("reports the orphaned equals sign the Delete sequence leaves behind", () => {
    let state = select(createAppState(), "lhs");
    state = reduce(state, { type: "remove" }).state;
    // The defect: the row is gone, but nothing warned that `=` lost its operand.
    expect(state.tree.nodes.eq).toBeDefined();
    expect(rootChildren(state.tree)).toEqual(["eq", "zero"]);

    const report = validateDocument(state.tree);
    const orphans = report.issues.filter((issue) => issue.code === "operator-operand");
    expect(orphans).toHaveLength(1);
    expect(orphans[0].severity).toBe("warning");
    expect(orphans[0].nodeId).toBe("eq");
    expect(orphans[0].message).toMatch(/has no left operand/);
    expect(orphans[0].accessibleMessage).toMatch(/nothing before it on its left/);
    expect(orphans[0].accessibleMessage).toMatch(/Press E to jump to the operator/);
    // Authoring stays open: warnings never make a document invalid.
    expect(report.ok).toBe(true);

    // Every exporter really does emit the bare operator, which is why this needs
    // to be reported rather than silently shipped.
    expect(exportTree(state.tree).latex.startsWith("=")).toBe(true);
  });

  it("makes the warning reachable with E, so it is not just prose", () => {
    const state = reduce(select(createAppState(), "lhs"), { type: "remove" }).state;
    const stops = issueStops(state.tree, validateDocument(state.tree));
    const stop = stops.find((candidate) => candidate.issue.code === "operator-operand");
    expect(stop?.nodeId).toBe("eq");
  });

  it("stays silent on the default quadratic and after an undo", () => {
    const base = createAppState();
    expect(operands(base.tree)).toHaveLength(0);
    const removed = reduce(select(base, "lhs"), { type: "remove" }).state;
    expect(operands(removed.tree)).toHaveLength(1);
    const undone = reduce(removed, { type: "undo" }).state;
    expect(rootChildren(undone.tree)).toEqual(rootChildren(buildQuadratic()));
    expect(operands(undone.tree)).toHaveLength(0);
  });

  it("reports a trailing operator, which has no right operand", () => {
    let tree = createTree({ id: "r", kind: "Row", pack: "algebra" });
    tree = insertChild(tree, "r", { id: "t", kind: "Term", pack: "algebra", value: "x" });
    tree = insertChild(tree, "r", { id: "op", kind: "Op", pack: "algebra", value: "+" });
    const issues = validateOperatorOperands(tree).issues;
    expect(issues).toHaveLength(1);
    expect(issues[0].nodeId).toBe("op");
    expect(issues[0].message).toMatch(/has no right operand/);
    expect(issues[0].meta?.side).toBe("right");
  });

  it("does not flag a leading minus or plus, which students type as a sign", () => {
    for (const sign of ["-", "+"]) {
      let tree = createTree({ id: "r", kind: "Row", pack: "algebra" });
      tree = insertChild(tree, "r", { id: "op", kind: "Op", pack: "algebra", value: sign });
      tree = insertChild(tree, "r", { id: "five", kind: "Term", pack: "algebra", value: "5" });
      expect(validateOperatorOperands(tree).issues).toHaveLength(0);
    }
  });

  it("does not reach into a fraction, whose children are positional not ordered", () => {
    const tree = buildQuadratic();
    const fracIssues = validateOperatorOperands(tree).issues.filter(
      (issue) => issue.meta?.parent === "frac",
    );
    expect(fracIssues).toHaveLength(0);
  });

  it("still leaves a populated document with nothing to report", () => {
    let tree = createTree({ id: "r", kind: "Row", pack: "algebra" });
    tree = insertChild(tree, "r", { id: "a", kind: "Term", pack: "algebra", value: "x" });
    tree = insertChild(tree, "r", { id: "op", kind: "Op", pack: "algebra", value: "=" });
    tree = insertChild(tree, "r", { id: "b", kind: "Term", pack: "algebra", value: "0" });
    expect(validateOperatorOperands(tree).issues).toHaveLength(0);
    expect(validateDocument(tree).issues.filter((i) => i.code === "operator-operand")).toHaveLength(0);
  });
});

/** Children of a tree's root row. `StaveTree` keeps the root id in `root`. */
function rootChildren(tree: StaveTree): string[] {
  return tree.nodes[tree.root].children;
}
