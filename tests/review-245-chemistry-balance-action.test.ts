import { describe, expect, it } from "vitest";
import {
  balanceProposal,
  chemistryStudioFor,
  stepCoefficient,
} from "../src/core/chemistry-studio";
import {
  buildChemistryExample,
  createTree,
  insertChild,
} from "../src/core/tree";
import { createAppState, reduce } from "../src/ui/app";

/**
 * Pass 245: the chemistry studio can now find one exact whole-number balance
 * and write it as a single undoable edit. These tests pin the mathematical
 * limits as well as the happy path: the solver must refuse ambiguous and
 * impossible reactions rather than quietly choosing an answer.
 */

function term(
  tree: ReturnType<typeof createTree>,
  id: string,
  parent: string,
  value: string,
  sub?: string,
): ReturnType<typeof createTree> {
  const next = insertChild(tree, parent, { id, kind: "Term", pack: "chem", value });
  if (sub) {
    return insertChild(next, id, { id: `${id}-sub`, kind: "Sub", pack: "chem", value: sub });
  }
  return next;
}

function ambiguousReaction(): ReturnType<typeof createTree> {
  let tree = createTree({ id: "row", kind: "Row", pack: "chem" });
  tree = term(tree, "h2", "row", "H", "2");
  tree = insertChild(tree, "row", { id: "plus-r", kind: "Op", pack: "chem", value: "+" });
  tree = term(tree, "o2", "row", "O", "2");
  tree = insertChild(tree, "row", { id: "arrow", kind: "Arrow", pack: "chem", value: "->" });
  tree = term(tree, "water", "row", "H", "2");
  tree = insertChild(tree, "water", { id: "water-o", kind: "Term", pack: "chem", value: "O" });
  tree = insertChild(tree, "row", { id: "plus-p", kind: "Op", pack: "chem", value: "+" });
  tree = term(tree, "o2-product", "row", "O", "2");
  return tree;
}

function impossibleReaction(): ReturnType<typeof createTree> {
  let tree = createTree({ id: "row", kind: "Row", pack: "chem" });
  tree = term(tree, "h2", "row", "H", "2");
  tree = insertChild(tree, "row", { id: "arrow", kind: "Arrow", pack: "chem", value: "->" });
  tree = term(tree, "o2", "row", "O", "2");
  return tree;
}

describe("review 245: exact reaction balance proposal", () => {
  it("finds the smallest whole-number set from the parsed species", () => {
    const tree = buildChemistryExample();
    const model = chemistryStudioFor(tree)!;
    const hydrogen = model.species.find((entry) => entry.formula === "H2")!;
    const raised = stepCoefficient(hydrogen, 1);
    expect(raised.ok).toBe(true);
    const unbalanced = reduce(createAppState({ tree }), {
      type: "set-value",
      nodeId: hydrogen.nodeId,
      value: (raised as { value: string }).value,
    }).state.tree;
    const proposal = balanceProposal(chemistryStudioFor(unbalanced)!.species);

    expect(proposal).toMatchObject({
      ok: true,
      unchanged: false,
      equation: "2H₂ + O₂ → 2H₂O",
    });
    if (!proposal.ok) throw new Error("expected a balance proposal");
    expect(proposal.coefficients.map((entry) => entry.coefficient)).toEqual([2, 1, 2]);
    expect(proposal.coefficients.map((entry) => entry.value)).toEqual(["2H", "O", "2H"]);
    expect(proposal.coefficients.map((entry) => entry.nodeId)).toEqual([
      "chem-h2",
      "chem-o2",
      "chem-water",
    ]);
  });

  it("recognises the existing balanced equation without proposing an edit", () => {
    const model = chemistryStudioFor(buildChemistryExample())!;
    const proposal = balanceProposal(model.species);
    expect(proposal).toMatchObject({ ok: true, unchanged: true });
  });

  it("refuses an ambiguous reaction rather than choosing one possible answer", () => {
    const model = chemistryStudioFor(ambiguousReaction())!;
    const proposal = balanceProposal(model.species);
    expect(proposal).toMatchObject({ ok: false, reason: "ambiguous" });
    if (proposal.ok) throw new Error("expected an ambiguous refusal");
    expect(proposal.message).toContain("more than one independent way");
    expect(proposal.message).toContain("Adjust one coefficient by hand");
  });

  it("refuses a reaction whose elements cannot balance", () => {
    const model = chemistryStudioFor(impossibleReaction())!;
    const proposal = balanceProposal(model.species);
    expect(proposal).toMatchObject({ ok: false, reason: "no-solution" });
    if (proposal.ok) throw new Error("expected a no-solution refusal");
    expect(proposal.message).toContain("cannot balance");
  });
});

describe("review 245: one solver result is one undo step", () => {
  it("stores all coefficient values together and undo restores the whole set", () => {
    const state = createAppState({ tree: buildChemistryExample() });
    const next = reduce(state, {
      type: "set-values",
      edits: [
        { nodeId: "chem-h2", value: "4H" },
        { nodeId: "chem-water", value: "3H" },
      ],
      notice: "Balanced the reaction.",
    }).state;

    expect(next.tree.nodes["chem-h2"]!.value).toBe("4H");
    expect(next.tree.nodes["chem-water"]!.value).toBe("3H");
    expect(next.history).toHaveLength(1);
    expect(next.speechLine).toContain("Balanced the reaction");
    expect(next.speechLine).toContain("then U to undo");

    const undone = reduce(next, { type: "undo" }).state;
    expect(undone.tree.nodes["chem-h2"]!.value).toBe("2H");
    expect(undone.tree.nodes["chem-water"]!.value).toBe("2H");
    expect(undone.history).toHaveLength(0);
  });

  it("rejects the complete batch when one target has disappeared", () => {
    const state = createAppState({ tree: buildChemistryExample() });
    const next = reduce(state, {
      type: "set-values",
      edits: [
        { nodeId: "chem-h2", value: "4H" },
        { nodeId: "missing", value: "2H" },
      ],
    }).state;
    expect(next.tree.nodes["chem-h2"]!.value).toBe("2H");
    expect(next.history).toHaveLength(0);
    expect(next.speechLine).toContain("nothing was changed");
  });
});
