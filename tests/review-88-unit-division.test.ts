import { describe, expect, it } from "vitest";
import type { Node, StaveTree } from "../src/core/types";
import { toAltText, toLaTeX, toMathML } from "../src/core/export";

/**
 * Pass 88 -- chained division in an authored unit.
 *
 * Before the fix a unit with more than one "/" was serialised by pasting the
 * remaining sides into the *divisor*: "J/mol/K" became J/(mol/K) in MathML and
 * in LaTeX while the same value was spoken "J per mol per K" -- the reciprocal
 * of what the author wrote and the opposite of the spoken reading.
 *
 * Malformed sides were also mangled: "kg/" produced a fraction with a blank
 * divisor, "kg//s" produced "kg per per s" with the divisor still a "/".
 */

function n(
  id: string,
  kind: Node["kind"],
  parent: string | null,
  value?: string,
  children?: string[],
): Node {
  return { id, kind, parent, value, children: children ?? [] } as Node;
}

/** Row(Term "20", Unit <value>) -- the shape the value editor / palette builds. */
function unitTree(unit: string): StaveTree {
  const nodes: Node[] = [
    n("r", "Row", null, undefined, ["t", "u"]),
    n("t", "Term", "r", "20"),
    n("u", "Unit", "r", unit),
  ];
  const map: Record<string, Node> = {};
  for (const node of nodes) map[node.id] = node;
  return { root: "r", nodes: map } as StaveTree;
}

function body(unit: string): string {
  return toMathML(unitTree(unit)).replace(/^<math[^>]*>/, "").replace(/<\/math>$/, "");
}

describe("Pass 88: units with chained division keep their reading", () => {
  it("nests a third side instead of hiding it in the divisor", () => {
    const mathml = body("J/mol/K");
    expect(mathml).toBe(
      "<mrow><mrow><mn>20</mn></mrow><mrow><mfrac><mfrac>" +
        '<mi mathvariant="normal">J</mi><mi mathvariant="normal">mol</mi>' +
        '</mfrac><mi mathvariant="normal">K</mi></mfrac></mrow></mrow>',
    );
    // Outer mfrac is (J/mol) over K, never J over (mol/K).
    expect(mathml).not.toContain("<mo>/</mo>");
  });

  it("agrees with LaTeX for the same unit", () => {
    expect(toLaTeX(unitTree("J/mol/K"))).toBe("20\\frac{\\frac{\\mathrm{J}}{\\mathrm{mol}}}{\\mathrm{K}}");
    expect(toLaTeX(unitTree("m/s^2"))).toBe("20\\frac{\\mathrm{m}}{\\mathrm{s}^{2}}");
    expect(toLaTeX(unitTree("kg m^2/s^2"))).toBe(
      "20\\frac{\\mathrm{kg}\\,\\mathrm{m}^{2}}{\\mathrm{s}^{2}}",
    );
  });

  it("keeps the spoken order matching numerator then denominators", () => {
    expect(toAltText(unitTree("J/mol/K"))).toBe("20 unit J per mol per K.");
    expect(toAltText(unitTree("J/mol/K/mol"))).toBe("20 unit J per mol per K per mol.");
    // Two levels of nesting, one division per extra side.
    const nested = body("J/mol/K/mol");
    expect(nested.match(/<mfrac>/g)?.length).toBe(3);
  });

  it("treats a trailing or doubled slash as a typo, not a blank divisor", () => {
    expect(body("kg/")).toBe('<mrow><mrow><mn>20</mn></mrow><mrow><mi mathvariant="normal">kg</mi></mrow></mrow>');
    expect(toLaTeX(unitTree("kg/"))).toBe("20\\mathrm{kg}");
    expect(toAltText(unitTree("kg/"))).toBe("20 unit kg.");
    expect(toAltText(unitTree("kg//s"))).toBe("20 unit kg per s.");
    expect(body("kg//s")).not.toContain("<mrow/><mo>/</mo>");
  });

  it("does not turn an empty numerator into a plain unit", () => {
    // "/s" has no numerator written; it must stay a fraction (1/s), not "s".
    const mathml = body("/s");
    expect(mathml).toContain("<mfrac>");
    expect(toAltText(unitTree("/s"))).toBe("20 unit per s.");
  });

  it("keeps single-side units byte-identical to the pass 87 output", () => {
    expect(toAltText(unitTree("kg m^2/s^2"))).toBe("20 unit kg times m squared per s squared.");
    expect(body("N")).toBe('<mrow><mrow><mn>20</mn></mrow><mrow><mi mathvariant="normal">N</mi></mrow></mrow>');
  });
});
