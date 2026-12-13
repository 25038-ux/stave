/**
 * Pass 204: the value field could clear a base out from under its script.
 *
 * Baseline measured before the fix (quadratic fixture, `reduce` directly, all
 * three exporters read):
 *   select `term x` (which carries `Sup 2`), commit an empty value ->
 *   `<msup><mrow/><mn>2</mn></msup>`, LaTeX `^{2}`, alt text
 *   "To the power of 2 minus ...", `validateDocument` reported **no issues**,
 *   and the announcement was "term. Value cleared." with no mention of the
 *   exponent that survived. The insert path already refuses to build that
 *   shape ("an exponent of nothing", Pass 71), so the value field was the last
 *   door onto a document whose export and speech both lost the base.
 *
 * These tests pin the refusal, the unchanged document, the surviving-script
 * sentence on a real base edit, and the two neighbouring behaviours that must
 * keep working (an unscripted term still clears; a script's own value is not a
 * base). They are reducer-level checks, not a claim about screen-reader output.
 */
import { describe, expect, it } from "vitest";
import { createAppState, reduce } from "../src/ui/app";
import type { AppState } from "../src/ui/app";
import { buildQuadratic, createTree, findNode, insertChild } from "../src/core/tree";
import type { StaveTree } from "../src/core/types";
import { toAltText, toLaTeX, toMathML } from "../src/core/export";
import { validateDocument } from "../src/core/validate";

/** `Term x { Sup 2 }` as the quadratic fixture builds it. */
/** The reducer's own speech line; tests never read it through the DOM. */
function said(out: { announcement: { text: string } | null }): string {
  return out.announcement?.text ?? "";
}

/** Where the mirror would put the haptic class for this transition. */
function haptic(out: { announcement: { hapticClass?: string | null } | null }): string | undefined {
  return out.announcement?.hapticClass ?? undefined;
}

function quadratic(): AppState {
  return createAppState({ tree: buildQuadratic() });
}

function baseTerm(state: AppState): string {
  const term = Object.values(state.tree.nodes).find(
    (node) => node.kind === "Term" && node.value === "x" && node.children.length > 0,
  );
  if (!term) throw new Error("fixture is missing the scripted base term");
  return term.id;
}

function select(state: AppState, nodeId: string): AppState {
  return reduce(state, { type: "select", nodeId }).state;
}

describe("review-204: clearing a base that carries a script", () => {
  it("refuses and leaves the document untouched", () => {
    const start = quadratic();
    const id = baseTerm(start);
    const before = toLaTeX(start.tree);
    const out = reduce(select(start, id), { type: "set-value", value: "" });

    expect(out.state.tree).toBe(start.tree);
    expect(toLaTeX(out.state.tree)).toBe(before);
    expect(out.state.tree.nodes[id].value).toBe("x");
    expect(haptic(out)).toBe("error");
    expect(said(out)).toContain("was not cleared");
    expect(said(out)).toContain("exponent 2");
    // The recovery cue names an action that exists: change the base, or remove
    // the script (removal of a script is allowed by the reducer).
    expect(said(out)).toContain("Type a new base value");
  });

  it("does not spend an undo step on the refusal", () => {
    const start = quadratic();
    const out = reduce(select(start, baseTerm(start)), { type: "set-value", value: "" });
    const undone = reduce(out.state, { type: "undo" });
    expect(undone.state.tree).toBe(start.tree);
    expect(said(undone)).toContain("No earlier edit");
  });

  it("still exports a base after a refused clear", () => {
    const start = quadratic();
    const out = reduce(select(start, baseTerm(start)), { type: "set-value", value: "" });
    expect(toMathML(out.state.tree)).toContain("<msup><mi>x</mi><mn>2</mn></msup>");
    expect(toLaTeX(out.state.tree)).toContain("x^{2}");
    expect(toAltText(out.state.tree)).not.toContain("To the power of 2 minus");
  });

  it("names the script that survives a real base edit", () => {
    const start = quadratic();
    const id = baseTerm(start);
    const out = reduce(select(start, id), { type: "set-value", value: "y" });

    expect(out.state.tree.nodes[id].value).toBe("y");
    expect(out.state.tree.nodes[id].children).toEqual(start.tree.nodes[id].children);
    expect(said(out)).toContain("The exponent 2 stays attached.");
    expect(toLaTeX(out.state.tree)).toContain("y^{2}");
    // Speech and export now agree about the same node.
    expect(toAltText(out.state.tree)).toContain("Y to the power of 2");

    const undone = reduce(out.state, { type: "undo" });
    expect(undone.state.tree.nodes[id].value).toBe("x");
  });

  it("uses a plural sentence when two scripts are attached", () => {
    let tree: StaveTree = createTree({ id: "r", kind: "Row", pack: "algebra" });
    tree = insertChild(tree, "r", { id: "t", kind: "Term", pack: "algebra", value: "x" });
    tree = insertChild(tree, "t", { id: "sup", kind: "Sup", pack: "algebra", value: "2" });
    tree = insertChild(tree, "t", { id: "sub", kind: "Sub", pack: "algebra", value: "1" });
    const start = createAppState({ tree });

    const cleared = reduce(select(start, "t"), { type: "set-value", value: "" });
    expect(said(cleared)).toContain("the exponent 2 and the subscript 1");
    expect(cleared.state.tree.nodes.t.value).toBe("x");

    const renamed = reduce(select(start, "t"), { type: "set-value", value: "y" });
    expect(said(renamed)).toContain("The exponent 2 and the subscript 1 stay attached.");
    expect(renamed.state.tree.nodes.sup.value).toBe("2");
    expect(renamed.state.tree.nodes.sub.value).toBe("1");
  });

  it("still clears an unscripted term", () => {
    const start = quadratic();
    const plain = Object.values(start.tree.nodes).find(
      (node) => node.kind === "Term" && node.value === "6",
    );
    if (!plain) throw new Error("fixture is missing the constant term");
    const out = reduce(select(start, plain.id), { type: "set-value", value: "" });
    expect(out.state.tree.nodes[plain.id].value).toBeUndefined();
    expect(said(out)).toContain("Value cleared");
    expect(haptic(out)).not.toBe("error");
  });

  it("still clears a script's own value, which is not a base", () => {
    const start = quadratic();
    const id = baseTerm(start);
    const script = findNode(start.tree, start.tree.nodes[id].children[0]);
    expect(script?.kind).toBe("Sup");
    const out = reduce(select(start, script!.id), { type: "set-value", value: "" });
    expect(said(out)).toContain("Value cleared");
    expect(said(out)).not.toContain("base that");
    expect(findNode(out.state.tree, id)?.value).toBe("x");
  });

  it("keeps the document valid across the refused path", () => {
    const start = quadratic();
    const out = reduce(select(start, baseTerm(start)), { type: "set-value", value: "" });
    const after = validateDocument(out.state.tree).issues;
    const before = validateDocument(start.tree).issues;
    expect(after.map((issue) => `${issue.severity}/${issue.code}`)).toEqual(
      before.map((issue) => `${issue.severity}/${issue.code}`),
    );
  });
});
