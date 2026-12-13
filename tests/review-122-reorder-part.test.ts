/**
 * Pass 122 (feature discovery): the selected part can be moved one place
 * earlier or later among its siblings with `,` and `.`.
 *
 * Before this change the editor could insert a node, remove a node and change a
 * value, but it could not change the *order* of two existing parts: the only
 * route was Delete plus re-insert, which also discarded everything nested in
 * the removed part and split one authoring intent across two undo steps. This
 * is the one authoring verb in BUILD-SPEC-v1's "author ... with sound, touch and
 * a living visual layer" that had no keyboard path at all.
 *
 * The static assertions pin routing, the surface-only guard, the reducer's
 * refusals and the undo entry. A browser measurement of the demo is recorded in
 * decision.txt; no screen reader was involved, so nothing here is claimed as
 * assistive-technology evidence.
 */
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import mainSource from "../src/main.ts?raw";
import { buildQuadratic, findNode, moveSibling, validateTreeInvariants } from "../src/core/tree";
import { validateDocument } from "../src/core/validate";
import { shortcutForEvent } from "../src/ui/keys";
import { createAppState, reduce } from "../src/ui/app";
import { helpRows } from "../src/ui/describe";

function key(overrides: Partial<KeyboardEvent> & { key: string }): KeyboardEvent {
  return {
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    target: null,
    ...overrides,
  } as KeyboardEvent;
}

function childrenOf(tree: ReturnType<typeof buildQuadratic>, id: string): string[] {
  return findNode(tree, id)?.children ?? [];
}

