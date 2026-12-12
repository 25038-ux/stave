import { describe, expect, it } from "vitest";
import { createTree, insertChild } from "../src/core/tree";
import type { StaveTree } from "../src/core/types";
import { toLaTeX, toMathML } from "../src/core/export";

/**
 * Pass 16 (adversarial review of the review-15 caret/underscore diff).
 *
 * Reproduced before the fix, by exporting single values through `toMathML`:
 *   Term "2x^2"      -> <msup><mn>2</mn><mi>x</mi><mn>2</mn></msup>   (3 children)
 *   Unit "kg m^2"    -> <msup>kg<mspace/>m<mn>2</mn></msup>           (4 children)
 *   Charge "1+"      -> <msup><mrow/><mn>1</mn><mo>+</mo></msup>      (3 children)
 * MathML Core defines msup / msub / msubsup / mover and mfrac with exactly two
 * children, so everything after the second element was silently dropped by the
 * consumer: "2x^2" was read as 2 with the superscript "x". `mathmlTokens`
 * returns one element per run, and the script writers passed that sequence
 * straight into the two-child slots. `groupRow` now wraps a sequence in one
 * mrow, which is a no-op for the single-element case.
 */

type Element = { name: string; children: Element[] };

/** Small strict parser: text-only content, attributes allowed, no entities expanded. */
function parse(xml: string): Element {
  const root: Element = { name: "#root", children: [] };
  const stack: Element[] = [root];
  for (const match of xml.matchAll(/<(\/?)([A-Za-z][\w-]*)([^>]*?)(\/?)>/g)) {
    const [, closing, name, , selfClosing] = match;
    if (closing === "/") {
      const open = stack.pop();
      if (!open || open.name !== name) throw new Error(`unbalanced </${name}> in ${xml}`);
      continue;
    }
    const element: Element = { name: name!, children: [] };
    stack[stack.length - 1]!.children.push(element);
    if (selfClosing === "/") continue;
    stack.push(element);
  }
  if (stack.length !== 1) throw new Error(`unclosed element in ${xml}`);
  // A stray "<" or "&" would have been swallowed by the tag regex above.
  const text = xml.replace(/<[^>]*>/g, "");
  if (text.includes("<")) throw new Error(`raw "<" in ${xml}`);
  return root.children.length === 1 ? root.children[0]! : root;
}

function find(element: Element, name: string, out: Element[] = []): Element[] {
  if (element.name === name) out.push(element);
  for (const child of element.children) find(child, name, out);
  return out;
}

const SLOT_COUNT: Record<string, number> = {
  msup: 2, msub: 2, msubsup: 3, mfrac: 2, mover: 2,
};

function confident(tree: StaveTree): Element {
  return parse(toMathML(tree));
}

function termTree(value: string, kind: "Term" | "Unit" | "Charge" = "Term"): StaveTree {
  let tree = createTree({ id: "r", kind: "Row", pack: "mech" });
  tree = insertChild(tree, "r", { id: "a", kind, pack: "mech", value });
  return tree;
}

/** Every two-child MathML element in the export, with its child count. */
function scriptArities(tree: StaveTree): { name: string; count: number }[] {
  const root = confident(tree);
  const out: { name: string; count: number }[] = [];
  for (const name of Object.keys(SLOT_COUNT)) {
    for (const element of find(root, name)) out.push({ name, count: element.children.length });
  }
  return out;
}

describe("export arity: script and fraction slots", () => {
  const values = [
    "x^2",
    "2x^2",
    "2x^2 + 3",
    "x ^2",
    "x^{a b}c",
    "x_{1}",
    "10^-3",
    "x^",
    "^2",
    "x^{2",
    "x^2^3",
    "x^{}",
    "m^2/s^2",
    "x^2 y_1",
    // Long value, repeated keys, and an XML metacharacter in the exponent.
    `${"a".repeat(200)}^2`,
    "x^2^^^^^^^^",
    "x^<2>",
  ];

  for (const value of values) {
    it(`keeps every script slot at two children for ${JSON.stringify(value.slice(0, 32))}`, () => {
      const tree = termTree(value);
      // Confirms the export is still non-trivial: the value produced elements.
      expect(find(confident(tree), "mi").length + find(confident(tree), "mn").length)
        .toBeGreaterThan(0);
      const arities = scriptArities(tree);
      for (const { name, count } of arities) {
        expect({ name, count }).toEqual({ name, count: SLOT_COUNT[name] });
      }
    });
  }

  it("groups a multi-token base instead of dropping the exponent", () => {
    expect(toMathML(termTree("2x^2"))).toContain(
      "<msup><mrow><mn>2</mn><mi>x</mi></mrow><mn>2</mn></msup>",
    );
  });

  it("groups a multi-token script instead of dropping the tail", () => {
    const mathml = toMathML(termTree("x^{a b}c"));
    expect(mathml).toContain(
      "<msup><mi>x</mi><mrow><mi>a</mi><mspace width=\"0.25em\"/><mi>b</mi></mrow></msup>",
    );
    expect(mathml).toContain("<mi>c</mi>");
  });

  it("leaves a single-token base and script unwrapped", () => {
    expect(toMathML(termTree("x^2"))).toContain("<msup><mi>x</mi><mn>2</mn></msup>");
  });

  it("keeps unit exponents on a two-child msup", () => {
    // Pass 39 correction: the base used to be an mrow holding "kg m", which kept
    // the arity but claimed (kg m)^2. The exponent now binds the token it was
    // written against, so "kg m^2" is kg · m² and the msup base is the last "m".
    const root = confident(termTree("kg m^2", "Unit"));
    const [sup] = find(root, "msup");
    expect(sup?.children.map((c) => c.name)).toEqual(["mi", "mn"]);
    expect(sup!.children[0]!.name).toBe("mi");
    expect(find(root, "mspace")).toHaveLength(1);
  });

  it("keeps an unparsed charge exponent on a two-child msup", () => {
    for (const value of ["1+", "-1", "+2", "++1"]) {
      for (const { name, count } of scriptArities(termTree(value, "Charge"))) {
        expect({ value, name, count }).toEqual({ value, name, count: SLOT_COUNT[name] });
      }
    }
  });

  it("exports the same script base to LaTeX as to MathML", () => {
    expect(toLaTeX(termTree("2x^2"))).toContain("2x^{2}");
    for (const value of values) {
      const latex = toLaTeX(termTree(value));
      const open = (latex.match(/(?<!\\)\{/g) ?? []).length;
      const close = (latex.match(/(?<!\\)\}/g) ?? []).length;
      expect({ value, open, close }).toEqual({ value, open, close: open });
    }
  });

  it("regression: a nested Sup node with a multi-token value stays arity 2", () => {
    let tree = createTree({ id: "r", kind: "Row", pack: "mech" });
    tree = insertChild(tree, "r", { id: "t", kind: "Term", pack: "mech", value: "x" });
    tree = insertChild(tree, "t", { id: "s", kind: "Sup", pack: "mech", value: "a b" });
    const [sup] = find(confident(tree), "msup");
    // A one-token base stays bare; only the multi-token script is grouped.
    expect(sup?.children.map((c) => c.name)).toEqual(["mi", "mrow"]);
  });
});
