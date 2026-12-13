import { describe, expect, it } from "vitest";
import { createTree } from "../src/core/tree";
import type { PackId } from "../src/core/types";
import { toAltText, toLaTeX, toMathML, type PackData } from "../src/core/export";

/**
 * Pass 160 / malformed unit exponents.
 *
 * Pass 159 gave every factor its own exponent on the unit side. Adversarial
 * probing of that new path, before the fix below, on a `mech` unit tree:
 *
 *   "s^\u22121"  MathML <msup><mi>s</mi><mrow><mo>−</mo><mn>1</mn></mrow></msup>
 *                LaTeX  \mathrm{s}^{−1}          (raw U+2212, rejected by TeX)
 *                alt    "Unit s^−1."             (raw caret and glyph, no words)
 *   "m^2^3"      MathML <msup><mi>m</mi><mrow><mn>2</mn><mo>^</mo><mn>3</mn></mrow></msup>
 *                LaTeX  \mathrm{m}^{2\^{}3}      (text-mode accent, no superscript)
 *                alt    "Unit m squared cubed."  (speech said more than the markup)
 *   "m^0.5"      alt    "Unit m to the power of 0 .5."  (one number split in two)
 *   "m^2 ^3"     MathML <msup><mi>m</mi><mn>3</mn></msup>
 *                alt    "Unit m cubed."          (the written "2" silently lost)
 *
 * The ASCII spelling "m^-1" already spoke "to the power of minus 1" and
 * exported `^{-1}`, so only the typographic sign, the decimal exponent, a
 * second caret and a second exponent on one factor were broken.
 *
 * These are serialiser and plain-text checks only: no browser, TeX
 * installation or screen reader was run, so nothing here is evidence of
 * assistive-technology support.
 */

type Glob = (pattern: string, options: { eager: true; import: "default" }) => Record<string, PackData>;
const loaded = (import.meta as unknown as { glob: Glob }).glob("../src/packs/*.json", {
  eager: true,
  import: "default",
});
const PACKS: PackData[] = Object.keys(loaded).sort().map((key) => loaded[key]!);
const pack = (id: PackId): PackData => PACKS.find((p) => p.id === id)!;

const tree = (value: string) => createTree({ id: "u", kind: "Unit", pack: "mech", value });
const mathml = (value: string): string => toMathML(tree(value));
const latex = (value: string): string => toLaTeX(tree(value));
const alt = (value: string): string => toAltText(tree(value), { packs: [pack("mech")] });

describe("pass 160: a unit exponent is a script, never raw text", () => {
  it("reads a typographic or fullwidth sign as the sign it is", () => {
    // U+2212 (minus sign) and U+FF0D (fullwidth hyphen-minus) are what a value
    // pasted from a document often carries; validate.ts already treats both as
    // a sign, so the export must not disagree with the validator.
    expect(mathml("s^\u22121")).toContain("<mo>-</mo><mn>1</mn>");
    expect(mathml("s^\u22121")).not.toContain("\u2212");
    expect(latex("s^\u22121")).toBe("\\mathrm{s}^{-1}");
    expect(alt("s^\u22121")).toBe("Unit s to the power of minus 1.");

    expect(latex("K^\uff0d1")).toBe("\\mathrm{K}^{-1}");
    expect(alt("K^\uff0d1")).toBe("Unit K to the power of minus 1.");

    // A fullwidth plus is a plus, and the ASCII spellings are unchanged.
    expect(alt("m^\uff0b2")).toBe("Unit m to the power of plus 2.");
    expect(alt("m^-1")).toBe("Unit m to the power of minus 1.");
  });

  it("keeps a decimal exponent in one piece", () => {
    expect(alt("m^0.5")).toBe("Unit m to the power of 0.5.");
    expect(latex("m^0.5")).toBe("\\mathrm{m}^{0.5}");
    // Whole-number shorthands still hold.
    expect(alt("m^2")).toBe("Unit m squared.");
    expect(alt("m^3")).toBe("Unit m cubed.");
  });

  it("nests a second caret instead of exporting it as an accent or operator", () => {
    const ml = mathml("m^2^3");
    // m to the (2 to the 3): two scripts, no caret left as content.
    expect(ml).toBe(
      '<math xmlns="http://www.w3.org/1998/Math/MathML" display="inline">' +
        '<mrow><msup><mi mathvariant="normal">m</mi><msup><mn>2</mn><mn>3</mn></msup></msup></mrow></math>',
    );
    expect(ml).not.toContain("<mo>^</mo>");
    const tex = latex("m^2^3");
    expect(tex).toBe("\\mathrm{m}^{2^{3}}");
    expect(tex).not.toContain("\\^{}");
    // Speech has to describe the same value the markup does.
    expect(alt("m^2^3")).toBe("Unit m squared cubed.");
  });

  it("treats a leading caret in an exponent as having no base", () => {
    // "m^^2" used to export an exponent whose first content was a caret.
    expect(mathml("m^^2")).toBe(
      '<math xmlns="http://www.w3.org/1998/Math/MathML" display="inline">' +
        '<mrow><msup><mi mathvariant="normal">m</mi><mn>2</mn></msup></mrow></math>',
    );
    expect(latex("m^^2")).toBe("\\mathrm{m}^{2}");
    expect(alt("m^^2")).toBe("Unit m squared.");
  });

  it("keeps the first exponent when one factor is given a second", () => {
    // "m^2 ^3": the second token has no base of its own, so it cannot replace
    // the exponent already written on m.
    expect(latex("m^2 ^3")).toBe("\\mathrm{m}^{2}");
    expect(alt("m^2 ^3")).toBe("Unit m squared.");
    // A caret-only token after a bare factor still binds to that factor.
    expect(latex("kg m ^2")).toBe("\\mathrm{kg}\\,\\mathrm{m}^{2}");
  });

  it("leaves well-formed unit sides exactly as pass 159 shipped them", () => {
    expect(latex("kg m^2 s^2")).toBe("\\mathrm{kg}\\,\\mathrm{m}^{2}\\,\\mathrm{s}^{2}");
    expect(latex("kg m^2/s^3 K^-1")).toBe(
      "\\frac{\\mathrm{kg}\\,\\mathrm{m}^{2}}{\\mathrm{s}^{3}\\,\\mathrm{K}^{-1}}",
    );
    expect(alt("kg m^-2 s^-2")).toBe("Unit kg times m to the power of minus 2 times s to the power of minus 2.");
    expect(latex("m^")).toBe("\\mathrm{m}");
    expect(latex("m^1.5")).toBe("\\mathrm{m}^{1.5}");
  });
});
