import { describe, expect, it } from "vitest";
import { createTree } from "../src/core/tree";
import type { PackId } from "../src/core/types";
import { toAltText, toLaTeX, toMathML, type PackData } from "../src/core/export";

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

/**
 * Pass 231 / a bracketed unit denominator.
 *
 * A unit side is split on "/" and on whitespace, and each factor may carry its
 * own "^exponent". Brackets confuse both steps, because ")" is a character a
 * factor can end with but also the character that closes a group the exponent
 * is *not* part of. Probed on a `mech` unit tree before the fix:
 *
 *   "kg/(m s^2)"  LaTeX  \frac{\mathrm{kg}}{\mathrm{(m s}^{2}\,\mathrm{)}}
 *                 alt    "Unit kg per (m s squared times )."
 *   "m^2/(s^2)"   LaTeX  \frac{\mathrm{m}^{2}}{\mathrm{(s}^{2}\,\mathrm{)}}
 *   "m^(1/2)"     LaTeX  \mathrm{m}^{(1/2}\,\mathrm{)}   (a balanced exponent
 *                 was cut open by a blanket "strip the trailing bracket" rule)
 *                 alt    "Unit m to the power of 1 over 2 times ."
 *
 * The rule now: peel a trailing bracket out of an exponent only while the
 * exponent closes a group opened before it, i.e. while its brackets do not
 * balance. A self-contained group such as "(1/2)" is left whole, and the peeled
 * ")" is a factor that hugs the group instead of becoming a multiplied term.
 *
 * Serialiser and plain-text checks only: no MathML renderer, TeX installation
 * or screen reader was run, so nothing here claims assistive-technology
 * support. The alt text is one exported string, not verified speech output.
 */
describe("pass 231: a bracketed unit group keeps its exponent and its bracket", () => {
  it("exports a bracketed denominator as a group, not as a stray factor", () => {
    const tex = latex("kg/(m s^2)");
    // One group in the denominator, one closing bracket, no "\," spacing
    // before it and no ")" turned into its own multiplied term.
    expect(tex).toBe("\\frac{\\mathrm{kg}}{\\mathrm{(m s}^{2}\\mathrm{)}}");
    expect(tex).not.toContain("\\,\\mathrm{)}");
    expect(tex.match(/\\mathrm{\)}/g)).toHaveLength(1);

    const ml = mathml("kg/(m s^2)");
    expect(ml).toContain("<mfrac>");
    expect(ml).toContain("<msup>");
    // The closing bracket is adjacent to the exponent group, not spaced off.
    expect(ml).not.toContain("<mspace width=\"0.25em\"/><mo>)</mo>");
  });

  it("says the same thing aloud as the markup shows", () => {
    expect(alt("kg/(m s^2)")).toBe("Unit kg per m s squared.");
    expect(alt("m^2/(s^2)")).toBe("Unit m squared per s squared.");
    expect(alt("J/(mol K)")).toBe("Unit J per mol K.");
    // No empty factor, no "times" before a closing bracket.
    for (const value of ["kg/(m s^2)", "m^2/(s^2)", "J/(mol K)"]) {
      expect(alt(value)).not.toContain("times .");
      expect(alt(value)).not.toContain("times )");
    }
  });

  it("leaves a balanced exponent whole", () => {
    // "(1/2)" opens and closes inside the exponent: nothing to peel.
    expect(latex("m^(1/2)")).toBe("\\mathrm{m}^{(1/2)}");
    expect(mathml("m^(1/2)")).toContain("<msup><mi mathvariant=\"normal\">m</mi>");
    expect(alt("m^(1/2)")).toBe("Unit m to the power of 1 over 2.");
    expect(alt("m^(1 / 2)")).toBe("Unit m to the power of 1 over 2.");
    // A nested, balanced group inside an exponent is still one exponent.
    expect(latex("m^((1/2))")).toBe("\\mathrm{m}^{((1/2))}");
  });

  it("still peels a bracket that really closes the surrounding group", () => {
    // "(s^-1)^2"-style input: the exponent is "-1", the ")" closes the group.
    expect(latex("kg/(s^-1)^2")).toBe("\\frac{\\mathrm{kg}}{\\mathrm{(s}^{-1)^{2}}}");
    expect(alt("kg/(s^-1)^2")).toBe("Unit kg per s to the power of minus 1 squared.");
    // The exponent of the group's last factor is not cut open by the peel.
    expect(latex("kg/(m s)^2")).not.toContain("\\)^{2}\\mathrm{)}");
  });

  it("keeps plain and nested quotients unchanged", () => {
    expect(latex("J/mol/K")).toBe("\\frac{\\frac{\\mathrm{J}}{\\mathrm{mol}}}{\\mathrm{K}}");
    expect(alt("J/mol/K")).toBe("Unit J per mol per K.");
    expect(latex("m/s^2")).toBe("\\frac{\\mathrm{m}}{\\mathrm{s}^{2}}");
    // A whole-token pack entry ("m/s^2") still speaks in full words.
    expect(alt("m/s^2")).toBe("Unit metres per second squared.");
  });
});
