import { describe, expect, it } from "vitest";
import { buildQuadratic, findNode, removeNode } from "../src/core/tree";
import { exportTree } from "../src/core/export";
import { validateDocument, validateFractionOperands } from "../src/core/validate";
import { createAppState, reduce } from "../src/ui/app";

/**
 * Authoring review (pass 37): a fraction's operands are positional, so removing
 * one silently promotes the survivor. The tree invariants only check links and
 * order, so `x^{2}-x\frac{1}{}+6=0` exported with an empty denominator while the
 * status line read "No structural errors. No warnings." Measured claims here:
 * (1) editor removal of a required operand is refused with a recovery cue and
 * leaves the document byte-identical; (2) documents that already carry such a
 * shape are reported as a warning that issue navigation can reach; (3) a normal
 * edit/undo round trip is untouched by the guard.
 */

function selectQuadratic() {
  return createAppState({ cursorId: "frac" });
}

function selectNode(nodeId: string, state = createAppState()) {
  return {...state, cursor: { ...state.cursor, nodeId }};
}

describe("fraction operands: refused removal", () => {
  for (const [slot, id] of [
    ["numerator", "num"],
    ["denominator", "den"],
  ] as const) {
    it(`refuses to remove the ${slot} and says nothing changed`, () => {
      const state = selectNode(id, selectQuadratic());
      const result = reduce(state, { type: "remove" });

      expect(result.state.tree).toBe(state.tree);
      expect(findNode(result.state.tree, id)?.value).toBe(id === "num" ? "5" : "1");
      expect(result.state.history).toEqual(state.history);
      expect(result.announcement?.hapticClass).toBe("error");
      expect(result.announcement?.text).toContain(`The ${slot} is required in a fraction.`);
      expect(result.announcement?.text).toContain("Nothing was removed.");
      // Recovery has to be action-shaped, not just a refusal.
      expect(result.announcement?.text).toContain("Escape");
    });
  }

  it("still allows removing the whole fraction", () => {
    const state = selectQuadratic();
    const result = reduce(state, { type: "remove" });
    expect(findNode(result.state.tree, "frac")).toBeUndefined();
    expect(result.announcement?.hapticClass).toBeNull();
    expect(result.state.history).toHaveLength(1);
  });

  it("names the slot as 'operand' once the fraction arity is already wrong", () => {
    // Simulates a tree that arrived broken (restored or imported document).
    const broken = removeNode(buildQuadratic(), "num");
    const state = { ...createAppState({ tree: broken }), cursor: { ...createAppState().cursor, nodeId: "den" } };
    const result = reduce(state, { type: "remove" });
    expect(result.state.tree).toBe(broken);
    expect(result.announcement?.text).toContain("The operand is required in a fraction.");
  });
});

describe("fraction operands: validation safety net", () => {
  it("warns for a fraction with one child and points at the fraction", () => {
    const tree = removeNode(buildQuadratic(), "num");
    const report = validateFractionOperands(tree);
    expect(report.issues).toHaveLength(1);
    expect(report.issues[0]).toMatchObject({
      code: "fraction-operands",
      severity: "warning",
      nodeId: "frac",
    });
    expect(report.issues[0].message).toContain("only one operand");
    expect(report.ok).toBe(true);
  });

  it("warns for empty and over-full fractions", () => {
    const empty = removeNode(removeNode(buildQuadratic(), "num"), "den");
    expect(validateFractionOperands(empty).issues[0].message).toContain("no numerator or denominator");
    expect(validateFractionOperands(empty).issues[0].nodeId).toBe("frac");

    const full = buildQuadratic();
    const extra = { ...full, nodes: { ...full.nodes, frac: { ...full.nodes.frac, children: [...full.nodes.frac.children, "num"] } } };
    expect(validateFractionOperands(extra).issues[0].message).toContain("3 operands");
  });

  it("stays silent for the intact quadratic", () => {
    expect(validateFractionOperands(buildQuadratic()).issues).toEqual([]);
  });

  it("surfaces the warning through validateDocument without failing the document", () => {
    const report = validateDocument(removeNode(buildQuadratic(), "den"));
    expect(report.issues.some((issue) => issue.code === "fraction-operands")).toBe(true);
    expect(report.ok).toBe(true);
  });

  it("exports the broken shape differently from the intact one", () => {
    // Documents why the guard matters: the survivor is read as the numerator.
    const broken = removeNode(buildQuadratic(), "num");
    expect(exportTree(buildQuadratic()).mathml).toContain(
      "<mfrac><mrow><mn>5</mn></mrow><mrow><mn>1</mn></mrow></mfrac>",
    );
    // The survivor is read as the numerator and the denominator renders empty.
    expect(exportTree(broken).mathml).toContain("<mfrac><mrow><mn>1</mn></mrow><mrow/></mfrac>");
    expect(exportTree(broken).altText).toContain("denominator end fraction");
  });
});

describe("fraction operands: normal editing unaffected", () => {
  it("removes an ordinary sibling and undoes it byte-identically", () => {
    const state = selectNode("six", selectQuadratic());
    const before = exportTree(state.tree);
    const removed = reduce(state, { type: "remove" });
    expect(findNode(removed.state.tree, "six")).toBeUndefined();
    expect(removed.state.history).toHaveLength(1);

    const undone = reduce(removed.state, { type: "undo" });
    expect(exportTree(undone.state.tree)).toEqual(before);
    expect(undone.state.cursor.nodeId).toBe("six");
  });
});
