import { describe, expect, it } from "vitest";
import { createAppState, reduce } from "../src/ui/app";
import { buildQuadratic, createTree, findNode } from "../src/core/tree";
import { toAltText, toLaTeX, toMathML } from "../src/core/export";

/**
 * Pass 71 feature discovery: the insert action only ever appended to the
 * selected node's *parent*, so choosing "Superscript" with the term `x`
 * selected produced a floating script beside the term instead of an exponent
 * of it. `buildQuadratic` and both exporters agree that a script lives in the
 * base node's children (`<msup><mi>x</mi><mn>2</mn></msup>`), while the
 * editor-written shape exported `<msup><mrow></mrow><mn>2</mn></msup>` — an
 * exponent of nothing — and said "exponent inserted into row".
 *
 * These tests drive the reducer and the real exporters. Browser rendering and
 * assistive-technology output remain NOTRUN.
 */

const SUP = { type: "insert", kind: "Sup" } as const;
const SUB = { type: "insert", kind: "Sub" } as const;

describe("review 71: a script attaches to its base", () => {
  it("puts a superscript on the selected term and exports a real base", () => {
    const start = createAppState({ tree: buildQuadratic(), cursorId: "x" });
    const next = reduce(start, SUP).state;
    // The demo fixture already has `sup2` on `lhsTerm`, so target the new node
    // by its base instead of taking the first Sup in the document.
    const sup = Object.values(next.tree.nodes).find(
      (node) => node.kind === "Sup" && node.parent === "x",
    );
    expect(sup).toBeTruthy();
    expect(sup?.parent).toBe("x");

    // The demo row no longer holds a script as a peer of the terms.
    const lhs = findNode(next.tree, "lhs");
    expect(lhs?.children.map((id) => findNode(next.tree, id)?.kind)).not.toContain("Sup");

    const mathml = toMathML(next.tree);
    expect(mathml).toContain("<msup><mi>x</mi><mn>2</mn></msup>");
    // An empty base is the bug this pass removes.
    expect(mathml).not.toContain("<msup><mrow></mrow>");
    expect(toLaTeX(next.tree)).toContain("x^{2}");
    expect(toAltText(next.tree)).toContain("to the power of 2");
  });

  it("names the base in the announcement and focuses the exponent", () => {
    const start = createAppState({ tree: buildQuadratic(), cursorId: "x" });
    const next = reduce(start, SUP);
    const text = next.announcement?.text ?? "";
    expect(text).toContain("term x");
    expect(text).not.toContain("inserted into row");
    const focused = findNode(next.state.tree, next.state.cursor.nodeId);
    expect(focused?.kind).toBe("Term");
    expect(focused?.value).toBe("2");
  });

  it("refuses a second exponent without changing the tree or the undo stack", () => {
    const first = reduce(createAppState({ tree: buildQuadratic(), cursorId: "x" }), SUP).state;
    const second = reduce({ ...first, cursor: { ...first.cursor, nodeId: "x" } }, SUP);
    expect(second.state.tree).toBe(first.tree);
    expect(second.state.history).toHaveLength(first.history.length);
    expect(second.announcement?.text).toMatch(/already has an exponent/i);
    expect(second.announcement?.text).toMatch(/nothing was inserted/i);
  });

  it("refuses a script on a selection that cannot carry one", () => {
    // `num` is a Term (5 in 5/1) and may legitimately carry an exponent, so the
    // non-carriers here are rows, an operator and a fraction.
    for (const cursorId of ["quad", "lhs", "eq", "frac"]) {
      const start = createAppState({ tree: buildQuadratic(), cursorId });
      const next = reduce(start, SUP);
      expect(next.state.tree).toBe(start.tree);
      expect(next.state.cursor.nodeId).toBe(cursorId);
      expect(next.announcement?.text).toMatch(/select the term/i);
      expect(next.state.history).toHaveLength(0);
    }
  });

  it("applies the same rule to a subscript and a charge", () => {
    const start = createAppState({ tree: buildQuadratic(), cursorId: "x" });
    const sub = reduce(start, SUB).state;
    expect(Object.values(sub.tree.nodes).find((n) => n.kind === "Sub")?.parent).toBe("x");
    // The scaffold keeps a Term inside the script node so the exponent stays
    // value-editable, so assert the base is real rather than the exact nesting.
    const subMathML = toMathML(sub.tree);
    expect(subMathML).toContain("<msub><mi>x</mi>");
    expect(subMathML).not.toContain("<msub><mrow></mrow>");

    const charge = reduce(start, { type: "insert", kind: "Charge", value: "+1" }).state;
    expect(Object.values(charge.tree.nodes).find((n) => n.kind === "Charge")?.parent).toBe("x");
    const mathml = toMathML(charge.tree);
    // The charge script goes through `chargeScript`, which tokenises "+1" into
    // <mo>+</mo><mn>1</mn>, so assert the tokens and the real base.
    expect(mathml).toContain("<msup><mrow><mi>x</mi></mrow>");
    expect(mathml).toContain("<mo>+</mo>");
    expect(mathml).toContain("<mn>1</mn>");
  });

  it("authors x squared from a blank document and undoes it", () => {
    let state = createAppState({ tree: createTree({ id: "doc", kind: "Row", pack: "algebra" }) });
    state = reduce(state, { type: "insert", kind: "Term", value: "x" }).state;
    state = reduce(state, SUP).state;
    const mathml = toMathML(state.tree);
    expect(mathml).toContain("<msup><mi>x</mi>");
    expect(mathml).toContain("<mn>2</mn>");
    expect(mathml).not.toContain("<msup><mrow></mrow>");
    const undone = reduce(state, { type: "undo" }).state;
    expect(toMathML(undone.tree)).not.toContain("<msup>");
    expect(findNode(undone.tree, undone.tree.root)?.children).toHaveLength(1);
  });
});
