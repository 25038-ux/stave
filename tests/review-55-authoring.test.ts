import { describe, expect, it } from "vitest";
import { createAppState, reduce } from "../src/ui/app";
import type { AppState } from "../src/ui/app";
import { exportTree } from "../src/core/export";
import { findNode } from "../src/core/tree";
import { nodeLabel } from "../src/ui/describe";
import { undoGuidance } from "../src/ui/value-draft";

/**
 * Pass 55 (authoring and learning): a complete edit of the quadratic.
 *
 * The pass brief was to drive one full edit through the reducer — change a
 * value, undo, redo, then make a structural mistake and recover — and fix the
 * first reproducible workflow defect it exposed.
 *
 * Reproduced before the change (probe against createAppState(), no edit):
 *   select term 6 -> set-value "7" -> history label "changed term 7 to 7"
 *   select term 6 -> set-value "6" -> history label "changed term 6 to 6"
 * Two separate defects, same code path:
 *   1. The undo/redo label was built from `nodeLabel` of the *updated* node, so
 *      it named the new value twice. Undo then spoke "Undone: changed term 7 to
 *      7" while restoring term 6 — a false statement about what had happened,
 *      in the one message a keyboard user relies on after a slip.
 *   2. A commit that changed nothing (Enter in the value field without typing,
 *      or stray whitespace) was still pushed on the undo stack and cleared the
 *      redo stack. Measured: after undo, committing "6" over an unchanged 6 left
 *      `future` empty, so the branch the author had just stepped back from was
 *      gone, and the next U announced an edit of a document that never changed.
 * Fix in src/ui/app.ts only: the label uses the pre-edit node, and an unchanged
 * commit returns the same document untouched with an honest "Nothing was
 * changed" line instead of undo guidance.
 */

function select(nodeId: string): AppState {
  return reduce(createAppState(), { type: "select", nodeId }).state;
}

function historyLabels(state: AppState): string[] {
  return state.history.map((entry) => entry.label);
}

describe("review-55: undo and redo name the value the edit replaced", () => {
  it("labels six -> seven from the old value, not the new one twice", () => {
    const edited = reduce(select("six"), { type: "set-value", value: "7" }).state;
    expect(historyLabels(edited)).toEqual(["changed term 6 to 7"]);

    const undone = reduce(edited, { type: "undo" });
    expect(undone.state.speechLine).toContain("Undone: changed term 6 to 7.");
    expect(findNode(undone.state.tree, "six")?.value).toBe("6");

    const redone = reduce(undone.state, { type: "redo" });
    expect(redone.state.speechLine).toContain("Redone: changed term 6 to 7.");
    expect(findNode(redone.state.tree, "six")?.value).toBe("7");
  });

  it("labels a cleared value with the term it had", () => {
    const cleared = reduce(select("six"), { type: "set-value", value: "  " }).state;
    expect(historyLabels(cleared)).toEqual(["cleared the value of term 6"]);
    expect(cleared.speechLine).toContain("Value cleared.");
    expect(cleared.speechLine).toContain(undoGuidance());
    const undone = reduce(cleared, { type: "undo" }).state;
    expect(findNode(undone.tree, "six")?.value).toBe("6");
  });
});

describe("review-55: an unchanged commit is not an edit", () => {
  it("records nothing for the same value and keeps the redo branch", () => {
    let state = select("six");
    state = reduce(state, { type: "set-value", value: "7" }).state;
    const undone = reduce(state, { type: "undo" }).state;
    expect(undone.future).toHaveLength(1);

    const noop = reduce(undone, { type: "set-value", value: " 6 " });
    expect(noop.state.tree).toBe(undone.tree);
    expect(noop.state.history).toHaveLength(0);
    expect(noop.state.future).toHaveLength(1);
    expect(noop.state.speechLine).toContain("Value is already 6.");
    expect(noop.state.speechLine).toContain("Nothing was changed.");
    // No edit happened, so no undo key is promised.
    expect(noop.state.speechLine).not.toContain("Press U");
    expect(noop.state.speechLine).not.toContain(undoGuidance());

    const redone = reduce(noop.state, { type: "redo" }).state;
    expect(findNode(redone.tree, "six")?.value).toBe("7");
    expect(redone.history).toHaveLength(1);
  });

  it("says a valueless node has nothing to clear", () => {
    const frac = findNode(createAppState().tree, "frac");
    if (!frac) throw new Error("fixture fraction missing");
    const noop = reduce(select("frac"), { type: "set-value", value: "" });
    expect(noop.state.history).toHaveLength(0);
    expect(noop.state.speechLine).toContain(`${nodeLabel(frac)} has no value to clear.`);
    expect(noop.state.speechLine).toContain("Nothing was changed.");
  });
});

describe("review-55: one complete edit of the quadratic", () => {
  it("changes the constant, undoes, redoes and keeps every export identical", () => {
    const start = select("six");
    const original = exportTree(start.tree);

    const edited = reduce(start, { type: "set-value", value: "5" }).state;
    const editedExports = exportTree(edited.tree);
    expect(findNode(edited.tree, "six")?.value).toBe("5");
    expect(editedExports.mathml).toContain("<mn>5</mn>");
    expect(editedExports).not.toEqual(original);
    expect(edited.cursor.nodeId).toBe("six");

    const undone = reduce(edited, { type: "undo" }).state;
    expect(exportTree(undone.tree)).toEqual(original);
    expect(undone.cursor.nodeId).toBe("six");
    expect(undone.future).toHaveLength(1);

    const redone = reduce(undone, { type: "redo" }).state;
    expect(exportTree(redone.tree)).toEqual(editedExports);
    expect(redone.cursor.nodeId).toBe("six");
    expect(redone.history).toHaveLength(1);
  });

  it("recovers from a structural mistake in two keys and undoes the recovery", () => {
    const start = select("num");
    const before = exportTree(start.tree);

    // Mistake: try to delete the fraction numerator. It is a required slot, so
    // removal is refused, nothing enters the undo stack, and the cue says how.
    const refused = reduce(start, { type: "remove" });
    expect(refused.state.tree).toBe(start.tree);
    expect(refused.state.history).toHaveLength(0);
    expect(refused.state.speechLine).toContain("The numerator is required in a fraction.");
    expect(refused.state.speechLine).toContain("Nothing was removed.");
    expect(refused.state.speechLine).toContain("press Escape to select the whole fraction");
    expect(refused.state.cursor.nodeId).toBe("num");

    // Recovery: Escape selects the whole fraction, so removing it is legal.
    const wholeFraction = reduce(refused.state, { type: "move", command: "escape" }).state;
    expect(wholeFraction.cursor.nodeId).toBe("frac");
    const removed = reduce(wholeFraction, { type: "remove" }).state;
    expect(findNode(removed.tree, "frac")).toBeUndefined();
    expect(findNode(removed.tree, "num")).toBeUndefined();
    expect(findNode(removed.tree, "den")).toBeUndefined();
    expect(removed.history).toHaveLength(1);
    expect(removed.speechLine).toContain("Removed fraction and 2 nested nodes.");
    expect(removed.speechLine).toContain("Press U to undo.");

    // The undo restores the four-node subtree and the exact exports.
    const recovered = reduce(removed, { type: "undo" }).state;
    expect(exportTree(recovered.tree)).toEqual(before);
    expect(findNode(recovered.tree, "num")?.value).toBe("5");
    expect(findNode(recovered.tree, "den")?.value).toBe("1");
    expect(recovered.cursor.nodeId).toBe("frac");
  });
});
