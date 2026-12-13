import { describe, expect, it } from "vitest";
import { buildMechanicsExample, createTree, insertChild } from "../src/core/tree";
import type { Node, StaveTree } from "../src/core/types";
import { validateMechanics } from "../src/core/validate";
import { createAppState, reduce, reportFor } from "../src/ui/app";
import { validationSummary } from "../src/ui/describe";

/**
 * Pass 130 regression: the mass guard (A15) only read the Term's own text, so a
 * sign written as its own palette symbol was invisible. Measured before this
 * change through the shipped reducer, `m = - 2 kg` inserted as
 * `Term:m | Op:= | Op:- | Term:2 | Unit:kg` reported `canSimulate: true` with
 * no issues at all — a negative mass passed the guard silently.
 *
 * The guard now folds a *unary* minus in front of the number into the mass. A
 * binary subtraction (`5 - 2 kg`) is deliberately left alone: the operand in
 * front of the minus means the 2 kg there is still a positive mass.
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

/** Insert nodes at the cursor the way the palette does, one key at a time. */
function authorViaPalette(parts: Part[]): { tree: StaveTree; report: ReturnType<typeof reportFor> } {
  let state = createAppState({ pack: "mech", tree: createTree({ id: "doc", kind: "Row", pack: "mech" }) });
  for (const part of parts) {
    state = reduce(state, { type: "insert", kind: part.kind, value: part.value, pack: "mech" }).state;
  }
  return { tree: state.tree, report: reportFor(state) };
}

/** The id the reducer gave the nth Term carrying `value`. */
function termId(tree: StaveTree, value: string): string {
  const id = Object.keys(tree.nodes).find((key) => {
    const node = tree.nodes[key];
    return node.kind === "Term" && node.value === value;
  });
  if (id === undefined) throw new Error(`no Term valued ${value}`);
  return id;
}

describe("review 130: a minus written as its own symbol is part of the mass", () => {
  it("warns on `m = - 2 kg` authored only from the palette", () => {
    const { tree, report } = authorViaPalette([
      { kind: "Term", value: "m" },
      { kind: "Op", value: "=" },
      { kind: "Op", value: "-" },
      { kind: "Term", value: "2" },
      { kind: "Unit", value: "kg" },
    ]);
    expect(report.canSimulate).toBe(false);
    const issue = report.issues.find((i) => i.code === "mech-mass-nonpositive");
    expect(issue?.severity).toBe("warning");
    // The number is what the author edits, so the cursor lands on it.
    expect(issue?.nodeId).toBe(termId(tree, "2"));
    expect(issue?.message).toContain("-2");
    expect(issue?.accessibleMessage).toContain("-2");
    expect(issue?.accessibleMessage).toMatch(/keep editing/i);
  });

  it("keeps `m = 2 kg` with no sign simulatable", () => {
    for (const sign of [null, "+"] as const) {
      const parts: Part[] = [
        { kind: "Term", value: "m" },
        { kind: "Op", value: "=" },
        { kind: "Term", value: "2" },
        { kind: "Unit", value: "kg" },
      ];
      if (sign !== null) parts.splice(2, 0, { kind: "Op", value: sign });
      const { report } = authorViaPalette(parts);
      expect(report.issues).toEqual([]);
      expect(report.canSimulate).toBe(true);
    }
  });

  it("reads a unicode minus Op the same way", () => {
    const tree = mechDoc(
      { kind: "Term", value: "m" },
      { kind: "Op", value: "=" },
      { kind: "Op", value: "\u2212" },
      { kind: "Term", value: "2" },
      { kind: "Unit", value: "kg" },
    );
    expect(massIssues(tree).map((issue) => issue.nodeId)).toEqual(["n3"]);
    expect(validateMechanics(tree).canSimulate).toBe(false);
  });

  it("leaves a binary subtraction alone, since its 2 kg is still positive", () => {
    const tree = mechDoc(
      { kind: "Term", value: "5" },
      { kind: "Op", value: "-" },
      { kind: "Term", value: "2" },
      { kind: "Unit", value: "kg" },
    );
    expect(massIssues(tree)).toEqual([]);
    expect(validateMechanics(tree).canSimulate).toBe(true);
  });

  it("finds the sign inside a group", () => {
    let tree = createTree({ id: "doc", kind: "Row", pack: "mech" });
    tree = insertChild(tree, "doc", { id: "g", kind: "Group", pack: "mech" });
    tree = insertChild(tree, "g", { id: "minus", kind: "Op", pack: "mech", value: "-" });
    tree = insertChild(tree, "g", { id: "two", kind: "Term", pack: "mech", value: "2" });
    tree = insertChild(tree, "g", { id: "kg", kind: "Unit", pack: "mech", value: "kg" });
    expect(massIssues(tree).map((issue) => issue.nodeId)).toEqual(["two"]);
  });

  it("applies the sign to a quantity typed into one term", () => {
    const negated = mechDoc({ kind: "Op", value: "-" }, { kind: "Term", value: "2 kg" });
    expect(massIssues(negated).map((issue) => issue.nodeId)).toEqual(["n1"]);
    expect(negated && validateMechanics(negated).canSimulate).toBe(false);

    // Double negative is a genuine positive mass: no warning.
    const doubled = mechDoc({ kind: "Op", value: "-" }, { kind: "Term", value: "-2 kg" });
    expect(massIssues(doubled)).toEqual([]);
    expect(validateMechanics(doubled).canSimulate).toBe(true);
  });

  it("shows the signed mass in the visible and spoken summary", () => {
    let state = createAppState({
      pack: "mech",
      tree: mechDoc(
        { kind: "Term", value: "m" },
        { kind: "Op", value: "=" },
        { kind: "Op", value: "-" },
        { kind: "Term", value: "2" },
        { kind: "Unit", value: "kg" },
      ),
    });
    expect(reportFor(state).canSimulate).toBe(false);
    const summary = validationSummary(reportFor(state));
    expect(summary).toContain("1 warning");
    expect(summary).toMatch(/greater than zero/i);

    // Undoing the sign makes the document simulatable again.
    state = reduce(state, { type: "select", nodeId: "n2" }).state;
    state = reduce(state, { type: "remove" }).state;
    expect(reportFor(state).canSimulate).toBe(true);
    expect(validationSummary(reportFor(state))).not.toMatch(/greater than zero/i);
  });

  it("still accepts the shipped mechanics example", () => {
    expect(massIssues(buildMechanicsExample())).toEqual([]);
    expect(validateMechanics(buildMechanicsExample()).canSimulate).toBe(true);
  });
});
