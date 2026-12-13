/// <reference types="vite/client" />
/**
 * Pass 179 (feature discovery, F101-1): the atom tally was a snapshot.
 *
 * Baseline measured in Chromium against the built bundle, before the change:
 * load the chemistry example, press `B`, and the visible line reads
 * "H 4 = 4 · O 2 = 2 · balanced". Change the product coefficient from 2H to H
 * and the same line still reads "H 4 = 4 · O 2 = 2 · balanced" while
 * `#validation` warns "H left 4, right 2; O left 2, right 1" — the tally and the
 * warning contradict each other on screen, and the tally is the false one.
 *
 * The line is now recomputed from the current tree by `balanceReadoutFor()`
 * whenever the ledger is mounted, and a rhythm compiled from the old counts is
 * stopped on an edit. These tests pin the counts against an independent oracle
 * table and pin the wiring that keeps the line current.
 *
 * Limitations: module + source assertions. The recomputation itself was
 * measured separately in Chromium (0 stale lines over the transitions below, 0
 * page errors); no screen reader was involved and `#balance-readout` is
 * deliberately not a live region, so the aria-live behaviour is unchanged.
 */
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import mainSource from "../src/main.ts?raw";
import { buildChemistryExample, buildMechanicsExample, buildQuadratic, createTree, insertChild } from "../src/core/tree";
import type { StaveTree } from "../src/core/types";
import {
  BALANCE_CUE,
  BALANCE_CUE_UNREADABLE,
  balanceCueFor,
  balanceReadoutFor,
} from "../src/core/balance-cue";

type OracleElement = { symbol: string; left: number; right: number };

/** Reaction row from visible term text: "2H2", "+", "O2", "->", "2H2O". */
function reaction(parts: string[]): StaveTree {
  let tree = createTree({ id: "rxn", kind: "Row", pack: "chem" });
  parts.forEach((part, index) => {
    const id = `n${index}`;
    if (part === "+") tree = insertChild(tree, "rxn", { id, kind: "Op", pack: "chem", value: "+" });
    else if (part === "->") tree = insertChild(tree, "rxn", { id, kind: "Arrow", pack: "chem", value: "->" });
    else tree = insertChild(tree, "rxn", { id, kind: "Term", pack: "chem", value: part });
  });
  return tree;
}

/** The sentence the ledger must show, built only from the oracle numbers. */
function expectedReadout(elements: OracleElement[]): string {
  const balanced = elements.every((entry) => entry.left === entry.right);
  const counts = elements
    .map((entry) => `${entry.symbol} ${entry.left} ${entry.left === entry.right ? "=" : "≠"} ${entry.right}`)
    .join(" · ");
  return `${counts} · ${balanced ? "balanced" : "not balanced"}`;
}

type Fixture = {
  name: string;
  tree: StaveTree;
  elements: OracleElement[];
};

const FIXTURES: Fixture[] = [
  {
    name: "methane combustion (balanced, three elements)",
    tree: reaction(["CH4", "+", "2O2", "->", "CO2", "+", "2H2O"]),
    elements: [
      { symbol: "C", left: 1, right: 1 },
      { symbol: "H", left: 4, right: 4 },
      { symbol: "O", left: 4, right: 4 },
    ],
  },
  {
    name: "propane combustion (balanced, counts above the pulse cap)",
    tree: reaction(["C3H8", "+", "5O2", "->", "3CO2", "+", "4H2O"]),
    elements: [
      { symbol: "C", left: 3, right: 3 },
      { symbol: "H", left: 8, right: 8 },
      { symbol: "O", left: 10, right: 10 },
    ],
  },
  {
    name: "ammonia synthesis (balanced, H named before N)",
    tree: reaction(["N2", "+", "3H2", "->", "2NH3"]),
    elements: [
      { symbol: "H", left: 6, right: 6 },
      { symbol: "N", left: 2, right: 2 },
    ],
  },
  {
    name: "rusting (unbalanced iron and oxygen)",
    tree: reaction(["Fe", "+", "O2", "->", "Fe2O3"]),
    elements: [
      { symbol: "Fe", left: 1, right: 2 },
      { symbol: "O", left: 2, right: 3 },
    ],
  },
  {
    name: "water (unbalanced, one element short by one)",
    tree: reaction(["H2", "+", "O2", "->", "H2O"]),
    elements: [
      { symbol: "H", left: 2, right: 2 },
      { symbol: "O", left: 2, right: 1 },
    ],
  },
  {
    name: "silver nitrate (balanced, five elements on each side)",
    tree: reaction(["AgNO3", "+", "NaCl", "->", "AgCl", "+", "NaNO3"]),
    elements: [
      { symbol: "Ag", left: 1, right: 1 },
      { symbol: "Cl", left: 1, right: 1 },
      { symbol: "N", left: 1, right: 1 },
      { symbol: "Na", left: 1, right: 1 },
      { symbol: "O", left: 3, right: 3 },
    ],
  },
  {
    name: "an element present on one side only (right count 0)",
    tree: reaction(["H2", "->", "O2"]),
    elements: [
      { symbol: "H", left: 2, right: 0 },
      { symbol: "O", left: 0, right: 2 },
    ],
  },
  {
    name: "single nine-atom species (balanced, rhythm withheld)",
    tree: reaction(["C9", "->", "C9"]),
    elements: [{ symbol: "C", left: 9, right: 9 }],
  },
];

