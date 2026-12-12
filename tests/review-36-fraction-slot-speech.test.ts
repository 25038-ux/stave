import { describe, expect, it } from "vitest";
import { buildQuadratic, findNode } from "../src/core/tree";
import { focusNode } from "../src/core/cursor";
import { toAltText } from "../src/core/export";
import {
  OPERAND_SLOTS,
  describeCursor,
  nodeLabel,
  nodeLabelInPlace,
  operandSlot,
  pathLabel,
} from "../src/ui/describe";
import { createAppState, reduce } from "../src/ui/app";

/**
 * Pass 36: the live announcement could not distinguish a fraction's operands.
 *
 * Measured before the change (demo quadratic 5/1, standard register):
 *   numerator   "term 5. depth 4, inside fraction. Path: row, term x, fraction, term 5."
 *   denominator "term 1. depth 4, inside fraction. Path: row, term x, fraction, term 1."
 * Both said only "inside fraction", so a blind author moving with N (next
 * operand) heard two nodes whose position in the fraction was unsaid; only the
 * value differed. The tree is positional (Frac.children[0] = numerator,
 * Frac.children[1] = denominator) and the alt-text export already says
 * "fraction numerator 5 over denominator 1", so speech and export disagreed
 * about the same node.
 *
 * These tests are wording/behaviour checks on the real modules. They are NOT a
 * screen-reader or human-subject evaluation.
 */

const demo = buildQuadratic();

describe("pass 36: fraction operands are named by their slot", () => {
  it("separates the two announcements that were previously identical", () => {
    const num = describeCursor(demo, focusNode(demo, "num"), "standard");
    const den = describeCursor(demo, focusNode(demo, "den"), "standard");

    expect(num).not.toBe(den);
    // The only words that may differ are the value and the slot; the slot word
    // must actually appear for each operand.
    expect(num).toContain("as the numerator");
    expect(num).not.toContain("as the denominator");
    expect(den).toContain("as the denominator");
    expect(den).not.toContain("as the numerator");
  });

  it("keeps the slot name in every register, so a terse setting is not blind to it", () => {
    for (const register of ["terse", "standard", "verbose"] as const) {
      const num = describeCursor(demo, focusNode(demo, "num"), register);
      const den = describeCursor(demo, focusNode(demo, "den"), register);
      expect(num, register).toContain("numerator");
      expect(den, register).toContain("denominator");
      // The fraction itself is still announced as a fraction/frac by the
      // register, not renamed by the slot machinery.
      const frac = describeCursor(demo, focusNode(demo, "frac"), register);
      expect(frac).not.toContain("as the numerator");
      expect(frac).not.toContain("as the denominator");
    }
  });

  it("names the slot in the breadcrumb too", () => {
    expect(pathLabel(demo, focusNode(demo, "num"))).toBe(
      "row, term x, fraction, numerator term 5",
    );
    expect(pathLabel(demo, focusNode(demo, "den"))).toBe(
      "row, term x, fraction, denominator term 1",
    );
    // Non-positional nodes are unchanged: no invented slot names.
    expect(pathLabel(demo, focusNode(demo, "sup2"))).toBe("row, term x, exponent 2");
    expect(pathLabel(demo, focusNode(demo, "frac"))).toBe("row, term x, fraction");
  });

  it("gives the rendered surface an accessible name that distinguishes the operands", () => {
    const numNode = findNode(demo, "num")!;
    const denNode = findNode(demo, "den")!;
    expect(nodeLabelInPlace(demo, numNode)).toBe("numerator term 5");
    expect(nodeLabelInPlace(demo, denNode)).toBe("denominator term 1");
    // The plain kind name is untouched, so existing callers keep their contract.
    expect(nodeLabel(numNode)).toBe("term 5");
    expect(nodeLabelInPlace(demo, findNode(demo, "lhsTerm")!)).toBe("term x");
  });

  it("agrees with the alt-text export's names for the same operands", () => {
    const alt = toAltText(demo);
    expect(alt).toContain("fraction numerator 5 over denominator 1");
    // Word-level agreement: what the author hears is the vocabulary the
    // exported alt text uses, so switching between the two cannot rename a node.
    const num = describeCursor(demo, focusNode(demo, "num"), "standard");
    const den = describeCursor(demo, focusNode(demo, "den"), "standard");
    expect(alt).toContain("numerator");
    expect(alt).toContain("denominator");
    expect(num.toLowerCase()).toContain("numerator");
    expect(den.toLowerCase()).toContain("denominator");
  });

  it("refuses to guess a slot name once the fraction arity is already wrong", () => {
    // A repaired document can carry a one-child fraction; position then no
    // longer records which operand survived, so callers must hear "operand"
    // rather than a confidently wrong "numerator".
    const broken = {
      ...demo,
      nodes: {
        ...demo.nodes,
        frac: { ...demo.nodes.frac, children: ["den"] },
        den: { ...demo.nodes.den, parent: "frac" },
      },
    };
    expect(operandSlot(broken, "den")).toEqual({ parentLabel: "fraction", slot: "operand" });
    expect(nodeLabelInPlace(broken, findNode(broken, "den")!)).toBe("operand term 1");
    const speech = describeCursor(broken, focusNode(broken, "den"), "standard");
    expect(speech).toContain("as the operand");
    expect(speech).not.toContain("denominator");
  });

  it("keeps the slot table small and explicit", () => {
    expect(OPERAND_SLOTS).toEqual({ Frac: ["numerator", "denominator"] });
  });

  it("keeps the removal refusal and the announcement on the same slot word", () => {
    // Same helper, two channels: if these ever diverge, an author who is told
    // to keep the "denominator" would be told they are standing on something
    // else on the next key press.
    const state = createAppState({ cursorId: "den" });
    const result = reduce(state, { type: "remove" });
    expect(result.state.tree).toBe(state.tree);
    expect(result.announcement?.text).toContain("The denominator is required in a fraction.");
    expect(operandSlot(state.tree, "den")?.slot).toBe("denominator");
    expect(describeCursor(state.tree, state.cursor, "standard")).toContain("as the denominator");
  });
});
