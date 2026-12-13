import { describe, expect, test } from "vitest";
import { buildChemistryExample, buildQuadratic, validateTreeInvariants } from "../src/core/tree";
import { balanceReaction } from "../src/core/reaction";
import { validateDocument } from "../src/core/validate";
import { createAppState, reduce } from "../src/ui/app";
import { toLaTeX } from "../src/core/export";

/**
 * Pass 98 (feature discovery): the chemistry lexicon had an empty start (C)
 * and the algebra demo, but no document written in its own vocabulary, so no
 * chemistry feedback (atom balance, charges) could fire until a student
 * authored a whole reaction. These tests pin the fixture that the new
 * "Load chemistry example" button puts on screen.
 */
describe("review 98: chemistry example document", () => {
  test("is a valid tree in the chemistry lexicon only", () => {
    const tree = buildChemistryExample();
    expect(validateTreeInvariants(tree).ok).toBe(true);
    for (const node of Object.values(tree.nodes)) {
      expect(node.pack).toBe("chem");
    }
    expect(Object.keys(tree.nodes)).toHaveLength(10);
  });

  test("reads as one balanced reaction", () => {
    const tree = buildChemistryExample();
    const balance = balanceReaction(tree);
    expect(balance).not.toBeNull();
    expect(balance!.left).toEqual({ H: 4, O: 2 });
    expect(balance!.right).toEqual({ H: 4, O: 2 });
    expect(balance!.mismatched).toEqual([]);
    // The balance warning is the only chemistry feedback that can fire; the
    // example must not trip it, or the first thing a visitor hears is a caution.
    expect(validateDocument(tree).issues).toEqual([]);
  });

  test("exports subscripts and the arrow, not raw markers", () => {
    const latex = toLaTeX(buildChemistryExample());
    expect(latex).toContain("_{2}");
    expect(latex).toContain("\\rightarrow");
    expect(latex).not.toContain("->");
  });

  test("loading it switches lexicon, is announced, and is undoable", () => {
    const before = createAppState();
    const loaded = reduce(before, { type: "load-example", example: "chemistry" });
    expect(loaded.state.pack).toBe("chem");
    expect(loaded.state.tree.root).toBe("chem");
    expect(loaded.state.history).toHaveLength(1);
    expect(loaded.announcement?.text).toContain("Chemistry example loaded");
    expect(loaded.announcement?.text).toContain("Press W");
    expect(loaded.announcement?.nodeId).toBe("chem");

    const undone = reduce(loaded.state, { type: "undo" });
    expect(undone.state.pack).toBe("algebra");
    expect(undone.state.tree.root).toBe(buildQuadratic().root);
    expect(undone.state.tree).toEqual(before.tree);
  });
});
