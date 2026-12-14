// Vitest 4 stubs CSS imports to an empty string even with `?raw`, so the
// stylesheet is read from disk.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import main from "../src/main.ts?raw";
import { buildChemistryExample, buildQuadratic } from "../src/core/tree";
import {
  CHEMISTRY_STUDIO,
  CHEMISTRY_STUDIO_REFUSAL,
  CHEMISTRY_STUDIO_REFUSAL_VERDICT,
  chemistryStudioFor,
  coefficientRefusal,
  stepCoefficient,
} from "../src/core/chemistry-studio";
import { validateDocument } from "../src/core/validate";
import { createAppState, reduce } from "../src/ui/app";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/**
 * Pass 217: the chemistry studio (Pass 213's DOM-free model) had no view. These
 * tests pin the panel markup, the one wiring path the view is allowed to use
 * (the `set-value` reducer), and the live behaviour that the wiring produces:
 * counts, verdict and guidance recomputed from the document after a stepper.
 */

function firstSpecies(tree = buildChemistryExample()) {
  const model = chemistryStudioFor(tree);
  expect(model).not.toBeNull();
  return { tree, model: model!, species: model!.species[0]! };
}

describe("review 217: reaction studio markup", () => {
  it("mounts one hidden panel under the equation with its own headings", () => {
    expect(html).toContain('id="chem-studio"');
    const tag = html.slice(html.indexOf('id="chem-studio"') - 120, html.indexOf('id="chem-studio"'));
    expect(tag).toContain("hidden");
    expect(html).toContain('aria-labelledby="chem-studio-heading"');
    expect(html).toContain('id="chem-studio-heading"');
    // One crawler-visible element per region the renderer fills.
    for (const id of ["chem-verdict", "chem-equation", "chem-reactants", "chem-products", "chem-atoms-body", "chem-guidance"]) {
      expect(html.split(`id="${id}"`)).toHaveLength(2);
    }
  });

  it("labels both species lists and gives the counts table a caption and headers", () => {
    expect(html).toContain('aria-labelledby="chem-reactant-heading"');
    expect(html).toContain('aria-labelledby="chem-product-heading"');
    const table = html.slice(html.indexOf('id="chem-atoms"'), html.indexOf("</table>", html.indexOf('id="chem-atoms"')));
    expect(table).toContain("<caption>Atoms on each side</caption>");
    expect(table.split('scope="col"')).toHaveLength(5);
  });

  it("is styled and never depends on colour alone for a mismatch", () => {
    expect(css).toContain("#chem-studio{");
    expect(css).toContain(".chem-step{");
    // The status column says "equal" / "differs by N", so the colour is a hint.
    expect(main).toContain('atom.balanced ? "equal" : `differs by ${Math.abs(atom.left - atom.right)}`');
  });
});

describe("review 217: studio wiring uses the real readers", () => {
  it("rebuilds from the document on every render, not from a snapshot", () => {
    expect(main).toContain("chemistryStudioFor(state.tree)");
    // The toggle lives after the readout refresh, so the panel and the
    // validator's ledger always describe the same document.
    expect(main).toContain('chemStudio.hidden = studioPack !== "chem"');
    expect(main).toContain('if (studioPack === "chem") renderChemStudio();');
  });

  it("writes coefficients through the undoable set-value reducer", () => {
    expect(main).toContain('apply({ type: "set-value", nodeId, value: step.value })');
    expect(main).toContain("stepCoefficient(species, delta)");
    expect(main).toContain("announceVisible(coefficientRefusal(species, step.reason))");
  });

  it("keeps physics and maths out of the panel", () => {
    expect(css).toContain('html:has(#subject-phys[aria-pressed="true"]) #chem-studio{display:none}');
    // The panel is inside .compose, whose [hidden] rule is !important, so the
    // hidden attribute set for maths genuinely removes it from the view.
    expect(html.indexOf('id="chem-studio"')).toBeGreaterThan(html.indexOf('class="compose"'));
    expect(css).toContain(".compose [hidden]{display:none!important}");
  });
});

