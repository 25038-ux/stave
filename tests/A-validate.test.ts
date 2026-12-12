import { describe, expect, it } from "vitest";
import { buildQuadratic, createTree, insertChild } from "../src/core/tree";
import {
  DEMO_MAX_DEPTH,
  validateChemistry,
  validateDepthBound,
  validateDocument,
  validateMechanics,
  validateUnits,
} from "../src/core/validate";
import type { StaveTree } from "../src/core/types";

function mechTree(mass: string) {
  let tree = createTree({ id: "mech", kind: "Row", pack: "mech" });
  tree = insertChild(tree, "mech", {
    id: "mass",
    kind: "Unit",
    pack: "mech",
    value: mass,
    meta: { quantity: "mass", unit: "kg" },
  });
  return tree;
}

describe("A typed validation", () => {
  it("accepts the quadratic fixture with no errors", () => {
    const report = validateDocument(buildQuadratic());
    expect(report.ok).toBe(true);
    expect(report.issues.filter((i) => i.severity === "error")).toEqual([]);
  });

  it("warns accessibly and disables simulation for mass <= 0", () => {
    for (const mass of ["0", "-2"]) {
      const report = validateMechanics(mechTree(mass));
      expect(report.canSimulate).toBe(false);
      const issue = report.issues.find((i) => i.code === "mech-mass-nonpositive");
      expect(issue?.severity).toBe("warning");
      expect(issue?.nodeId).toBe("mass");
      expect(issue?.message).toMatch(/greater than zero/i);
      expect(issue?.accessibleMessage).toMatch(/keep editing|authoring/i);
    }
    expect(validateMechanics(mechTree("2.5")).canSimulate).toBe(true);
  });

  it("does not block authoring when mechanics mass is invalid", () => {
    const report = validateDocument(mechTree("0"));
    expect(report.ok).toBe(true);
    expect(report.canSimulate).toBe(false);
  });

  it("warns on unbalanced charge but never blocks", () => {
    let tree = createTree({ id: "eq", kind: "Row", pack: "chem" });
    tree = insertChild(tree, "eq", { id: "l", kind: "Group", pack: "chem", meta: { side: "left" } });
    tree = insertChild(tree, "eq", { id: "ar", kind: "Arrow", pack: "chem", value: "->" });
    tree = insertChild(tree, "eq", { id: "r", kind: "Group", pack: "chem", meta: { side: "right" } });
    tree = insertChild(tree, "l", { id: "c1", kind: "Charge", pack: "chem", value: "+1" });
    tree = insertChild(tree, "r", { id: "c2", kind: "Charge", pack: "chem", value: "-1" });
    const balanced = validateChemistry(tree);
    expect(balanced.issues.some((i) => i.code === "chem-charge-unbalanced")).toBe(false);

    const unbalanced = insertChild(tree, "l", { id: "c3", kind: "Charge", pack: "chem", value: "+1" });
    const report = validateChemistry(unbalanced);
    const issue = report.issues.find((i) => i.code === "chem-charge-unbalanced");
    expect(issue?.severity).toBe("warning");
    expect(report.ok).toBe(true);
  });

  it("warns on unit dimension mismatch", () => {
    let tree = createTree({ id: "u", kind: "Row", pack: "mech" });
    tree = insertChild(tree, "u", {
      id: "accel",
      kind: "Unit",
      pack: "mech",
      value: "m/s",
      meta: { dimension: "m/s", expectedDimension: "m/s^2" },
    });
    const issue = validateUnits(tree).issues.find((i) => i.code === "unit-dimension-mismatch");
    expect(issue?.severity).toBe("warning");
    expect(issue?.nodeId).toBe("accel");
  });

  it("reports structural errors and is deterministic", () => {
    const broken: StaveTree = { root: "r", nodes: { r: { id: "r", kind: "Row", parent: null, children: ["ghost"], pack: "algebra" } } };
    const a = validateDocument(broken);
    const b = validateDocument(broken);
    expect(a.ok).toBe(false);
    expect(a).toEqual(b);
  });
});

describe("A bounded navigation depth (engineering-notes A2 correction)", () => {
  function chain(depth: number) {
    let tree = createTree({ id: "n0", kind: "Row", pack: "algebra" });
    for (let i = 1; i <= depth; i += 1) {
      tree = insertChild(tree, `n${i - 1}`, { id: `n${i}`, kind: "Group", pack: "algebra" });
    }
    return tree;
  }

  it("publishes the MVP depth bound and accepts the quadratic fixture", () => {
    expect(DEMO_MAX_DEPTH).toBe(4);
    expect(validateDepthBound(buildQuadratic()).issues).toEqual([]);
    expect(validateDepthBound(chain(4)).issues).toEqual([]);
  });

  it("announces (never blocks) documents deeper than the bound", () => {
    const deep = chain(6);
    const report = validateDepthBound(deep);
    expect(report.ok).toBe(true);
    const issue = report.issues.find((i) => i.code === "depth-beyond-bound");
    expect(issue?.severity).toBe("warning");
    expect(issue?.nodeId).toBe("n5");
    expect(issue?.accessibleMessage).toMatch(/direct search|bound/i);
    expect(validateDocument(deep).ok).toBe(true);
  });

  it("treats a mass quantity on any node kind as simulation-blocking", () => {
    let tree = createTree({ id: "m", kind: "Row", pack: "mech" });
    tree = insertChild(tree, "m", {
      id: "massTerm",
      kind: "Term",
      pack: "mech",
      value: "0",
      meta: { quantity: "mass" },
    });
    const report = validateMechanics(tree);
    expect(report.canSimulate).toBe(false);
    expect(report.issues.map((i) => i.nodeId)).toContain("massTerm");
  });
});
