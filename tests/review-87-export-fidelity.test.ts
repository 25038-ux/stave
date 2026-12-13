import { describe, expect, it } from "vitest";
import type { Node, StaveTree } from "../src/core/types";
import { toAltText, toLaTeX, toMathML } from "../src/core/export";

/**
 * Pass 87 / export fidelity.
 *
 * Reproduced by exporting hand-built trees:
 *
 *   Term "2x" + Sup "2"    <msup><mn>2</mn><mi>x</mi><mn>2</mn></msup>
 *                          three children and, if it rendered at all, x^2 on
 *                          the coefficient; the LaTeX said 2x^{2}
 *   Vector "2v"            <mover> with three children: the arrow was dropped
 *   Frac(1, Unit kg m^2/s^2) alt text read "kg m squared /s squared", losing
 *                          the "unit" kind word inside the denominator
 *   Term "0 <= x"          alt text was "0 \u2264 x": the glyph, not words
 *   x <= y                 LaTeX "x\leqy": TeX reads one control word, so the
 *                          author's expression failed to compile
 *
 * These are serialiser assertions only. No screen reader, browser or LaTeX
 * compiler was run, so this is not evidence of assistive-technology support.
 */

function tree(nodes: Node[], root: string): StaveTree {
  return { root, nodes: Object.fromEntries(nodes.map((node) => [node.id, node])) };
}
function n(
  id: string,
  kind: Node["kind"],
  parent: string | null,
  value?: string,
  children: string[] = [],
): Node {
  return { id, kind, parent, children, pack: "algebra", ...(value === undefined ? {} : { value }) };
}

describe("export fidelity: script arity", () => {
  it("binds an attached Sup to the last token, not the whole coefficient", () => {
    const t = tree([n("r", "Row", null, undefined, ["t"]), n("t", "Term", "r", "2x", ["s"]), n("s", "Sup", "t", "2")], "r");
    const mml = toMathML(t);
    expect(mml).toContain("<mn>2</mn><msup><mi>x</mi><mn>2</mn></msup>");
    expect(mml).not.toContain("<msup><mn>2</mn><mi>x</mi>");
    expect(toLaTeX(t)).toBe("2x^{2}");
  });

  it("gives a vector mover exactly two children so the arrow survives", () => {
    const t = tree([n("r", "Row", null, undefined, ["v"]), n("v", "Vector", "r", "2v")], "r");
    expect(toMathML(t)).toContain('<mover><mrow><mn>2</mn><mi>v</mi></mrow><mo stretchy="true">&#x2192;</mo></mover>');
    expect(toLaTeX(t)).toBe("\\vec{2v}");
  });
});

describe("export fidelity: speech", () => {
  it("keeps the kind word for a unit nested inside a fraction", () => {
    const t = tree([n("f", "Frac", null, undefined, ["u", "d"]), n("u", "Unit", "f", "kg m^2/s^2"), n("d", "Term", "f", "1")], "f");
    const alt = toAltText(t);
    expect(alt).toContain("unit kg times m squared per s squared");
    expect(alt).not.toContain("kg m squared /s squared");
  });

  it("speaks extended and embedded operators instead of their glyphs", () => {
    const ne = tree([n("r", "Row", null, undefined, ["a", "o", "b"]), n("a", "Term", "r", "1"), n("o", "Op", "r", "\u2260"), n("b", "Term", "r", "2")], "r");
    expect(toAltText(ne)).toContain("is not equal to");
    const inline = tree([n("r", "Row", null, undefined, ["t"]), n("t", "Term", "r", "0 \u2264 x")], "r");
    expect(toAltText(inline)).toContain("less than or equal to");
    expect(toAltText(inline)).not.toContain("\u2264");
  });
});

describe("export fidelity: LaTeX control-word boundary", () => {
  it("separates a command from a following letter so the text compiles", () => {
    const t = tree([n("r", "Row", null, undefined, ["a", "o", "b"]), n("a", "Term", "r", "x"), n("o", "Op", "r", "\u2264"), n("b", "Term", "r", "y")], "r");
    expect(toLaTeX(t)).toBe("x\\leq y");
  });

  it("leaves a command next to a digit unterminated", () => {
    const t = tree([n("r", "Row", null, undefined, ["ar", "b"]), n("ar", "Arrow", "r", "->"), n("b", "Term", "r", "2H")], "r");
    expect(toLaTeX(t)).toBe("\\rightarrow2H");
  });
});
