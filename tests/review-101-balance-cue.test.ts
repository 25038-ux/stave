import { describe, expect, it } from "vitest";
import type { StaveTree } from "../src/core/types";
import { buildChemistryExample, buildQuadratic, createTree, insertChild } from "../src/core/tree";
import {
  BALANCE_CUE,
  BALANCE_CUE_FREQUENCIES,
  BALANCE_CUE_REFUSAL,
  balanceCueFor,
  compileBalanceCue,
} from "../src/core/balance-cue";
import { balanceReaction } from "../src/core/reaction";
import { SONIFY_LIMITS } from "../src/core/sonify";
import { shortcutForEvent } from "../src/ui/keys";

/**
 * Pass 101 (feature discovery, F053-1): a balanced reaction used to be silent.
 * Validation speaks only when atoms differ, so "no warning" was the entire
 * evidence of balance and every per-element count had to be read off the tree.
 * These tests pin the new audible atom-count cue: equal counts must sound
 * equal, a mismatch must sound different, and the spoken numbers must always
 * be exact even when the rhythm is withheld.
 */

/** H2 + O2 -> H2O: two sides that do NOT balance (O is 2 against 1). */
function unbalancedTree(): StaveTree {
  let tree = createTree({ id: "rxn", kind: "Row", pack: "chem" });
  tree = insertChild(tree, "rxn", { id: "h2", kind: "Term", pack: "chem", value: "H2" });
  tree = insertChild(tree, "rxn", { id: "plus", kind: "Op", pack: "chem", value: "+" });
  tree = insertChild(tree, "rxn", { id: "o2", kind: "Term", pack: "chem", value: "O2" });
  tree = insertChild(tree, "rxn", { id: "arrow", kind: "Arrow", pack: "chem", value: "->" });
  tree = insertChild(tree, "rxn", { id: "water", kind: "Term", pack: "chem", value: "H2O" });
  return tree;
}

/** C9 -> C9: balanced, but nine atoms per side is past the rhythm cap. */
function longTree(): StaveTree {
  let tree = createTree({ id: "rxn", kind: "Row", pack: "chem" });
  tree = insertChild(tree, "rxn", { id: "left", kind: "Term", pack: "chem", value: "C9" });
  tree = insertChild(tree, "rxn", { id: "arrow", kind: "Arrow", pack: "chem", value: "->" });
  tree = insertChild(tree, "rxn", { id: "right", kind: "Term", pack: "chem", value: "C9" });
  return tree;
}

describe("review 101: atom-count balance cue (F053-1)", () => {
  it("sounds the balanced chemistry example as matching pulse counts", () => {
    const cue = balanceCueFor(buildChemistryExample());
    expect(cue).not.toBeNull();
    expect(cue!.balanced).toBe(true);
    expect(cue!.elements).toEqual(["H", "O"]);
    expect(cue!.rhythmPlayed).toBe(true);
    // H 4 left then 4 right, O 2 left then 2 right, then one high verdict note.
    const left = cue!.tones.filter((tone) => tone.frequencyHz === BALANCE_CUE.leftHz);
    const right = cue!.tones.filter((tone) => tone.frequencyHz === BALANCE_CUE.rightHz);
    expect(left).toHaveLength(6);
    expect(right).toHaveLength(6);
    expect(cue!.tones).toHaveLength(13);
    expect(cue!.tones[cue!.tones.length - 1]!.frequencyHz).toBe(BALANCE_CUE.balancedMarkerHz);
    // Speech carries the exact numbers, so the rhythm is never the only source.
    expect(cue!.speech).toContain("H: left 4, right 4");
    expect(cue!.speech).toContain("O: left 2, right 2");
    expect(cue!.speech).toContain("balance");
    expect(cue!.readout).toContain("H 4 = 4");
    expect(cue!.readout).toContain("balanced");
    expect(cue!.readout).not.toContain("not balanced");
  });

  it("marks a one-atom mismatch with two low notes, not one", () => {
    const balance = balanceReaction(unbalancedTree());
    expect(balance).not.toBeNull();
    expect(balance!.mismatched).toEqual(["O"]);
    const cue = compileBalanceCue(balance!);
    expect(cue.balanced).toBe(false);
    expect(cue.readout).toContain("O 2 ≠ 1");
    expect(cue.speech).toContain("Element O is not balanced.");
    // H 2+2, O 2+1, then the two-note verdict: 9 tones, closing pair both low.
    expect(cue.tones).toHaveLength(9);
    const tail = cue.tones.slice(-2);
    expect(tail.map((tone) => tone.frequencyHz)).toEqual([
      BALANCE_CUE.unbalancedMarkerHz,
      BALANCE_CUE.unbalancedMarkerHz,
    ]);
    expect(cue.tones.some((tone) => tone.frequencyHz === BALANCE_CUE.balancedMarkerHz)).toBe(false);
    // The unbalanced marker is lower than every pulse, so the verdict is audible.
    expect(BALANCE_CUE.unbalancedMarkerHz).toBeLessThan(BALANCE_CUE.leftHz);
  });

  it("withholds the rhythm above the cap but still speaks exact counts", () => {
    const cue = balanceCueFor(longTree());
    expect(cue).not.toBeNull();
    expect(cue!.balanced).toBe(true);
    expect(cue!.tones).toEqual([]);
    expect(cue!.rhythmPlayed).toBe(false);
    expect(cue!.speech).toContain("C: left 9, right 9");
    expect(cue!.speech).toContain(`above ${BALANCE_CUE.maxPulses}`);
    expect(cue!.readout).toContain("rhythm skipped");
  });

  it("stays inside the shared sonification band and is deterministic", () => {
    expect(BALANCE_CUE_FREQUENCIES).toBe(true);
    const first = balanceCueFor(buildChemistryExample())!;
    const second = balanceCueFor(buildChemistryExample())!;
    expect(first.tones).toEqual(second.tones);
    for (const tone of first.tones) {
      expect(tone.frequencyHz).toBeGreaterThanOrEqual(SONIFY_LIMITS.minHz);
      expect(tone.frequencyHz).toBeLessThanOrEqual(SONIFY_LIMITS.maxHz);
    }
    // Start times strictly increase, so the pulses are separated in time.
    for (let i = 1; i < first.tones.length; i += 1) {
      expect(first.tones[i]!.startMs).toBeGreaterThan(first.tones[i - 1]!.startMs);
    }
    expect(first.tones[0]!.startMs).toBe(0);
  });

  it("refuses a document that is not a one-arrow reaction", () => {
    const quadratic = buildQuadratic();
    expect(balanceCueFor(quadratic)).toBeNull();
    expect(BALANCE_CUE_REFUSAL).toContain("not a one-arrow reaction");
  });

  it("binds B to the cue on a plain letter press", () => {
    expect(shortcutForEvent({ key: "b" })).toBe("balance-cue");
    expect(shortcutForEvent({ key: "B", shiftKey: true })).toBe("balance-cue");
    expect(shortcutForEvent({ key: "b", metaKey: true })).toBeNull();
  });
});
