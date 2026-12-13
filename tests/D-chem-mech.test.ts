import { describe, expect, it } from "vitest";
import type { StaveTree } from "../src/core/types";
import { createTree, insertChild } from "../src/core/tree";
import { toAltText, toLaTeX, toMathML, type PackData } from "../src/core/export";

type Glob = (pattern: string, options: { eager: true; import: "default" }) => Record<string, PackData>;
const loaded = (import.meta as unknown as { glob: Glob }).glob("../src/packs/*.json", {
  eager: true,
  import: "default",
});
const PACKS: PackData[] = Object.keys(loaded).sort().map((key) => loaded[key]!);

/** Tag-balance check kept local; D-validity.test.ts has the strict checker. */
function balanced(xml: string): boolean {
  const stack: string[] = [];
  const re = /<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|[^>"])*)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const [, close, name, attrs] = m;
    if (close === "/") {
      if (stack.pop() !== name) return false;
    } else if (!attrs.trimEnd().endsWith("/")) {
      stack.push(name);
    }
  }
  return stack.length === 0;
}

function chem(): StaveTree {
  let t = createTree({ id: "rxn", kind: "Row", pack: "chem" });
  t = insertChild(t, "rxn", { id: "h2", kind: "Term", pack: "chem", value: "2H2" });
  t = insertChild(t, "rxn", { id: "plus", kind: "Op", pack: "chem", value: "+" });
  t = insertChild(t, "rxn", { id: "o2", kind: "Term", pack: "chem", value: "O2" });
  t = insertChild(t, "rxn", { id: "arrow", kind: "Arrow", pack: "chem", value: "->" });
  t = insertChild(t, "rxn", { id: "water", kind: "Term", pack: "chem", value: "2H2O" });
  t = insertChild(t, "water", { id: "aq", kind: "State", pack: "chem", value: "(aq)" });
  t = insertChild(t, "water", { id: "charge", kind: "Charge", pack: "chem", value: "-1" });
  return t;
}

function mech(): StaveTree {
  let t = createTree({ id: "sys", kind: "Row", pack: "mech" });
  t = insertChild(t, "sys", { id: "F", kind: "Vector", pack: "mech", value: "F" });
  t = insertChild(t, "F", { id: "newton", kind: "Unit", pack: "mech", value: "N" });
  t = insertChild(t, "sys", { id: "eq", kind: "Op", pack: "mech", value: "=" });
  t = insertChild(t, "sys", { id: "m", kind: "Term", pack: "mech", value: "m" });
  t = insertChild(t, "m", { id: "kg", kind: "Unit", pack: "mech", value: "kg" });
  t = insertChild(t, "sys", { id: "a", kind: "Term", pack: "mech", value: "a" });
  t = insertChild(t, "a", { id: "accel", kind: "Unit", pack: "mech", value: "m/s^2" });
  return t;
}

const NS = 'xmlns="http://www.w3.org/1998/Math/MathML"';

describe("D chemistry MathML/LaTeX fixture: arrow, charge, state", () => {
  it("serialises 2H2 + O2 -> 2H2O(aq) with a charge superscript", () => {
    const ml = toMathML(chem());
    expect(ml).toBe(
      `<math ${NS} display="inline"><mrow>` +
        // Element symbols are names, not variables: the export is upright and
        // matches the upright tokens on the math surface (pass 63).
        '<mrow><mn>2</mn><mi mathvariant="normal">H</mi><mn>2</mn></mrow>' +
        "<mo>+</mo>" +
        '<mrow><mi mathvariant="normal">O</mi><mn>2</mn></mrow>' +
        '<mrow><mo stretchy="true">&#x2192;</mo></mrow>' +
        '<mrow><msup><mrow><mn>2</mn><mi mathvariant="normal">H</mi><mn>2</mn>' +
        '<mi mathvariant="normal">O</mi></mrow>' +
        "<mrow><mo>-</mo><mn>1</mn></mrow></msup><mtext>(aq)</mtext></mrow>" +
        "</mrow></math>",
    );
    expect(balanced(ml)).toBe(true);
    expect(ml).not.toContain("<img");
  });

  it("serialises the same reaction as standard LaTeX", () => {
    expect(toLaTeX(chem())).toBe(
      "2\\mathrm{H}2+\\mathrm{O}2\\rightarrow2\\mathrm{H}2\\mathrm{O}^{-1}\\mathrm{(aq)}",
    );
  });

  it("linearises the reaction into one grammatical alt-text line", () => {
    const alt = toAltText(chem(), { packs: PACKS });
    expect(alt).toBe("2H2 plus O2 yields 2H2O aqueous minus one charge.");
    expect(alt).not.toMatch(/[<>]/);
    expect(alt.split("\n")).toHaveLength(1);
  });
});

describe("D mechanics MathML/LaTeX fixture: vector and units", () => {
  it("serialises the force vector and compound unit semantically", () => {
    const ml = toMathML(mech());
    expect(ml).toBe(
      `<math ${NS} display="inline"><mrow>` +
        '<mrow><mover><mi>F</mi><mo stretchy="true">&#x2192;</mo></mover>' +
        '<mrow><mi mathvariant="normal">N</mi></mrow></mrow>' +
        "<mo>=</mo>" +
        '<mrow><mi>m</mi><mrow><mi mathvariant="normal">kg</mi></mrow></mrow>' +
        "<mrow><mi>a</mi><mrow><mfrac>" +
        '<mi mathvariant="normal">m</mi>' +
        '<msup><mi mathvariant="normal">s</mi><mn>2</mn></msup>' +
        "</mfrac></mrow></mrow>" +
        "</mrow></math>",
    );
    expect(balanced(ml)).toBe(true);
  });

  it("serialises the same equation as standard LaTeX", () => {
    expect(toLaTeX(mech())).toBe(
      "\\vec{F}\\mathrm{N}=m\\mathrm{kg}a\\frac{\\mathrm{m}}{\\mathrm{s}^{2}}",
    );
  });

  it("linearises vectors and units with pack speech", () => {
    expect(toAltText(mech(), { packs: PACKS })).toBe(
      "Vector force unit newtons equals mass unit kilograms " +
        "acceleration unit metres per second squared.",
    );
  });
});
