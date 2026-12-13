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

/** H2O written as the editor writes it: H with a sub-2 child, then O. */
function water(): StaveTree {
  let t = createTree({ id: "r", kind: "Row", pack: "chem" });
  t = insertChild(t, "r", { id: "h", kind: "Term", pack: "chem", value: "H" });
  t = insertChild(t, "h", { id: "two", kind: "Sub", pack: "chem", value: "2" });
  t = insertChild(t, "r", { id: "o", kind: "Term", pack: "chem", value: "O" });
  return t;
}

/**
 * Chemistry letters are element symbols, so both exports set them upright.
 *
 * Pass 63: `<mi>H</mi>` on a chemistry tree is italic hydrogen, and `NaCl` in
 * LaTeX is the product N·a·C·l. The math surface draws these tokens upright
 * (.m-token sets no italic), so the italic export also contradicted the app.
 * These tests pin uprightness to the chemistry pack only: a variable in an
 * algebra or mechanics tree must stay italic.
 */
describe("review 63: chemistry tokens export upright, variables stay italic", () => {
  it("sets a chemistry element symbol upright in MathML", () => {
    const ml = toMathML(water());
    expect(ml).toContain('<mi mathvariant="normal">H</mi>');
    expect(ml).toContain('<mi mathvariant="normal">O</mi>');
    expect(ml).not.toContain("<mi>H</mi>");
  });

  it("sets the same symbol upright in LaTeX instead of italic characters", () => {
    const tex = toLaTeX(water());
    expect(tex).toBe("\\mathrm{H}_{2}\\mathrm{O}");
    expect(tex).not.toMatch(/(^|[^a-z])H_/);
  });

  it("keeps a multi-letter formula as one upright name, not a product of variables", () => {
    let t = createTree({ id: "r", kind: "Row", pack: "chem" });
    t = insertChild(t, "r", { id: "salt", kind: "Term", pack: "chem", value: "NaCl" });
    expect(toLaTeX(t)).toBe("\\mathrm{NaCl}");
    // One upright name, not three italic variables: <mi> also renders a
    // multi-letter run upright, so LaTeX now agrees with the MathML beside it.
    expect(toMathML(t)).toContain('<mi mathvariant="normal">NaCl</mi>');
  });

  it("leaves algebra and mechanics variables italic", () => {
    let alg = createTree({ id: "r", kind: "Row", pack: "algebra" });
    alg = insertChild(alg, "r", { id: "x", kind: "Term", pack: "algebra", value: "x" });
    expect(toMathML(alg)).toContain("<mi>x</mi>");
    expect(toLaTeX(alg)).toBe("x");

    let mech = createTree({ id: "r", kind: "Row", pack: "mech" });
    mech = insertChild(mech, "r", { id: "m", kind: "Term", pack: "mech", value: "m" });
    expect(toMathML(mech)).toContain("<mi>m</mi>");
    expect(toLaTeX(mech)).toBe("m");
  });

  it("inherits the chemistry pack from the root when a nested node carries none", () => {
    // Nodes built by hand can lose `pack`; the export must still know the token
    // is an element symbol rather than silently reverting to italics.
    const t = createTree({ id: "r", kind: "Row", pack: "chem" });
    const withTerm = insertChild(t, "r", { id: "na", kind: "Term", pack: "chem", value: "Na" });
    const stripped: StaveTree = {
      root: withTerm.root,
      nodes: { ...withTerm.nodes, na: { ...withTerm.nodes.na!, pack: undefined as never } },
    };
    expect(toLaTeX(stripped)).toBe("\\mathrm{Na}");
  });

  it("still escapes markup inside a chemistry symbol", () => {
    let t = createTree({ id: "r", kind: "Row", pack: "chem" });
    t = insertChild(t, "r", { id: "odd", kind: "Term", pack: "chem", value: "H<&" });
    const ml = toMathML(t);
    expect(ml).toContain('<mi mathvariant="normal">H</mi>');
    expect(ml).toContain("&lt;");
    expect(ml).toContain("&amp;");
    expect(ml).not.toMatch(/<mi[^>]*>[^<]*[<&][^<]*<\/mi>/);
    expect(toLaTeX(t)).toBe("\\mathrm{H}\\textless{}\\&");
  });

  it("keeps the spoken chemistry name and never reads markup aloud", () => {
    const alt = toAltText(water(), { packs: PACKS });
    expect(alt).toBe("Hydrogen subscript 2 oxygen.");
    expect(alt).not.toMatch(/[<>]/);
    expect(alt).not.toContain("mathrm");
  });
});
