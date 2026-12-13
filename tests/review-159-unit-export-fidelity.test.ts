import { describe, expect, it } from "vitest";
import { createTree } from "../src/core/tree";
import type { PackId } from "../src/core/types";
import { toAltText, toLaTeX, toMathML, type PackData } from "../src/core/export";

/**
 * Pass 159 / export fidelity: more than one exponent in a unit.
 *
 * Reproduced before the fix by exporting mechanics units through `toMathML`,
 * `toLaTeX` and `toAltText`:
 *
 *   "kg m^2 s^2"   MathML  <msup><mi>m</mi><mrow>2 mspace s ^ 2</mrow></msup>
 *                  LaTeX   \mathrm{kg}\,\mathrm{m}^{2 s\^{}2}
 *                  alt     "Unit kg times m squared times s squared."
 *   "m s^-1 K^-1"  LaTeX   \mathrm{m}\,\mathrm{s}^{-1 K\^{}-1}
 *   "kg*m^2"       MathML  <mi>kg*m</mi> parsed as one letters-run base, so the
 *                          exponent landed on the pair instead of on "m"
 *
 * Only the first caret on a side was read as a script; every later one stayed
 * inside the first exponent, where `escapeLatex` turns it into the text-mode
 * accent `\^{}` (TeX typesets "2 sˆ2" with no superscript) and MathML emits it
 * as an `<mo>^</mo>` operator. The spoken form already bound each exponent to
 * its own factor, so markup and alt text disagreed about the same value.
 *
 * These are serialiser checks only: no browser, TeX installation or screen
 * reader was run, so nothing here is evidence of assistive-technology support.
 */

type Glob = (pattern: string, options: { eager: true; import: "default" }) => Record<string, PackData>;
const loaded = (import.meta as unknown as { glob: Glob }).glob("../src/packs/*.json", {
  eager: true,
  import: "default",
});
const PACKS: PackData[] = Object.keys(loaded).sort().map((key) => loaded[key]!);
const pack = (id: PackId): PackData => PACKS.find((p) => p.id === id)!;

function unitTree(value: string) {
  return createTree({ id: "u", kind: "Unit", pack: "mech", value });
}

const alt = (value: string): string => toAltText(unitTree(value), { packs: [pack("mech")] });

/** Direct children of a fragment: a script or fraction slot may not gain a third. */
function topLevelChildren(fragment: string): number {
  let depth = 0;
  let count = 0;
  for (const match of fragment.matchAll(/<(\/?)([A-Za-z][\w-]*)[^>]*?(\/?)>/g)) {
    if (match[1] === "/") {
      depth -= 1;
      continue;
    }
    if (depth === 0) count += 1;
    if (match[3] !== "/") depth += 1;
  }
  return count;
}

describe("pass 159: every factor in a unit side keeps its own exponent", () => {
  it("serialises two exponents as two scripts, not one exponent holding a caret", () => {
    const mathml = toMathML(unitTree("kg m^2 s^2"));
    expect(mathml).toContain(
      '<msup><mi mathvariant="normal">m</mi><mn>2</mn></msup>' +
        '<mspace width="0.25em"/>' +
        '<msup><mi mathvariant="normal">s</mi><mn>2</mn></msup>',
    );
    // The old shape: everything after the first caret became the exponent.
    expect(mathml).not.toContain("<mo>^</mo>");
  });

  it("keeps the LaTeX exponent free of the caret accent command", () => {
    const latex = toLaTeX(unitTree("kg m^2 s^2"));
    expect(latex).toBe("\\mathrm{kg}\\,\\mathrm{m}^{2}\\,\\mathrm{s}^{2}");
    expect(latex).not.toContain("\\^{}");
  });

  it("reads a negative exponent as a negative power, in markup and in speech", () => {
    expect(toLaTeX(unitTree("m s^-1 K^-1"))).toBe(
      "\\mathrm{m}\\,\\mathrm{s}^{-1}\\,\\mathrm{K}^{-1}",
    );
    expect(toLaTeX(unitTree("J K^-1 mol^-1"))).toBe(
      "\\mathrm{J}\\,\\mathrm{K}^{-1}\\,\\mathrm{mol}^{-1}",
    );
    expect(toMathML(unitTree("s^-1"))).toContain(
      '<msup><mi mathvariant="normal">s</mi><mrow><mo>-</mo><mn>1</mn></mrow></msup>',
    );
    expect(alt("m s^-1")).toBe("Unit m times s to the power of minus 1.");
  });

  it("binds a denominator exponent to its own factor after the division", () => {
    const latex = toLaTeX(unitTree("kg m^2/s^3 K^-1"));
    expect(latex).toBe(
      "\\frac{\\mathrm{kg}\\,\\mathrm{m}^{2}}{\\mathrm{s}^{3}\\,\\mathrm{K}^{-1}}",
    );
    const mathml = toMathML(unitTree("kg m^2/s^3 K^-1"));
    expect(mathml).toContain(
      '<msup><mi mathvariant="normal">K</mi><mrow><mo>-</mo><mn>1</mn></mrow></msup>',
    );
    expect(mathml).not.toContain("<mo>^</mo>");
  });

  it("writes an explicit multiplication sign back instead of folding it into a base", () => {
    const mathml = toMathML(unitTree("kg*m^2"));
    expect(mathml).toContain(
      '<mi mathvariant="normal">kg</mi><mo>*</mo>' +
        '<msup><mi mathvariant="normal">m</mi><mn>2</mn></msup>',
    );
    expect(mathml).not.toContain("kg*m</mi>");
    expect(toLaTeX(unitTree("kg*m^2"))).toBe("\\mathrm{kg}*\\mathrm{m}^{2}");
    // "times" is already the spoken product, so it is said once, not twice.
    expect(alt("kg*m^2")).toBe("Unit kg times m squared.");
    expect(alt("kg m^2")).toBe("Unit kg times m squared.");
  });

  it("keeps every script and fraction at its defined arity across compound units", () => {
    const values = [
      "kg m^2 s^2",
      "m s^-1 K^-1",
      "J K^-1 mol^-1",
      "kg m^2/s^3 K^-1",
      "kg*m^2",
      "s^-1",
      "m/s^2",
      "kg/m s^2",
    ];
    const arity: Record<string, number> = { msup: 2, msub: 2, mfrac: 2 };
    for (const value of values) {
      const mathml = toMathML(unitTree(value));
      for (const [tag, ...args] of Object.entries(arity)) {
        const bodies = [...mathml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "g"))];
        for (const body of bodies) {
          expect({ value, tag, children: topLevelChildren(body[1]!) }).toEqual({ value, tag, children: args[0] });
        }
      }
      const latex = toLaTeX(unitTree(value));
      const open = (latex.match(/(?<!\\)\{/g) ?? []).length;
      const close = (latex.match(/(?<!\\)\}/g) ?? []).length;
      expect({ value, open, close }).toEqual({ value, open, close: open });
      // No exponent may contain another caret: that is the pass-159 defect.
      for (const match of latex.matchAll(/\^\{([^{}]*)\}/g)) {
        expect({ value, exponent: match[1] }).toEqual({ value, exponent: match[1]!.replace(/\^/g, "") });
      }
    }
  });

  it("does not let a caret with no base before it invent an empty script", () => {
    expect(toMathML(unitTree("^2"))).not.toContain("<msup>");
    expect(toLaTeX(unitTree("^2"))).toBe("\\mathrm{}");
  });
});
