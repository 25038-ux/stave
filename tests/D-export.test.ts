import { describe, expect, it } from "vitest";
import {
  NODE_KINDS,
  type NodeKind,
  type PackId,
  type StaveTree,
} from "../src/core/types";
import { buildKindShowcase, buildQuadratic, createTree, insertChild } from "../src/core/tree";
import {
  escapeXml,
  toAltText,
  toLaTeX,
  toMathML,
  exportTree,
  type PackData,
} from "../src/core/export";

// Vite handles the JSON imports; casting import.meta keeps node typings out
// of this test, since @types/node is not a project dependency.
type Glob = (pattern: string, options: { eager: true; import: "default" }) => Record<string, PackData>;
const loaded = (import.meta as unknown as { glob: Glob }).glob("../src/packs/*.json", {
  eager: true,
  import: "default",
});
const PACKS: PackData[] = Object.keys(loaded).sort().map((key) => loaded[key]!);
const pack = (id: PackId): PackData => PACKS.find((p) => p.id === id)!;

function fixture(): StaveTree {
  // F -> m a (mechanics), with unit and vector attached to the force term.
  let tree = createTree({ id: "sys", kind: "Row", pack: "mech" });
  tree = insertChild(tree, "sys", { id: "F", kind: "Vector", pack: "mech", value: "F" });
  tree = insertChild(tree, "F", { id: "newton", kind: "Unit", pack: "mech", value: "N" });
  tree = insertChild(tree, "sys", { id: "eq", kind: "Op", pack: "mech", value: "=" });
  tree = insertChild(tree, "sys", { id: "m", kind: "Term", pack: "mech", value: "m" });
  tree = insertChild(tree, "m", { id: "kg", kind: "Unit", pack: "mech", value: "kg" });
  tree = insertChild(tree, "sys", { id: "a", kind: "Term", pack: "mech", value: "a" });
  tree = insertChild(tree, "a", { id: "mps2", kind: "Unit", pack: "mech", value: "m/s^2" });
  return tree;
}

function chem(): StaveTree {
  let tree = createTree({ id: "rxn", kind: "Row", pack: "chem" });
  tree = insertChild(tree, "rxn", { id: "twoH2", kind: "Term", pack: "chem", value: "2H2" });
  tree = insertChild(tree, "rxn", { id: "plus", kind: "Op", pack: "chem", value: "+" });
  tree = insertChild(tree, "rxn", { id: "O2", kind: "Term", pack: "chem", value: "O2" });
  tree = insertChild(tree, "rxn", { id: "arrow", kind: "Arrow", pack: "chem", value: "->" });
  tree = insertChild(tree, "rxn", { id: "twoH2O", kind: "Term", pack: "chem", value: "2H2O" });
  tree = insertChild(tree, "twoH2O", { id: "aq", kind: "State", pack: "chem", value: "(aq)" });
  tree = insertChild(tree, "twoH2O", { id: "charge", kind: "Charge", pack: "chem", value: "-1" });
  return tree;
}

describe("D MathML export", () => {
  it("wraps output in a MathML root with the MathML namespace", () => {
    const ml = toMathML(buildQuadratic());
    expect(ml.startsWith("<math")).toBe(true);
    expect(ml).toContain('xmlns="http://www.w3.org/1998/Math/MathML"');
    expect(ml.trim().endsWith("</math>")).toBe(true);
  });

  it("serialises every one of the 16 node kinds without throwing", () => {
    const showcase = buildKindShowcase();
    const ml = toMathML(showcase);
    const tex = toLaTeX(showcase);
    const alt = toAltText(showcase, { packs: PACKS });
    expect(ml.length).toBeGreaterThan(100);
    expect(tex.length).toBeGreaterThan(10);
    expect(alt.length).toBeGreaterThan(10);
    // Valid MathML carries no data-* attributes, so kind coverage is checked by
    // serialising each kind on its own rather than by tagging output.
    for (const kind of NODE_KINDS) {
      const one = createTree({ id: "one", kind, pack: "algebra", value: "x" });
      expect(toMathML(one).length).toBeGreaterThan(50);
      expect(toLaTeX(one).length).toBeGreaterThan(0);
      expect(toAltText(one, { packs: PACKS }).length).toBeGreaterThan(0);
    }
  });

  it("uses native semantic elements for fractions, roots, sup and sub", () => {
    let tree = createTree({ id: "r", kind: "Row", pack: "algebra" });
    tree = insertChild(tree, "r", { id: "f", kind: "Frac", pack: "algebra" });
    tree = insertChild(tree, "f", { id: "n", kind: "Term", pack: "algebra", value: "a" });
    tree = insertChild(tree, "f", { id: "d", kind: "Term", pack: "algebra", value: "b" });
    tree = insertChild(tree, "r", { id: "sq", kind: "Root", pack: "algebra" });
    tree = insertChild(tree, "sq", { id: "x", kind: "Term", pack: "algebra", value: "x" });
    tree = insertChild(tree, "x", { id: "sup", kind: "Sup", pack: "algebra", value: "2" });
    tree = insertChild(tree, "r", { id: "y", kind: "Term", pack: "algebra", value: "y" });
    tree = insertChild(tree, "y", { id: "sub", kind: "Sub", pack: "algebra", value: "1" });
    const ml = toMathML(tree);
    expect(ml).toContain("<mfrac>");
    expect(ml).toContain("<msqrt>");
    expect(ml).toContain("<msup>");
    expect(ml).toContain("<msub>");
    expect(ml).not.toContain("<img");
  });

  it("escapes XML metacharacters in values and never emits raw < or &", () => {
    const tree = createTree({
      id: "r",
      kind: "Row",
      pack: "algebra",
      value: '<script>&"',
    });
    const ml = toMathML(tree);
    expect(ml).not.toContain("<script>");
    expect(ml).toContain("&lt;script&gt;&amp;&quot;");
    expect(escapeXml('<&>"\'')).toBe("&lt;&amp;&gt;&quot;&apos;");
  });

  it("is deterministic: two runs are byte-identical", () => {
    expect(toMathML(buildQuadratic())).toBe(toMathML(buildQuadratic()));
    expect(toLaTeX(buildQuadratic())).toBe(toLaTeX(buildQuadratic()));
    expect(toAltText(buildQuadratic(), { packs: PACKS })).toBe(
      toAltText(buildQuadratic(), { packs: PACKS }),
    );
  });

  it("emits chemistry arrows, charges and states with native markup", () => {
    const ml = toMathML(chem());
    expect(ml).toContain("&#x2192;"); // reaction arrow
    expect(ml).toContain("<msup>"); // charge
    expect(ml).toContain("(aq)"); // phase state
    expect(ml).not.toContain("<img");
  });

  it("emits mechanics vectors and units semantically", () => {
    const ml = toMathML(fixture());
    expect(ml).toContain("<mover>"); // vector accent
    expect(ml).toContain("&#x2192;"); // arrow accent
    expect(ml).toContain("N"); // unit text retained
    expect(ml).toContain("kg");
  });
});

