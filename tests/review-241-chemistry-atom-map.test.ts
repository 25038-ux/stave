// Vitest 4 stubs CSS imports to an empty string even with `?raw`, so the
// stylesheet is read from disk.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import main from "../src/main.ts?raw";
import { buildChemistryExample } from "../src/core/tree";
import {
  CHEMISTRY_MAP,
  CHEMISTRY_STUDIO,
  chemistryStudioFor,
  moleculeMap,
  stepCoefficient,
} from "../src/core/chemistry-studio";
import type { ChemistrySpecies } from "../src/core/chemistry-studio";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/**
 * Pass 241: the reaction studio reported counts as a table, which says "4
 * hydrogen" but never let a student see the four atoms the reaction carries.
 * `moleculeMap` is the DOM-free cell list behind the new atom map; these tests
 * pin the markup it mounts into, the counts and coefficient scaling it claims,
 * the cap it refuses to hide, and the fact that it never draws a bond.
 */

function speciesNamed(formula: string) {
  const model = chemistryStudioFor(buildChemistryExample());
  expect(model).not.toBeNull();
  const found = model!.species.find((entry) => entry.formula === formula);
  expect(found).toBeDefined();
  return found!;
}

describe("review 241: atom map markup", () => {
  it("mounts one hidden section under the products list", () => {
    expect(html).toContain('id="chem-map"');
    const open = html.indexOf('id="chem-map"');
    const tag = html.slice(html.lastIndexOf("<", open), html.indexOf(">", open));
    expect(tag).toContain("hidden");
    expect(tag).toContain("<section");
    expect(html).toContain('id="chem-map-heading"');
    expect(html).toContain('aria-labelledby="chem-map-heading"');
    expect(html).toContain('id="chem-map-summary"');
    // Inside the studio, so switching subject hides it with the panel.
    expect(html.indexOf('id="chem-map"')).toBeGreaterThan(html.indexOf('id="chem-studio"'));
  });

  it("mounts a named grid with one keyboard entry and a spoken cell name", () => {
    const start = html.indexOf('id="chem-map-grid"');
    const tag = html.slice(html.lastIndexOf("<", start), html.indexOf(">", start));
    // Pass 249: the map is a real grid, not an image. The counts stay as its
    // name; the help text explains the arrow keys before a reader enters it.
    expect(tag).toContain('role="grid"');
    expect(tag).toContain('aria-labelledby="chem-map-summary"');
    expect(tag).toContain('aria-describedby="chem-map-help"');
    expect(html).toContain('id="chem-map-help"');
    expect(html).toContain("arrow keys");
    expect(main).toContain('row.setAttribute("role", "row")');
    expect(main).toContain('cell.setAttribute("role", "gridcell")');
    expect(main).toContain('cell.setAttribute("aria-label", moleculeMapAtomLabel(map, atom))');
    expect(main).toContain("cell.tabIndex = atom.index === chemMapFocus ? 0 : -1");
    expect(main).toContain("chemMapSummary.textContent = map.summary");
  });

  it("is styled as a grid that collapses to the column width", () => {
    expect(css).toContain(".chem-map{");
    expect(css).toContain(".chem-map-grid{");
    expect(css).toContain("repeat(var(--chem-map-cols,8)");
    expect(css).toContain(".chem-map-cell{");
    expect(css).toContain(".chem-map-row{display:contents}");
    expect(css).toContain(".chem-map-cell:focus-visible{outline:2px solid #f0e8ff");
    expect(css).toContain('html:has(#subject-chem[aria-pressed="true"]) #chem-map');
  });
});

describe("review 241: atom map counts", () => {
  it("draws one cell per atom, coefficient applied", () => {
    const map = moleculeMap(speciesNamed("H2"));
    expect(map.total).toBe(4);
    expect(map.atoms).toHaveLength(4);
    expect(map.atoms.every((atom) => atom.symbol === "H")).toBe(true);
    expect(map.composition).toBe("4 hydrogen");
    // The per-molecule count ignores the coefficient, so a doubled equation
    // cannot make one molecule look like two.
    expect(map.perMolecule).toBe("2 hydrogen");
    expect(map.summary).toContain("is 2 molecules of H₂: 4 hydrogen.");
  });

  it("keeps cells in written element order and inside the grid", () => {
    // The example writes 2H2O, so the drawn reaction holds two molecules.
    const map = moleculeMap(speciesNamed("H2O"));
    expect(map.total).toBe(6);
    expect(map.atoms.map((atom) => atom.symbol)).toEqual(["H", "H", "H", "H", "O", "O"]);
    expect(map.columns).toBeLessThanOrEqual(CHEMISTRY_MAP.maxColumns);
    for (const atom of map.atoms) {
      expect(atom.column).toBeGreaterThanOrEqual(1);
      expect(atom.column).toBeLessThanOrEqual(map.columns);
      expect(atom.row).toBeGreaterThanOrEqual(1);
      expect(atom.index).toBeGreaterThanOrEqual(1);
    }
    // Rows advance only when a row is full: 8 cells per row at most.
    expect(map.atoms.filter((atom) => atom.row === 1)).toHaveLength(map.columns);
  });

  it("is deterministic, so the same species cannot draw two different maps", () => {
    const species = speciesNamed("O2");
    expect(moleculeMap(species)).toEqual(moleculeMap({ ...species }));
  });

  it("scales with the coefficient the stepper would write", () => {
    const species = speciesNamed("O2");
    expect(moleculeMap(species).total).toBe(2);
    const step = stepCoefficient(species, 1);
    expect(step.ok).toBe(true);
    if (!step.ok) return;
    const raised: ChemistrySpecies = {
      ...species,
      value: step.value,
      coefficient: step.next,
    };
    expect(step.next).toBe(2);
    const map = moleculeMap(raised);
    expect(map.total).toBe(4);
    expect(map.composition).toBe("4 oxygen");
    expect(map.perMolecule).toBe("2 oxygen");
    // The raised map is what the editor would show, not the old cell list.
    expect(map.atoms).toHaveLength(4);
  });
});

