import { describe, expect, test } from "vitest";
// @ts-expect-error node built-ins are untyped in this project tsconfig (see pass295)
import { readFileSync } from "node:fs";
import { moleculeForFormula } from "../src/ui/molecule";

/**
 * Pass 341: a spoken molecule command must be visible, not just applied.
 * Live probe before the fix: from Math, "rotate the molecule" spun a canvas
 * inside hidden #chem-studio; "show a water molecule" loaded H2O but left
 * focus on #voice-text with the canvas off-screen. The fix reveals the
 * studio (pack switch) and focuses the canvas only on success, and the
 * voice submit no longer steals focus back from a command that moved it.
 */
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const voice = readFileSync(new URL("../src/ui/voice.ts", import.meta.url), "utf8");

describe("pass341 molecule voice reveal", () => {
  test("revealMolecule loads chemistry when needed, then scrolls and focuses the canvas", () => {
    const start = main.indexOf("function revealMolecule()");
    expect(start).toBeGreaterThan(-1);
    const body = main.slice(start, main.indexOf("function runVoiceCommand", start));
    expect(body).toContain('if (state.pack !== "chem") loadChemistryExample();');
    expect(body).toContain('canvas.scrollIntoView({ block: "start" });');
    expect(body).toContain("canvas.focus({ preventScroll: true });");
  });

  test("every successful molecule action sets handled; reveal runs once, after dispatch", () => {
    expect(main.match(/handled = true/g)?.length ?? 0).toBeGreaterThanOrEqual(9);
    expect(main).toContain("if (handled) revealMolecule();");
    expect(main.indexOf("if (handled) revealMolecule();")).toBeGreaterThan(main.indexOf("describe the selected atom"));
  });

  test("refusals never reveal: neither refusal helper mentions revealMolecule", () => {
    const refuse = main.slice(main.indexOf("const refuseMolecule"), main.indexOf("const speciesMissing"));
    const missing = main.slice(main.indexOf("const speciesMissing"), main.indexOf("let handled"));
    expect(refuse).not.toContain("revealMolecule");
    expect(missing).not.toContain("revealMolecule");
    expect(refuse).toContain("Nothing changed.");
  });

  test("voice submit refocuses the field only when focus is still there (both branches)", () => {
    expect(voice.match(/document\.activeElement===field/g)?.length ?? 0).toBe(2);
    expect(voice).not.toContain('if(!id("voice-form").hidden)field.focus({preventScroll:true});');
    // review-327 contract: the guarded refocus string itself is retained.
    expect(voice).toContain("field.focus({preventScroll:true})");
  });

  test("known structures behind the reveal stay real geometry (H2 / O2 / bent H2O)", () => {
    expect(moleculeForFormula("H2")?.atoms.map((a) => a.symbol)).toEqual(["H", "H"]);
    expect(moleculeForFormula("O2")?.bonds[0]?.order).toBe(2);
    const water = moleculeForFormula("H2O")!;
    expect(water.atoms.map((a) => a.symbol)).toEqual(["H", "H", "O"]);
    expect(water.bondAngleDeg).toBe(104.5);
    expect(water.shape).toBe("bent");
  });
});
