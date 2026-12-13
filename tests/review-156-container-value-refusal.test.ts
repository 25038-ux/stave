import { describe, expect, it } from "vitest";
import { createAppState, reduce } from "../src/ui/app";
import type { AppState } from "../src/ui/app";
import { insertChild } from "../src/core/tree";
import { exportTree } from "../src/core/export";
import type { Node } from "../src/core/types";

/**
 * Pass 156 regression: a structural container draws its own glyph, so a value
 * committed on it reaches no exporter.
 *
 * Measured before the fix (reducers driven directly, exports read from
 * `exportTree`): with a root holding the term `x` selected, committing the
 * value `3` stored `Root { value: "3" }`, announced "root 3. Value set to 3.
 * Validation changed: 1 new warning ... two values ... read and exported as
 * one run-together number 03", and left MathML at `<msqrt>x</msqrt>`, LaTeX at
 * `\sqrt{x}` and the alt text at "square root of x". A group took `[` the same
 * way and kept exporting `(x)`. On the rendered surface the value is drawn in
 * place of the glyph (`value || "√"`, `value || "("` in src/ui/math.ts), so the
 * only place the typed value appeared was the place where it misrepresents the
 * document.
 *
 * The guard is one table (`GLYPH_CONTAINERS`) read by the `set-value` reducer,
 * so the value field and the `=` / `-` steppers refuse in the same words.
 */

function base(pack: "algebra" | "chem" = "algebra"): AppState {
  return createAppState({ pack });
}

/** A root holding one term, standing after the demo equation. */
function withRoot(): { state: AppState; rootId: string; termId: string } {
  const state = base();
  let tree = insertChild(state.tree, state.tree.root, {
    id: "root-1",
    kind: "Root",
    pack: "algebra",
  } as Node);
  tree = insertChild(tree, "root-1", { id: "root-term", kind: "Term", value: "x", pack: "algebra" } as Node);
  return { state: { ...state, tree }, rootId: "root-1", termId: "root-term" };
}

function withGroup(): { state: AppState; groupId: string } {
  const state = base();
  let tree = insertChild(state.tree, state.tree.root, {
    id: "group-1",
    kind: "Group",
    pack: "algebra",
  } as Node);
  tree = insertChild(tree, "group-1", { id: "group-term", kind: "Term", value: "x", pack: "algebra" } as Node);
  return { state: { ...state, tree }, groupId: "group-1" };
}

describe("pass 156: a container's glyph is not its value", () => {
  it("refuses a value on a root and leaves the document and its exports untouched", () => {
    const { state, rootId, termId } = withRoot();
    const before = exportTree(state.tree);
    const out = reduce(state, { type: "set-value", nodeId: rootId, value: "3" });

    expect(out.state.tree.nodes[rootId]?.value, "no value may be stored on the root").toBeUndefined();
    expect(out.state.tree.nodes[termId]?.value).toBe("x");
    expect(exportTree(out.state.tree)).toEqual(before);
    expect(out.state.tree).toBe(state.tree);

    const message = out.state.speechLine;
    expect(message).toContain("radical sign");
    expect(message).toContain("radicand");
    expect(message).toContain("exported nowhere");
    expect(message).toContain("Set the value on a part inside the root instead");
    // The old line claimed the edit happened and invented a validation warning
    // about two numbers that no export contains.
    expect(message).not.toContain("Value set to");
    expect(message).not.toContain("Validation changed");
    expect(out.announcement?.hapticClass).toBe("error");
  });

  it("refuses a value on a group, which would replace the opening bracket only", () => {
    const { state, groupId } = withGroup();
    const out = reduce(state, { type: "set-value", nodeId: groupId, value: "[" });

    expect(out.state.tree.nodes[groupId]?.value).toBeUndefined();
    expect(exportTree(out.state.tree).mathml).toContain("<mo stretchy=\"true\">(</mo>");
    const message = out.state.speechLine;
    expect(message).toContain("brackets");
    expect(message).toContain("exported nowhere");
    expect(message).not.toContain("Value set to");
    expect(out.announcement?.hapticClass).toBe("error");
  });

  it("still lets the author set the value of the part inside the container", () => {
    const { state, termId } = withRoot();
    const out = reduce(state, { type: "set-value", nodeId: termId, value: "9" });

    expect(out.state.tree.nodes[termId]?.value).toBe("9");
    expect(out.state.speechLine).toContain("Value set to 9");
    expect(exportTree(out.state.tree).mathml).toContain("<msqrt>");
    expect(exportTree(out.state.tree).mathml).toContain("<mn>9</mn>");
    expect(exportTree(out.state.tree).altText).toContain("square root of 9");
  });

  it("keeps the repair path open: a value that arrived in the tree can be cleared", () => {
    const { state, rootId } = withRoot();
    const legacy: AppState = {
      ...state,
      tree: {
        ...state.tree,
        nodes: { ...state.tree.nodes, [rootId]: { ...state.tree.nodes[rootId]!, value: "3" } },
      },
    };
    // The stray value is invisible to every exporter (documented engineering
    // proxy: the string comparison, not a rendered check).
    expect(exportTree(legacy.tree).mathml).toContain("<msqrt><mrow><mi>x</mi></mrow></msqrt>");

    const cleared = reduce(legacy, { type: "set-value", nodeId: rootId, value: "" });
    expect(cleared.state.tree.nodes[rootId]?.value).toBeUndefined();
    expect(cleared.state.speechLine).toContain("Value cleared");
  });

  it("refuses the same commit when it arrives through the `=` stepper", () => {
    const { state, rootId } = withRoot();
    const legacy: AppState = {
      ...state,
      tree: {
        ...state.tree,
        nodes: { ...state.tree.nodes, [rootId]: { ...state.tree.nodes[rootId]!, value: "3" } },
      },
    };
    // main.ts steps a value and hands the result to this same reducer.
    const out = reduce(legacy, { type: "set-value", nodeId: rootId, value: "4" });
    expect(out.state.tree.nodes[rootId]?.value).toBe("3");
    expect(out.state.speechLine).toContain("exported nowhere");
    expect(out.state.speechLine).toContain("It is still 3");
  });

  it("does not refuse value kinds that the exporters do read", () => {
    const state = base("chem");
    // A Row's own value is exported as text by all three exporters, so the
    // guard must stay narrow to the glyph containers.
    const tree = insertChild(state.tree, state.tree.root, { id: "row-1", kind: "Row", pack: "chem" } as Node);
    const out = reduce({ ...state, tree }, { type: "set-value", nodeId: "row-1", value: "K" });
    expect(out.state.tree.nodes["row-1"]?.value).toBe("K");
    expect(exportTree(out.state.tree).mathml).toContain("<mtext>K</mtext>");
  });
});
