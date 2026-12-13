import { describe, expect, it } from "vitest";
import { createTree, insertChild } from "../src/core/tree";
import type { PackId, StaveTree } from "../src/core/types";
import { exportTree, toAltText, toLaTeX, toMathML, type PackData } from "../src/core/export";

/**
 * Pass 39 / export fidelity.
 *
 * Reproduced before the fix, by exporting single values through `exportTree`:
 *
 *   Term "9.81"        <mn>9</mn><mo>.</mo><mn>81</mn>   "." is an operator, so
 *                                                        the coefficient is
 *                                                        spaced "9 . 81"
 *   Unit "kg m^2"      <msup><mrow>kg m</mrow><mn>2</mn>  claims (kg m)^2
 *   Unit "kg m^2" TeX  \mathrm{kg m}^{2}                 space dropped in math
 *                                                        mode: renders "kgm²"
 *   Func "sin" TeX     \operatorname{sin}                amsmath-only command;
 *                                                        plain article fails
 *   Unit alt text      "unit kg m squared"               reads as (kg m) squared
 *
 * This file pins each corrected form and re-checks the MathML argument rules
 * that pass 16 fixed. It is serialiser evidence only: no screen reader, browser
 * or LaTeX compiler was run, so A9 stays NOTRUN and LaTeX compilability here
 * means "uses kernel commands only", not "compiled".
 */

type Glob = (pattern: string, options: { eager: true; import: "default" }) => Record<string, PackData>;
const loaded = (import.meta as unknown as { glob: Glob }).glob("../src/packs/*.json", {
  eager: true,
  import: "default",
});
const PACKS: PackData[] = Object.keys(loaded).sort().map((key) => loaded[key]!);
const pack = (id: PackId): PackData => PACKS.find((p) => p.id === id)!;

type El = { tag: string; children: El[]; text: string };

/** Minimal parser for our own output: element names, attributes, text. */
function parse(xml: string): El {
  const root: El = { tag: "#doc", children: [], text: "" };
  const stack: El[] = [root];
  const tagEnd = (start: number): number => {
    let quote = "";
    for (let i = start + 1; i < xml.length; i += 1) {
      const ch = xml[i]!;
      if (quote !== "") {
        if (ch === quote) quote = "";
      } else if (ch === '"') quote = ch;
      else if (ch === ">") return i;
    }
    throw new Error("unterminated tag");
  };
  let i = 0;
  while (i < xml.length) {
    if (xml[i] === "<") {
      const end = tagEnd(i);
      const raw = xml.slice(i + 1, end);
      if (raw.startsWith("/")) {
        const open = stack.pop();
        if (!open || open.tag !== raw.slice(1).trim()) throw new Error(`mismatched </${raw}>`);
      } else {
        const selfClosing = raw.endsWith("/");
        const el: El = { tag: raw.split(/[\s/]/)[0]!, children: [], text: "" };
        stack[stack.length - 1]!.children.push(el);
        if (!selfClosing) stack.push(el);
      }
      i = end + 1;
    } else {
      const next = xml.indexOf("<", i);
      const end = next === -1 ? xml.length : next;
      stack[stack.length - 1]!.text += xml.slice(i, end);
      i = end;
    }
  }
  if (stack.length !== 1) throw new Error("unclosed element");
  return root.children[0]!;
}

function all(el: El, tag: string, out: El[] = []): El[] {
  if (el.tag === tag) out.push(el);
  for (const child of el.children) all(child, tag, out);
  return out;
}

function termTree(value: string, packId: PackId = "algebra"): StaveTree {
  let tree = createTree({ id: "r", kind: "Row", pack: packId });
  tree = insertChild(tree, "r", { id: "t", kind: "Term", pack: packId, value });
  return tree;
}

function unitTree(value: string): StaveTree {
  return createTree({ id: "u", kind: "Unit", pack: "mech", value });
}

describe("export fidelity: numbers stay numbers", () => {
  it("keeps a decimal coefficient inside one mn instead of an mo period", () => {
    const mathml = toMathML(termTree("9.81", "mech"));
    expect(mathml).toContain("<mn>9.81</mn>");
    expect(mathml).not.toContain("<mo>.</mo>");
    expect(parse(mathml).children).toHaveLength(1);
  });

  it("keeps the decimal after a sign and leaves a non-numeric dot alone", () => {
    expect(toMathML(termTree("-0.25"))).toContain("<mo>-</mo><mn>0.25</mn>");
    // "a.b" is not a number: the dot must stay an operator between two mi.
    expect(toMathML(termTree("a.b"))).toContain("<mi>a</mi><mo>.</mo><mi>b</mi>");
    expect(toLaTeX(termTree("9.81", "mech"))).toBe("9.81");
  });

  it("does not merge a comma that has no digit on both sides", () => {
    expect(toMathML(termTree("x, y"))).toContain("<mo>,</mo>");
    expect(toMathML(termTree("1,234"))).toContain("<mn>1,234</mn>");
  });

  it("keeps scripts at two children for decimal bases", () => {
    for (const value of ["9.81^2", "2.5x^2", "1,234^-1"]) {
      for (const sup of all(parse(toMathML(termTree(value))), "msup")) {
        expect({ value, children: sup.children.length }).toEqual({ value, children: 2 });
      }
    }
  });
});

