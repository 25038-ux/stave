import { describe, expect, it } from "vitest";
import { createTree, insertChild } from "../src/core/tree";
import type { PackId, StaveTree } from "../src/core/types";
import { escapeXml, toAltText, toLaTeX, toMathML, type PackData } from "../src/core/export";

// Vite resolves the JSON pack imports; import.meta is cast so node typings stay out.
type Glob = (pattern: string, options: { eager: true; import: "default" }) => Record<string, PackData>;
const loaded = (import.meta as unknown as { glob: Glob }).glob("../src/packs/*.json", {
  eager: true,
  import: "default",
});
const PACKS: PackData[] = Object.keys(loaded).sort().map((key) => loaded[key]!);
const pack = (id: PackId): PackData => PACKS.find((p) => p.id === id)!;

/** Minimal well-formedness check: every opening tag is closed in order. */
function wellFormed(mathml: string): boolean {
  const stack: string[] = [];
  for (const match of mathml.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) {
    const [, closing, name, , selfClosing] = match;
    if (selfClosing === "/") continue;
    if (closing === "/") {
      if (stack.pop() !== name) return false;
    } else {
      stack.push(name!);
    }
  }
  return stack.length === 0;
}

function frac(num: string, den: string): StaveTree {
  let tree = createTree({ id: "r", kind: "Row", pack: "mech" });
  tree = insertChild(tree, "r", { id: "f", kind: "Frac", pack: "mech" });
  tree = insertChild(tree, "f", { id: "num", kind: "Term", pack: "mech", value: num });
  tree = insertChild(tree, "f", { id: "den", kind: "Term", pack: "mech", value: den });
  return tree;
}

describe("export fidelity: escaping", () => {
  it("escapes every XML metacharacter in text", () => {
    expect(escapeXml(`a&b<c>d"e'f`)).toBe("a&amp;b&lt;c&gt;d&quot;e&apos;f");
  });

  it("never emits raw XML or LaTeX metacharacters from term values", () => {
    const tree = frac("x^2 + 1", "y_1 < 3 & \\delta");
    const mathml = toMathML(tree);
    const latex = toLaTeX(tree);
    expect(wellFormed(mathml)).toBe(true);
    expect(mathml).not.toContain("<mo><");
    expect(mathml).toContain("<mo>&lt;</mo>");
    expect(latex).toContain("\\textless{}");
    expect(latex).toContain("\\&");
    // A stray "<" or "&" would break a LaTeX run.
    expect(latex.replace(/\\textless\{\}/g, "")).not.toContain("<");
  });

  it("renders inline carets and underscores as real scripts, not literal operators", () => {
    const tree = frac("x^2 + 1", "y_1 - 3");
    const mathml = toMathML(tree);
    expect(mathml).toContain("<msup><mi>x</mi><mn>2</mn></msup>");
    expect(mathml).toContain("<msub><mi>y</mi><mn>1</mn></msub>");
    expect(mathml).not.toContain("<mo>^</mo>");
    expect(mathml).not.toContain("<mo>_</mo>");
    expect(toLaTeX(tree)).toContain("x^{2}");
    expect(toLaTeX(tree)).toContain("y_{1}");
  });
});

describe("export fidelity: notation packs", () => {
  it("keeps a relation operator readable in both formats", () => {
    let tree = createTree({ id: "r", kind: "Row", pack: "mech" });
    tree = insertChild(tree, "r", { id: "a", kind: "Term", pack: "mech", value: "a" });
    tree = insertChild(tree, "r", { id: "lt", kind: "Op", pack: "mech", value: "<" });
    tree = insertChild(tree, "r", { id: "b", kind: "Term", pack: "mech", value: "b" });
    expect(toMathML(tree)).toContain("<mo>&lt;</mo>");
    expect(toLaTeX(tree)).toContain("\\lt");
    const alt = toAltText(tree, { packs: PACKS }).toLowerCase();
    expect(alt).toContain("less than");
    expect(alt).not.toContain("<");
  });

  it("keeps the chemistry equilibrium arrow in MathML, LaTeX and speech", () => {
    let tree = createTree({ id: "rxn", kind: "Row", pack: "chem" });
    tree = insertChild(tree, "rxn", { id: "eq", kind: "Arrow", pack: "chem", value: "<=>" });
    expect(toMathML(tree)).toContain("&#x21CC;");
    expect(toLaTeX(tree)).toContain("\\rightleftharpoons");
    // A bare arrow must not leave a dangling connector in the sentence.
    const alt = toAltText(tree, { packs: PACKS }).trim();
    // Pack speech ("Reaction arrow") or the built-in arrow speech is fine, as long
    // as the sentence does not end on a connector that has no operand.
    expect(alt.length).toBeGreaterThan(0);
    expect(alt).not.toMatch(/\b(with|and|to|of)$/i);
  });

  it("keeps the mechanics unit structure in MathML and LaTeX", () => {
    const tree = createTree({ id: "u", kind: "Unit", pack: "mech", value: "m/s^2" });
    const mathml = toMathML(tree);
    expect(mathml).toContain("<mfrac>");
    expect(wellFormed(mathml)).toBe(true);
    const latex = toLaTeX(tree);
    expect(latex).toBe("\\frac{\\mathrm{m}}{\\mathrm{s}^{2}}");
  });
});

describe("export fidelity: alt text", () => {
  it("speaks inline scripts instead of leaking caret and backslash syntax", () => {
    let tree = createTree({ id: "r", kind: "Row", pack: "mech" });
    tree = insertChild(tree, "r", { id: "t", kind: "Term", pack: "mech", value: "x^2 + 1" });
    const alt = toAltText(tree, { packs: PACKS });
    expect(alt.toLowerCase()).toContain("x squared");
    expect(alt).not.toContain("^");
    expect(alt).not.toMatch(/\s{2,}/);
  });

  it("falls back to spoken unit words when the pack has no unit speech", () => {
    const tree = createTree({ id: "u", kind: "Unit", pack: "mech", value: "m/s^2" });
    const alt = toAltText(tree, { packs: [pack("mech")] });
    expect(alt.toLowerCase()).toContain("per");
    expect(alt).not.toContain("/");
    expect(alt).not.toContain("^");
  });

  it("still prefers pack speech for a unit the pack knows", () => {
    const tree = createTree({ id: "u", kind: "Unit", pack: "chem", value: "mol" });
    expect(toAltText(tree, { packs: [pack("chem")] }).toLowerCase()).toContain("moles");
  });

  it("keeps child scripts of a term in speech", () => {
    let tree = createTree({ id: "r", kind: "Row", pack: "mech" });
    tree = insertChild(tree, "r", { id: "t", kind: "Term", pack: "mech", value: "v" });
    tree = insertChild(tree, "t", { id: "sup", kind: "Sup", pack: "mech", value: "2" });
    const alt = toAltText(tree, { packs: PACKS });
    expect(alt).toContain("to the power of 2");
    expect(toMathML(tree)).toContain("<msup>");
  });
});