describe("review 217: live counts after a coefficient step", () => {
  it("moves one side and explains the mismatch in the atom table", () => {
    const { tree, model } = firstSpecies();
    expect(model.balanced).toBe(true);
    expect(model.atoms.map((row) => [row.symbol, row.left, row.right])).toEqual([
      ["H", 4, 4],
      ["O", 2, 2],
    ]);

    const hydrogen = model.species.find((species) => species.formula === "H2")!;
    // The example writes 2H2 as two Terms ("2H" + "2"), so the stepped value is
    // the first Term alone; rebuilding it from the joined formula would append
    // digits the second Term still holds and corrupt the species to 3H22.
    expect(hydrogen.value).toBe("2H");
    const step = stepCoefficient(hydrogen, 1);
    expect(step).toMatchObject({ ok: true, value: "3H", next: 3 });

    const next = reduce(createAppState({ tree }), {
      type: "set-value",
      nodeId: hydrogen.nodeId,
      value: (step as { value: string }).value,
    }).state;

    const after = chemistryStudioFor(next.tree)!;
    expect(after.equation).toBe("3H₂ + O₂ → 2H₂O");
    const stepped = after.species.find((entry) => entry.side === "reactant")!;
    expect([stepped.coefficient, stepped.formula, stepped.label]).toEqual([3, "H2", "3H₂"]);
    const h = after.atoms.find((row) => row.symbol === "H")!;
    expect([h.left, h.right, h.balanced]).toEqual([6, 4, false]);
    expect(after.balanced).toBe(false);
    expect(after.verdict).toContain("Not balanced");
    expect(after.guidance[0]).toContain("H does not balance");
    // The hint names the species on the short side, so the sentence is an action.
    expect(after.guidance[0]).toContain("2H₂O");
    // The one validation path still sees the same document the studio read.
    expect(validateDocument(next.tree).issues.some((issue) => /balance|Hydrogen|H\b/i.test(issue.message))).toBe(true);
  });

  it("returns to balanced when the same button is pressed back down", () => {
    const { tree, model } = firstSpecies();
    const hydrogen = model.species.find((species) => species.formula === "H2")!;
    const raised = stepCoefficient(hydrogen, 1);
    expect(raised.ok).toBe(true);
    const state = reduce(createAppState({ tree }), {
      type: "set-value",
      nodeId: hydrogen.nodeId,
      value: (raised as { value: string }).value,
    }).state;
    const reread = chemistryStudioFor(state.tree)!.species.find((entry) => entry.formula === "H2")!;
    const lowered = stepCoefficient(reread, -1);
    expect(lowered).toMatchObject({ ok: true, value: "2H", next: 2 });
    const back = reduce(state, {
      type: "set-value",
      nodeId: hydrogen.nodeId,
      value: (lowered as { value: string }).value,
    }).state;
    const final = chemistryStudioFor(back.tree)!;
    expect(final.equation).toBe("2H₂ + O₂ → 2H₂O");
    expect(final.balanced).toBe(true);
    expect(final.verdict).toContain("Balanced");
    expect(final.guidance).toHaveLength(1);
    expect(final.guidance[0]).toContain("Every element balances");
  });
});

describe("review 217: refusals stay actionable", () => {
  it("refuses below one and names the limit", () => {
    // O2 is written without a coefficient, so it is the species already at 1.
    const { species } = firstSpecies();
    const atOne = species.formula === "O2" ? species : firstSpecies().model.species[1]!;
    const step = stepCoefficient(atOne, -1);
    expect(step).toEqual({ ok: false, reason: "min" });
    const line = coefficientRefusal(atOne, "min");
    expect(line).toContain("smallest coefficient, 1");
    expect(line).toContain("Press F");
  });

  it("refuses above the panel maximum instead of clipping", () => {
    const { species } = firstSpecies();
    const maxed = { ...species, coefficient: CHEMISTRY_STUDIO.maxCoefficient, value: `${CHEMISTRY_STUDIO.maxCoefficient}H2` };
    expect(stepCoefficient(maxed, 1)).toEqual({ ok: false, reason: "max" });
    expect(coefficientRefusal(maxed, "max")).toContain(String(CHEMISTRY_STUDIO.maxCoefficient));
  });

  it("says why a non-reaction document has no counts", () => {
    expect(chemistryStudioFor(buildQuadratic())).toBeNull();
    expect(CHEMISTRY_STUDIO_REFUSAL_VERDICT).toBe("Not a readable reaction");
    expect(CHEMISTRY_STUDIO_REFUSAL).toContain("not a one-arrow reaction");
    // The panel shows this sentence, so it must not be a dead end for the reader.
    expect(CHEMISTRY_STUDIO_REFUSAL).toContain("chemistry example");
    expect(main).toContain("CHEMISTRY_STUDIO_REFUSAL_VERDICT");
  });
});
