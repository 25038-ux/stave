// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import main from "../src/main.ts?raw";
import {
  moleculeMapAtomLabel,
  moleculeMapFocusTarget,
} from "../src/core/chemistry-studio";
import type { MoleculeMap, MoleculeMapAtom } from "../src/core/chemistry-studio";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/**
 * Pass 249: the atom map could be seen but not explored. It carried role="img"
 * and aria-hidden cells, so a keyboard or screen-reader reader got the aggregate
 * counts and no way to inspect a single atom's row and column. These tests pin
 * the no-wrap roving model and the spoken cell name; the browser half checks
 * that Tab enters once, arrows move focus, and a coefficient edit keeps the
 * map's current atom in range.
 */

function atom(index: number, symbol = "H", name = "hydrogen", columns = 2): MoleculeMapAtom {
  return {
    index,
    symbol,
    name,
    column: ((index - 1) % columns) + 1,
    row: Math.floor((index - 1) / columns) + 1,
  };
}

const map: Pick<MoleculeMap, "atoms" | "total" | "columns"> = {
  atoms: [atom(1), atom(2), atom(3), atom(4)],
  total: 4,
  columns: 2,
};

describe("review 249: atom map keyboard model", () => {
  it("moves one cell at a time and does not wrap at a row edge", () => {
    expect(moleculeMapFocusTarget(4, 2, 1, "ArrowRight")).toBe(2);
    expect(moleculeMapFocusTarget(4, 2, 2, "ArrowRight")).toBeNull();
    expect(moleculeMapFocusTarget(4, 2, 2, "ArrowDown")).toBe(4);
    expect(moleculeMapFocusTarget(4, 2, 2, "ArrowUp")).toBeNull();
    expect(moleculeMapFocusTarget(4, 2, 3, "ArrowLeft")).toBeNull();
    expect(moleculeMapFocusTarget(4, 2, 3, "ArrowRight")).toBe(4);
    expect(moleculeMapFocusTarget(4, 2, 4, "ArrowDown")).toBeNull();
  });

  it("columns are the vertical step, including a partial last row", () => {
    expect(moleculeMapFocusTarget(6, 4, 5, "ArrowUp")).toBe(1);
    expect(moleculeMapFocusTarget(6, 4, 1, "ArrowDown")).toBe(5);
    expect(moleculeMapFocusTarget(6, 4, 4, "ArrowRight")).toBeNull();
    expect(moleculeMapFocusTarget(6, 4, 5, "ArrowRight")).toBe(6);
    expect(moleculeMapFocusTarget(6, 4, 5, "ArrowDown")).toBeNull();
  });

  it("Home and End are the first and last atom named in the help text", () => {
    expect(moleculeMapFocusTarget(6, 4, 6, "Home")).toBe(1);
    expect(moleculeMapFocusTarget(6, 4, 1, "End")).toBe(6);
    expect(moleculeMapFocusTarget(6, 4, 3, "Home")).toBe(1);
    expect(moleculeMapFocusTarget(6, 4, 3, "End")).toBe(6);
  });

  it("refuses stale, empty and unrelated keys without inventing a target", () => {
    expect(moleculeMapFocusTarget(0, 2, 1, "ArrowRight")).toBeNull();
    expect(moleculeMapFocusTarget(4, 2, 0, "ArrowRight")).toBeNull();
    expect(moleculeMapFocusTarget(4, 2, 5, "ArrowRight")).toBeNull();
    expect(moleculeMapFocusTarget(4, 2, 1, "Enter")).toBeNull();
    expect(moleculeMapFocusTarget(4, 2, 1, "Tab")).toBeNull();
  });
});

describe("review 249: atom map spoken cells", () => {
  it("names the atom, row and column and denies a bond", () => {
    const label = moleculeMapAtomLabel(map, map.atoms[2]!);
    expect(label).toBe(
      "Atom 3 of 4: hydrogen, H. Row 2, column 1 of 2. Composition only; no bond is shown.",
    );
  });

  it("keeps a capped map honest about what is drawn", () => {
    const capped = { ...map, total: 60 };
    const label = moleculeMapAtomLabel(capped, capped.atoms[0]!);
    expect(label).toContain("Atom 1 of 4 drawn of 60");
    expect(label).not.toContain("of 60 drawn of");
  });
});

describe("review 249: atom map wiring and focus ring", () => {
  it("mounts a grid with rows, named cells and roving tabindex", () => {
    const start = html.indexOf('id="chem-map-grid"');
    const tag = html.slice(html.lastIndexOf("<", start), html.indexOf(">", start));
    expect(tag).toContain('role="grid"');
    expect(tag).toContain('aria-describedby="chem-map-help"');
    expect(html).toContain("Home and End jump to the first or last atom");
    expect(main).toContain('row.setAttribute("role", "row")');
    expect(main).toContain('cell.setAttribute("aria-colindex"');
    expect(main).toContain("moleculeMapFocusTarget(map.atoms.length, map.columns, atom.index, event.key)");
    expect(main).toContain("event.preventDefault()");
    expect(main).toContain("next.tabIndex = 0");
    expect(main).toContain('chemMapGrid.setAttribute("aria-rowcount"');
  });

  it("keeps a high-contrast visible focus treatment in both palettes", () => {
    expect(css).toContain(".chem-map-cell:focus-visible{outline:2px solid #f0e8ff");
    expect(css).toContain("html:has(#subject-chem[aria-pressed=\"true\"]) .chem-map-cell:focus-visible");
    expect(css).toContain("outline-color: #eafff2");
  });
});