describe("review 179: the atom tally follows the document", () => {
  for (const fixture of FIXTURES) {
    it(`matches the oracle for ${fixture.name}`, () => {
      const cue = balanceCueFor(fixture.tree);
      expect(cue, fixture.name).not.toBeNull();
      expect(cue!.elements).toEqual(fixture.elements.map((entry) => entry.symbol));
      const numbers = fixture.elements.map((entry) => ({ symbol: entry.symbol, left: entry.left, right: entry.right }));
      // The spoken form carries the same exact numbers as the visible line.
      for (const entry of numbers) {
        expect(cue!.speech).toContain(`${entry.symbol}: left ${entry.left}, right ${entry.right}`);
      }
      const largest = Math.max(...numbers.map((entry) => Math.max(entry.left, entry.right)));
      const withheld = largest > BALANCE_CUE.maxPulses;
      const withheldNote = withheld ? ` · rhythm skipped (count above ${BALANCE_CUE.maxPulses})` : "";
      const expected = `${expectedReadout(numbers)}${withheldNote}`;
      expect(balanceReadoutFor(fixture.tree)).toBe(expected);
      expect(cue!.readout).toBe(expected);
    });
  }

  it("reads the shipped chemistry example through its subscript nodes", () => {
    // The example stores "2H" plus a Sub node "2" and a separate O node, so this
    // fixture covers the tree shape the other rows above do not.
    expect(balanceReadoutFor(buildChemistryExample())).toBe("H 4 = 4 · O 2 = 2 · balanced");
  });

  it("refuses a document that is not a readable reaction, with one shared sentence", () => {
    const quadratic = buildQuadratic();
    expect(balanceCueFor(quadratic)).toBeNull();
    expect(balanceReadoutFor(quadratic)).toBe(BALANCE_CUE_UNREADABLE);
    expect(balanceReadoutFor(buildMechanicsExample())).toBe(BALANCE_CUE_UNREADABLE);
    expect(balanceReadoutFor(createTree({ id: "empty", kind: "Row", pack: "chem" }))).toBe(
      BALANCE_CUE_UNREADABLE,
    );
    // The click path and the ledger share the constant, so they cannot disagree.
    const refusal = BALANCE_CUE_UNREADABLE;
    expect(refusal).toBe("no atom counts · not a one-arrow reaction");
    expect(refusal).not.toMatch(/balanced(?! ·)/);
  });

  it("keeps the ledger truthful after an edit that breaks the balance", () => {
    // The measured regression: this is the product coefficient edit that used to
    // leave the line claiming "balanced".
    let tree = buildChemistryExample();
    tree = {
      ...tree,
      nodes: { ...tree.nodes, "chem-water": { ...tree.nodes["chem-water"]!, value: "H" } },
    };
    expect(balanceReadoutFor(buildChemistryExample())).toContain("balanced");
    const after = balanceReadoutFor(tree);
    expect(after).toBe("H 4 ≠ 2 · O 2 ≠ 1 · not balanced");
    expect(after).not.toMatch(/· balanced$/);
    // Undo is the same tree object again: the sentence returns with it.
    expect(balanceReadoutFor(buildChemistryExample())).toBe("H 4 = 4 · O 2 = 2 · balanced");
  });
});

describe("review 179: wiring that keeps the visible tally current", () => {
  const ledgerBody = (() => {
    const start = mainSource.indexOf("function refreshBalanceLedger()");
    expect(start).toBeGreaterThan(-1);
    const end = mainSource.indexOf("function speakBalanceCue()", start);
    expect(end).toBeGreaterThan(start);
    return mainSource.slice(start, end);
  })();

  it("only writes a ledger once the author has asked for the counts", () => {
    expect(ledgerBody).toMatch(/if \(!balanceLedgerShown\) return;/);
    expect(mainSource).toMatch(/let balanceLedgerShown = false;/);
    expect(mainSource).toMatch(/balanceLedgerShown = true;/);
    // The empty string is the initial state in the document: no invented counts
    // before B, so discovery is unchanged.
    expect(html).toMatch(/id="balance-readout"[^>]*aria-live="off"><\/p>/);
  });

  it("recomputes from the current tree on every render", () => {
    expect(ledgerBody).toContain("balanceReadoutFor(state.tree)");
    const renderStart = mainSource.indexOf("function render(): void");
    const renderEnd = mainSource.indexOf("function announce(", renderStart);
    const render = mainSource.slice(renderStart, renderEnd);
    expect(render).toContain("refreshBalanceLedger();");
  });

  it("keeps one announcement channel and stops a cue compiled from old counts", () => {
    // #balance-readout is aria-live="off"; the refresh must not speak, or the
    // screen-reader channel would echo the line B already announced.
    expect(ledgerBody).not.toContain("announce(");
    expect(ledgerBody).not.toContain("presenter.play(");
    expect(ledgerBody).toContain("balanceCueKey !== mirrorTreeKey(state.tree)");
    expect(ledgerBody).toContain("presenter.stop()");
    // Only a document change stops the rhythm; the key is the tree, not the
    // cursor, so walking to another atom does not cut the cue short.
    expect(ledgerBody).not.toContain("state.cursor.nodeId === ");
    // B remains the one place that speaks and schedules the rhythm.
    const speakStart = mainSource.indexOf("function speakBalanceCue()");
    const speakEnd = mainSource.indexOf("function speakGraphChange()", speakStart);
    const speak = mainSource.slice(speakStart, speakEnd);
    expect(speak).toContain("presenter.play(cue.tones)");
    expect(speak).toContain("announce(cue.speech)");
    expect(speak).toContain("balanceCueKey = mirrorTreeKey(state.tree)");
    expect(speak).toContain("BALANCE_CUE_UNREADABLE");
  });
});