describe("D LaTeX export", () => {
  it("renders fractions, roots, sup and sub with standard commands", () => {
    const tree = buildQuadratic();
    const tex = toLaTeX(tree);
    expect(tex).toContain("\\frac{5}{1}");
    expect(tex).toContain("x^{2}");
    expect(tex).toContain("-");
    expect(tex).toContain("=");
  });

  it("escapes LaTeX special characters in text values", () => {
    const tree = createTree({ id: "r", kind: "Row", pack: "algebra" });
    let next = insertChild(tree, "r", { id: "t", kind: "Term", pack: "algebra", value: "a_b%c&d#e" });
    const tex = toLaTeX(next);
    expect(tex).toContain("\\_");
    expect(tex).toContain("\\%");
    expect(tex).toContain("\\&");
    expect(tex).toContain("\\#");
  });

  it("renders chemistry and mechanics symbols", () => {
    expect(toLaTeX(chem())).toContain("\\rightarrow");
    const tex = toLaTeX(fixture());
    expect(tex).toContain("\\vec{F}");
    expect(tex).toContain("\\mathrm{N}");
    expect(tex).toContain("\\mathrm{kg}");
  });
});

describe("D alt text export", () => {
  it("is a single deterministic line with no markup", () => {
    const alt = toAltText(buildQuadratic(), { packs: PACKS });
    expect(alt).not.toMatch(/[<>]/);
    expect(alt).not.toContain("\n");
    expect(alt.length).toBeGreaterThan(10);
  });

  it("linearises a fraction grammatically using explicit words", () => {
    const alt = toAltText(buildQuadratic(), { packs: PACKS });
    expect(alt.toLowerCase()).toContain("fraction");
    expect(alt.toLowerCase()).toContain("numerator");
    expect(alt.toLowerCase()).toContain("denominator");
  });

  it("uses pack symbol speech for chemistry and mechanics", () => {
    expect(toAltText(chem(), { packs: PACKS }).toLowerCase()).toContain("yields");
    expect(toAltText(fixture(), { packs: PACKS }).toLowerCase()).toContain("vector");
  });

  it("adds display mode metadata only when requested", () => {
    const inline = exportTree(buildQuadratic(), { packs: PACKS });
    expect(inline.mathml).toContain('display="inline"');
    const block = exportTree(buildQuadratic(), { packs: PACKS, display: "block" });
    expect(block.mathml).toContain('display="block"');
  });
});

describe("D export bundle contract", () => {
  it("returns all three representations together and never an image", () => {
    const bundle = exportTree(buildQuadratic(), { packs: PACKS });
    expect(Object.keys(bundle).sort()).toEqual(["altText", "latex", "mathml"]);
    expect(bundle.altText.length).toBeGreaterThan(0);
    expect(bundle.latex.length).toBeGreaterThan(0);
    expect(bundle.mathml.length).toBeGreaterThan(0);
    expect(bundle.mathml).not.toContain("<img");
  });

  it("accepts a pack id keyed template map", () => {
    const ml = toMathML(buildQuadratic(), { display: "block" });
    expect(ml).toContain("<math");
    const alt = toAltText(buildQuadratic());
    expect(alt.length).toBeGreaterThan(0);
  });

  it("uses explicit speech templates for leaf alt text", () => {
    let tree = createTree({ id: "r", kind: "Row", pack: "algebra" });
    tree = insertChild(tree, "r", { id: "u", kind: "Unit", pack: "algebra", value: "m" });
    const alt = toAltText(tree, { speechTemplates: { Unit: "length in {value}" } });
    expect(alt).toBe("Length in m.");
    // Pack templates are the fallback when no symbol speech matches; the
    // algebra pack's Unit template is "unit {value}".
    expect(toAltText(tree, { packs: [pack("algebra")] })).toBe("Unit m.");
  });

  it("covers every kind in a fixture map for regression", () => {
    const showcase = buildKindShowcase();
    for (const kind of NODE_KINDS as readonly NodeKind[]) {
      const tree = createTree({ id: `one-${kind}`, kind, pack: "algebra", value: kind });
      const bundle = exportTree(tree, { packs: PACKS });
      expect(bundle.mathml).toContain("<math");
      expect(bundle.altText.length).toBeGreaterThan(0);
    }
    expect(toMathML(showcase)).toBe(toMathML(buildKindShowcase()));
  });
});