describe("review 241: the map tells the truth about its limits", () => {
  it("caps the cells but names the full count in the sentence", () => {
    const many: ChemistrySpecies = {
      nodeId: "n1",
      side: "reactant",
      position: 1,
      value: "60C",
      coefficient: 60,
      formula: "C",
      label: "60C",
      atoms: [{ symbol: "C", count: 1 }],
    };
    const map = moleculeMap(many);
    expect(many.coefficient).toBeLessThanOrEqual(CHEMISTRY_STUDIO.maxCoefficient + 1);
    expect(map.total).toBe(60);
    expect(map.atoms).toHaveLength(CHEMISTRY_MAP.maxCells);
    expect(map.columns).toBe(CHEMISTRY_MAP.maxColumns);
    expect(map.summary).toContain(`draws the first ${CHEMISTRY_MAP.maxCells} of 60 atoms`);
  });

  it("says that squares are atoms and no bonds are drawn", () => {
    for (const formula of ["H2", "O2", "H2O"]) {
      const map = moleculeMap(speciesNamed(formula));
      expect(map.summary).toContain("no bonds are drawn");
      expect(map.summary.endsWith("Squares mark atoms; no bonds are drawn.")).toBe(true);
    }
  });

  it("falls back to the symbol for an element outside the lexicon", () => {
    const odd: ChemistrySpecies = {
      nodeId: "n1",
      side: "product",
      position: 1,
      value: "X2",
      coefficient: 1,
      formula: "X2",
      label: "X2",
      atoms: [{ symbol: "Xx", count: 2 }],
    };
    const map = moleculeMap(odd);
    expect(map.groups[0]!.name).toBe("Xx");
    expect(map.composition).toBe("2 Xx");
  });
});

describe("review 241: the renderer binding", () => {
  it("opens one species at a time through a real button", () => {
    expect(main).toContain('toggle.type = "button"');
    expect(main).toContain("toggle.className = \"chem-map-toggle\"");
    expect(main).toContain("toggle.dataset.chemMapNode = species.nodeId");
    expect(main).toContain("chemMapNode = open ? null : species.nodeId");
    // No tabindex or role override: the native button stays in tab order.
    expect(main).not.toContain('toggle.tabIndex = -1');
    expect(css).toContain(".chem-map-toggle:focus-visible{");
  });

  it("reports state with aria-expanded and aria-controls", () => {
    expect(main).toContain('toggle.setAttribute("aria-expanded", String(open))');
    expect(main).toContain('toggle.setAttribute("aria-controls", "chem-map")');
    expect(main).toContain('toggle.setAttribute(\n      "aria-label",');
  });

  it("restores focus to the same species after the rebuild", () => {
    // Every stepper rebuilds the rows; a map toggle must not drop focus to <body>.
    expect(main).toContain("querySelector<HTMLButtonElement>(`[data-chem-map-node=\"${species.nodeId}\"]`)");
    expect(main).toContain(".focus({ preventScroll: true })");
  });

  it("hides the map when the panel refuses or the species disappears", () => {
    expect(main).toContain(
      "chemMapNode = null;\n      chemMapFocus = 1;\n      chemMap.hidden = true;",
    );
    expect(main).toContain("if (!mapped) {");
    expect(main).toContain('chemMapGrid.style.setProperty("--chem-map-cols", String(map.columns))');
  });

  it("announces the map counts alongside the edit it belongs to", () => {
    expect(main).toContain("const openSpecies = next?.species.find((entry) => entry.nodeId === chemMapNode);");
    expect(main).toContain("` Atom map: ${moleculeMap(openSpecies).summary}`");
  });
});