describe("export fidelity: mechanics units", () => {
  it("binds a unit exponent to the token it was written against", () => {
    const mathml = toMathML(unitTree("kg m^2"));
    expect(mathml).toContain(
      '<mi mathvariant="normal">kg</mi><mspace width="0.25em"/>' +
        '<msup><mi mathvariant="normal">m</mi><mn>2</mn></msup>',
    );
    // The old mrow base claimed (kg m)^2.
    expect(mathml).not.toContain("<msup><mrow>");
  });

  it("spells the same exponent in LaTeX without the amsmath-free space loss", () => {
    // Math mode ignores the space in \mathrm{kg m}, which rendered "kgm²".
    expect(toLaTeX(unitTree("kg m^2"))).toBe("\\mathrm{kg}\\,\\mathrm{m}^{2}");
    expect(toLaTeX(unitTree("kg m^2"))).not.toContain("\\mathrm{kg m}");
  });

  it("keeps a compound unit fraction at exactly two mfrac children", () => {
    const root = parse(toMathML(unitTree("kg m^2/s^2")));
    for (const frac of all(root, "mfrac")) expect(frac.children.map((c) => c.tag)).toEqual(["mrow", "msup"]);
    for (const sup of all(root, "msup")) expect(sup.children).toHaveLength(2);
    expect(toLaTeX(unitTree("kg m^2/s^2"))).toBe(
      "\\frac{\\mathrm{kg}\\,\\mathrm{m}^{2}}{\\mathrm{s}^{2}}",
    );
  });

  it("does not regress the pinned single-token unit", () => {
    expect(toMathML(unitTree("m/s^2"))).toContain(
      '<mfrac><mi mathvariant="normal">m</mi><msup><mi mathvariant="normal">s</mi><mn>2</mn></msup></mfrac>',
    );
    expect(toLaTeX(unitTree("m/s^2"))).toBe("\\frac{\\mathrm{m}}{\\mathrm{s}^{2}}");
  });

  it("keeps every script and fraction slot at its defined arity for units", () => {
    const arity: Record<string, number> = { mfrac: 2, msup: 2, msub: 2, msubsup: 3, mover: 2 };
    for (const value of ["kg m^2", "kg m^2/s^2", "N m", "m", "m/s", "m/s^2", "J s", "kg/m s^2", "s^-1"]) {
      const root = parse(toMathML(unitTree(value)));
      for (const tag of Object.keys(arity)) {
        for (const el of all(root, tag)) {
          expect({ value, tag, children: el.children.length }).toEqual({
            value, tag, children: arity[tag],
          });
        }
      }
    }
  });
});

describe("export fidelity: LaTeX portability", () => {
  it("names a function with \\mathrm instead of amsmath-only \\operatorname", () => {
    let tree = createTree({ id: "r", kind: "Row", pack: "mech" });
    tree = insertChild(tree, "r", { id: "f", kind: "Func", pack: "mech", value: "cos" });
    tree = insertChild(tree, "f", { id: "g", kind: "Group", pack: "mech" });
    const latex = toLaTeX(tree);
    expect(latex).not.toContain("\\operatorname");
    expect(latex).toContain("\\mathrm{cos}");
    // A thin space keeps "cosx" from running together.
    expect(latex).toContain("\\mathrm{cos}\\,\\left(\\right)");
  });

  it("never emits an unbalanced brace in any pack fixture value", () => {
    for (const id of ["algebra", "chem", "mech"] as PackId[]) {
      for (const symbol of pack(id).symbols ?? []) {
        const latex = toLaTeX(termTree(symbol.token, id));
        const open = (latex.match(/(?<!\\)\{/g) ?? []).length;
        const close = (latex.match(/(?<!\\)\}/g) ?? []).length;
        expect({ id, token: symbol.token, open, close }).toEqual({
          id, token: symbol.token, open, close: open,
        });
      }
    }
  });
});

describe("export fidelity: speech and alt text", () => {
  it("speaks a compound unit as a product, not as a grouped base", () => {
    const alt = toAltText(unitTree("kg m^2/s^2"), { packs: [pack("mech")] });
    expect(alt).toBe("Unit kg times m squared per s squared.");
    expect(alt).not.toContain("kg m squared");
  });

  it("still prefers pack speech for a known unit", () => {
    expect(toAltText(unitTree("m/s^2"), { packs: [pack("mech")] })).toBe(
      "Unit metres per second squared.",
    );
  });

  it("speaks the same words with no pack, using the structural fallback", () => {
    expect(toAltText(unitTree("kg m^2"))).toBe("Unit kg times m squared.");
  });

  it("keeps the chemistry charge speech and never leaks markup", () => {
    let tree = createTree({ id: "r", kind: "Row", pack: "chem" });
    tree = insertChild(tree, "r", { id: "na", kind: "Term", pack: "chem", value: "Na" });
    tree = insertChild(tree, "na", { id: "ch", kind: "Charge", pack: "chem", value: "+1" });
    const bundle = exportTree(tree, { packs: [pack("chem")] });
    expect(bundle.altText).toBe("Sodium plus one charge.");
    expect(bundle.altText).not.toMatch(/[<>^_]/);
    // Sodium is an element symbol, so it is set upright: an italic Na would
    // read as the product N·a and disagreed with the on-screen token (pass 63).
    expect(bundle.mathml).toContain('<msup><mrow><mi mathvariant="normal">Na</mi></mrow><mrow><mo>+</mo><mn>1</mn></mrow></msup>');
    expect(bundle.latex).toBe("\\mathrm{Na}^{+1}");
  });

  it("speaks a decimal coefficient the way it is written", () => {
    const withPack = toAltText(termTree("9.81", "mech"), { packs: [pack("mech")] });
    expect(withPack).toBe("Nine point eight one.");
    // No pack: no invented digits, no caret or "." syntax leaking.
    expect(toAltText(termTree("9.81", "mech"))).toBe("9.81.");
  });
});
