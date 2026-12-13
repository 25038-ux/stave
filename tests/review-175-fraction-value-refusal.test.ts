import { describe, expect, it } from "vitest";
import { createAppState, reduce } from "../src/ui/app";
import type { AppState } from "../src/ui/app";
import { findNode, insertChild } from "../src/core/tree";
import type { Node } from "../src/core/types";
import { exportTree } from "../src/core/export";
import { valueEditorPrompt } from "../src/ui/describe";
import { focusNode } from "../src/core/cursor";

/**
 * Pass 175 regression: the fraction silently swallowed a committed value.
 *
 * Measured on the shipped bundle before the fix (real Chromium against dist/):
 * `Shift+Enter` to the numerator, `Escape`, `F`, type `9`, `Enter` on the
 * fraction announced "fraction 9. Value set to 9. 1 edit to undo. U takes back:
 * changed fraction to 9" and enabled the Undo (1) button, while the rendered
 * expression, the MathML `\frac{5}{1}`, the LaTeX, the alt text
 * ("fraction numerator 5 over denominator 1") and the graph kept the old
 * fraction. The value went nowhere and the undo entry went somewhere.
 *
 * The pass-156 guard already refuses values on containers whose glyph the
 * container draws; the fraction is the third such kind, but its value is not
 * even drawn in place of the bar, so its consequence sentence says the value
 * would be stored and read by nothing rather than "would replace the bar".
 */

function quadratic(): { state: AppState; fracId: string; numId: string } {
  const state = createAppState({ pack: "algebra" });
  const frac = Object.values(state.tree.nodes).find((node) => node.kind === "Frac");
  expect(frac, "the demo quadratic still contains its fraction").toBeTruthy();
  const num = frac!.children.map((id) => findNode(state.tree, id)).find((child) => !!child)!;
  return { state, fracId: frac!.id, numId: num.id };
}

describe("pass 175: a fraction has no value of its own", () => {
  it("refuses a value on the fraction and leaves the document, exports and undo alone", () => {
    const { state, fracId } = quadratic();
    const before = exportTree(state.tree);
    const out = reduce(state, { type: "set-value", nodeId: fracId, value: "9" });

    expect(out.state.tree.nodes[fracId]?.value, "no value may be stored on the fraction").toBeUndefined();
    expect(out.state.tree).toBe(state.tree);
    expect(exportTree(out.state.tree)).toEqual(before);

    const message = out.state.speechLine;
    expect(message).toContain("fraction bar");
    expect(message).toContain("numerator and denominator");
    expect(message).toContain("never drawn, spoken or exported");
    expect(message).toContain("Set the value on a part inside the fraction instead");
    // The old line claimed the edit happened and offered to undo it.
    expect(message).not.toContain("Value set to");
    expect(message).not.toContain("edit to undo");
    expect(out.announcement?.hapticClass).toBe("error");
  });

  it("still edits the numerator inside the fraction", () => {
    const { state, numId } = quadratic();
    const out = reduce(state, { type: "set-value", nodeId: numId, value: "7" });
    expect(out.state.tree.nodes[numId]?.value).toBe("7");
    expect(out.state.speechLine).toContain("Value set to 7");
    const exported = exportTree(out.state.tree);
    expect(exported.mathml).toContain("<mfrac>");
    expect(exported.mathml).toContain("<mn>7</mn>");
    expect(exported.altText).toContain("fraction numerator 7");
  });

  it("keeps the repair path open for a value that arrived in a saved tree", () => {
    const { state, fracId } = quadratic();
    const legacy: AppState = {
      ...state,
      tree: {
        ...state.tree,
        nodes: { ...state.tree.nodes, [fracId]: { ...state.tree.nodes[fracId]!, value: "9" } },
      },
    };
    const cleared = reduce(legacy, { type: "set-value", nodeId: fracId, value: "" });
    expect(cleared.state.tree.nodes[fracId]?.value).toBeUndefined();
    expect(cleared.state.speechLine).toContain("Value cleared");
  });

  it("names the fraction when the value field opens on it, so the refusal is not a surprise", () => {
    const { state, fracId } = quadratic();
    const line = valueEditorPrompt(state.tree, focusNode(state.tree, fracId));
    expect(line).toMatch(/^fraction\./);
  });

  it("leaves the pass-156 wording alone on a group, which draws the value it cannot export", () => {
    // The root of the demo document is a Row, and a Row's own value *is*
    // exported, so the surviving pass-156 guard is checked on a group instead:
    // its brackets come from the container, so nothing is stored there either.
    const base = createAppState({ pack: "algebra" });
    const group: Node = { id: "group-175", kind: "Group", pack: "algebra", parent: null, children: [] } as Node;
    const tree = insertChild(base.tree, base.tree.root, group);
    const out = reduce({ ...base, tree }, { type: "set-value", nodeId: "group-175", value: "[" });
    expect(out.state.tree.nodes["group-175"]?.value).toBeUndefined();
    expect(out.state.speechLine).toContain("would replace the opening bracket");
    expect(out.state.speechLine).toContain("exported nowhere");
  });
});