describe("review-122: comma and period reorder the selected part", () => {
  it("routes comma and period, and leaves text fields and chords alone", () => {
    expect(shortcutForEvent(key({ key: "," }))).toBe("move-earlier");
    expect(shortcutForEvent(key({ key: "." }))).toBe("move-later");
    // A value is free text: the author's comma must stay a comma.
    const input = { tagName: "INPUT", isContentEditable: false } as unknown as EventTarget;
    expect(shortcutForEvent(key({ key: ",", target: input }))).toBeNull();
    expect(shortcutForEvent(key({ key: ".", target: input }))).toBeNull();
    // No browser or OS chord is claimed.
    expect(shortcutForEvent(key({ key: ",", ctrlKey: true }))).toBeNull();
    expect(shortcutForEvent(key({ key: ".", metaKey: true }))).toBeNull();
    expect(shortcutForEvent(key({ key: ".", altKey: true }))).toBeNull();
    // Arrow keys still walk the tree; reordering needed its own keys.
    expect(shortcutForEvent(key({ key: "ArrowLeft" }))).toBe("left");
  });

  it("moves a term and its operator together, changing nothing else in the tree", () => {
    const before = buildQuadratic();
    const after = moveSibling(before, "six", "earlier");
    // `x^2 - 5x + 6` -> `x^2 + 6 - 5x`: the `+` travels with the six, or the
    // row would end `x^2 - 5x 6 +` with a dangling operator.
    expect(childrenOf(after, "lhs")).toEqual(["lhsTerm", "plus", "six", "minus", "x"]);
    // Same ids, same parents, same counts: a swap cannot change the shape.
    expect(Object.keys(after.nodes).sort()).toEqual(Object.keys(before.nodes).sort());
    for (const id of Object.keys(before.nodes)) {
      expect(after.nodes[id].parent).toBe(before.nodes[id].parent);
      expect(after.nodes[id].kind).toBe(before.nodes[id].kind);
      expect(after.nodes[id].children.length).toBe(before.nodes[id].children.length);
    }
    expect(after.root).toBe(before.root);
    expect(validateTreeInvariants(after).errors).toEqual([]);
    // The original tree is not mutated.
    expect(childrenOf(before, "lhs")).toEqual(["lhsTerm", "minus", "x", "plus", "six"]);
  });

  it("is a no-op object at an edge, on the root and for an unknown id", () => {
    const tree = buildQuadratic();
    expect(moveSibling(tree, "lhsTerm", "earlier")).toBe(tree);
    expect(moveSibling(tree, "six", "later")).toBe(tree);
    expect(moveSibling(tree, "quad", "earlier")).toBe(tree);
    expect(moveSibling(tree, "no-such-node", "later")).toBe(tree);
    // A bare operator has no group of its own and never moves alone.
    expect(moveSibling(tree, "plus", "earlier")).toBe(tree);
  });

  it("moves a term earlier through the reducer, announces both parts and records undo", () => {
    const state = createAppState({ cursorId: "six" });
    const result = reduce(state, { type: "reorder", direction: "earlier" });
    expect(childrenOf(result.state.tree, "lhs")).toEqual(["lhsTerm", "plus", "six", "minus", "x"]);
    expect(result.announcement?.text).toContain("Moved term 6 before term x.");
    expect(result.announcement?.text).toContain("Press U to undo.");
    // The cursor stays on the part that moved, not on its neighbour.
    expect(result.state.cursor.nodeId).toBe("six");
    expect(result.state.history).toHaveLength(1);
    // A swap can never change the number of validation issues.
    expect(validateDocument(result.state.tree).issues.length).toBe(
      validateDocument(state.tree).issues.length,
    );
  });

  it("undo restores the order and redo puts it back", () => {
    const state = createAppState({ cursorId: "six" });
    const moved = reduce(state, { type: "reorder", direction: "earlier" }).state;
    const undone = reduce(moved, { type: "undo" });
    expect(childrenOf(undone.state.tree, "lhs")).toEqual(["lhsTerm", "minus", "x", "plus", "six"]);
    expect(undone.state.cursor.nodeId).toBe("six");
    const redone = reduce(undone.state, { type: "redo" });
    expect(childrenOf(redone.state.tree, "lhs")).toEqual(["lhsTerm", "plus", "six", "minus", "x"]);
  });

  it("names the operand slot when a fraction's two sides swap", () => {
    const state = createAppState({ cursorId: "num" });
    const result = reduce(state, { type: "reorder", direction: "later" });
    expect(childrenOf(result.state.tree, "frac")).toEqual(["den", "num"]);
    expect(result.announcement?.text).toContain("Moved numerator term 5 after denominator term 1.");
    // Still a two-operand fraction: no new error was introduced.
    expect(validateDocument(result.state.tree).issues.filter((issue) => issue.severity === "error")).toEqual([]);
  });

  it("refuses the first and last part with a sentence, not an error", () => {
    const state = createAppState({ cursorId: "lhsTerm" });
    const result = reduce(state, { type: "reorder", direction: "earlier" });
    expect(result.state.tree).toBe(state.tree);
    expect(result.state.history).toHaveLength(0);
    expect(result.announcement?.text).toContain("Term x is already the first part of the row.");
    expect(result.announcement?.hapticClass).not.toBe("error");
  });

  it("refuses a script and the root, leaving the document untouched", () => {
    const script = createAppState({ cursorId: "sup2" });
    const scriptResult = reduce(script, { type: "reorder", direction: "earlier" });
    expect(scriptResult.state.tree).toBe(script.tree);
    expect(scriptResult.announcement?.hapticClass).toBe("error");
    expect(scriptResult.announcement?.text).toContain("stays attached to its base");
    expect(scriptResult.state.history).toHaveLength(0);

    const root = createAppState({ cursorId: "quad" });
    const rootResult = reduce(root, { type: "reorder", direction: "later" });
    expect(rootResult.state.tree).toBe(root.tree);
    expect(rootResult.announcement?.hapticClass).toBe("error");
    expect(rootResult.announcement?.text).toContain("is the whole document");
  });

  it("refuses a bare operator and names the part to move instead", () => {
    const state = createAppState({ cursorId: "plus" });
    const result = reduce(state, { type: "reorder", direction: "earlier" });
    expect(result.state.tree).toBe(state.tree);
    expect(result.state.history).toHaveLength(0);
    expect(result.announcement?.hapticClass).toBe("error");
    expect(result.announcement?.text).toContain("Select term 6 and press , or . to move the two together.");
  });

  it("is documented in help, on the surface, and wired through the reducer", () => {
    const row = helpRows().find((entry) => entry.keys === ", / .");
    expect(row, "keyboard help must list the reorder keys").toBeTruthy();
    expect(row?.action).toContain("Move the selected part");
    expect(row?.action).toContain("U undoes it");
    expect(row?.action).toContain("equation surface");
    expect(html).toContain('<span class="key-legend-item"><kbd>,</kbd><kbd>.</kbd> reorder part</span>');

    expect(mainSource).toContain('apply({ type: "reorder", direction: shortcut === "move-earlier" ? "earlier" : "later" })');
    const guard = 'if ((shortcut === "move-earlier" || shortcut === "move-later") && !inExpression) return;';
    expect(mainSource).toContain(guard);
    // The guard must run before the router dispatches, or preventDefault fires.
    expect(mainSource.indexOf(guard)).toBeLessThan(mainSource.indexOf("    handleShortcut(shortcut);"));
  });
});
