import { describe, expect, it } from "vitest";
import { buildQuadratic, createTree, insertChild } from "../src/core/tree";
import type { Node, StaveTree } from "../src/core/types";
import { validateDocument, validateMechanics } from "../src/core/validate";
import { createAppState, reduce, reportFor } from "../src/ui/app";
import { validationSummary } from "../src/ui/describe";

/**
 * Pass 82 regression: the mechanics mass check could only fire on a node that
 * carried `meta.quantity === "mass"`, and no authoring path writes that meta —
 * palette insertion records kind and value only. Measured before the change,
 * a document built the way the palette builds it (`0` Term, then `kg` Unit)
 * reported `canSimulate: true` with no issues at all, so the acceptance check
 * "mech rejects m <= 0 accessibly" was unreachable from the editor.
 */

type Part = Pick<Node, "kind"> & { value?: string; meta?: Record<string, unknown> };

function mechDoc(...parts: Part[]): StaveTree {
  let tree = createTree({ id: "doc", kind: "Row", pack: "mech" });
  parts.forEach((part, index) => {
    tree = insertChild(tree, "doc", {
      id: `n${index}`,
      kind: part.kind,
      pack: "mech",
      ...(part.value === undefined ? {} : { value: part.value }),
      ...(part.meta === undefined ? {} : { meta: part.meta }),
    });
  });
  return tree;
}

const massIssues = (tree: StaveTree) =>
  validateMechanics(tree).issues.filter((issue) => issue.code === "mech-mass-nonpositive");

describe("review 82: an authored quantity with a kg unit is a mass", () => {
  it("warns on the palette-built `0 kg` pair and disables simulation", () => {
    const tree = mechDoc({ kind: "Term", value: "0" }, { kind: "Unit", value: "kg" });
    const report = validateMechanics(tree);
    expect(report.canSimulate).toBe(false);
    const issue = report.issues.find((i) => i.code === "mech-mass-nonpositive");
    expect(issue?.severity).toBe("warning");
    // The number is the value to fix, so the cursor lands on it, not the unit.
    expect(issue?.nodeId).toBe("n0");
    expect(issue?.message).toMatch(/greater than zero/i);
    expect(issue?.accessibleMessage).toMatch(/greater than zero/i);
    expect(issue?.accessibleMessage).toMatch(/keep editing/i);
  });

  it("accepts a positive authored mass without a warning", () => {
    for (const value of ["5", "0.5", "1e3", "+3"]) {
      const tree = mechDoc({ kind: "Term", value }, { kind: "Unit", value: "kg" });
      expect(massIssues(tree)).toEqual([]);
      expect(validateMechanics(tree).canSimulate).toBe(true);
    }
  });

  it("warns on zero, negative and pasted unicode-minus authored masses", () => {
    for (const value of ["0", "-2", "\u22120.5", "\uff0d1"]) {
      const tree = mechDoc({ kind: "Term", value }, { kind: "Unit", value: "kg" });
      expect(massIssues(tree).map((issue) => issue.nodeId)).toEqual(["n0"]);
      expect(validateMechanics(tree).canSimulate).toBe(false);
    }
  });

  it("reads a quantity typed into one term value", () => {
    const bad = mechDoc({ kind: "Term", value: "0 kg" });
    expect(massIssues(bad)).toHaveLength(1);
    expect(validateMechanics(bad).canSimulate).toBe(false);

    const alsoBad = mechDoc({ kind: "Term", value: "\u22122kg" });
    expect(validateMechanics(alsoBad).canSimulate).toBe(false);

    const good = mechDoc({ kind: "Term", value: "72 kg" });
    expect(massIssues(good)).toEqual([]);
    expect(validateMechanics(good).canSimulate).toBe(true);
  });

  it("does not invent a mass for a bare number, another unit or a symbol", () => {
    const bare = mechDoc({ kind: "Term", value: "0" });
    expect(massIssues(bare)).toEqual([]);

    const acceleration = mechDoc({ kind: "Term", value: "0" }, { kind: "Unit", value: "m/s^2" });
    expect(massIssues(acceleration)).toEqual([]);

    const symbol = mechDoc({ kind: "Term", value: "m" }, { kind: "Unit", value: "kg" });
    expect(massIssues(symbol)).toEqual([]);
    expect(validateMechanics(symbol).canSimulate).toBe(true);
  });

  it("leaves a composite `kg m/s^2` quantity alone, since it is not a lone mass", () => {
    const force = mechDoc(
      { kind: "Term", value: "0" },
      { kind: "Unit", value: "kg" },
      { kind: "Unit", value: "m/s^2" },
    );
    expect(massIssues(force)).toEqual([]);
    expect(validateMechanics(force).canSimulate).toBe(true);

    const asOneToken = mechDoc({ kind: "Term", value: "0 kg m/s^2" });
    expect(massIssues(asOneToken)).toEqual([]);
  });

  it("reports a mass once when it is both declared and adjacent to kg", () => {
    const tree = mechDoc(
      { kind: "Term", value: "0", meta: { quantity: "mass" } },
      { kind: "Unit", value: "kg" },
    );
    const issues = massIssues(tree);
    expect(issues).toHaveLength(1);
    expect(issues[0].nodeId).toBe("n0");
  });

  it("finds an authored mass inside a group", () => {
    let tree = createTree({ id: "doc", kind: "Row", pack: "mech" });
    tree = insertChild(tree, "doc", { id: "g", kind: "Group", pack: "mech" });
    tree = insertChild(tree, "g", { id: "zero", kind: "Term", pack: "mech", value: "0" });
    tree = insertChild(tree, "g", { id: "kg", kind: "Unit", pack: "mech", value: "kg" });
    expect(massIssues(tree).map((issue) => issue.nodeId)).toEqual(["zero"]);
  });
});

describe("review 82: the authored mass warning reaches the author", () => {
  it("keeps the document valid but not simulatable", () => {
    const report = validateDocument(mechDoc({ kind: "Term", value: "0" }, { kind: "Unit", value: "kg" }));
    expect(report.ok).toBe(true);
    expect(report.canSimulate).toBe(false);
  });

  it("shows the mass warning in the visible validation summary", () => {
    const state = createAppState({ pack: "mech", tree: mechDoc({ kind: "Term", value: "-2" }, { kind: "Unit", value: "kg" }) });
    const summary = validationSummary(reportFor(state));
    expect(summary).toContain("1 warning");
    expect(summary).toMatch(/greater than zero/i);
  });

  it("appears after an edit, through the reducer the UI uses", () => {
    let state = createAppState({ pack: "mech", tree: mechDoc({ kind: "Term", value: "5" }, { kind: "Unit", value: "kg" }) });
    expect(reportFor(state).canSimulate).toBe(true);
    state = reduce(state, { type: "set-value", nodeId: "n0", value: "0" }).state;
    expect(reportFor(state).canSimulate).toBe(false);
    expect(validationSummary(reportFor(state))).toMatch(/greater than zero/i);
  });

  it("leaves the algebra demo simulatable with no mechanics warnings", () => {
    const report = validateDocument(buildQuadratic());
    expect(report.canSimulate).toBe(true);
    expect(report.issues.map((issue) => issue.code)).not.toContain("mech-mass-nonpositive");
  });
});
