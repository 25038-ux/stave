import { describe, expect, it } from "vitest";
import main from "../src/main.ts?raw";
import { getDepth } from "../src/core/tree";
import { buildQuadratic } from "../src/core/tree";
import { shortcutForEvent } from "../src/ui/keys";
import type { Shortcut } from "../src/ui/keys";
import { createAppState, reduce } from "../src/ui/app";
import type { AppAction, AppState } from "../src/ui/app";
import { helpRows } from "../src/ui/describe";

/**
 * Pass 97 (A2): the structural route to the deepest operand was six arrow
 * presses. The fixture is fixed and the arrows-only cost map is pinned by
 * review-10, so retuning `moveCursor` is out of the question; the additive
 * remedy is one documented key.
 *
 * Shift+Enter drills: it keeps descending through first children to the
 * innermost operand. On the quadratic demo that is one press root -> numerator,
 * and it is the structural counterpart of the `N` operand scan (which jumps
 * between leaves in document order and cannot reach a container directly).
 *
 * Measured through the real key map (`shortcutForEvent` + `reduce`), exhaustive
 * BFS: all 13 nodes reachable, no traps, worst case well inside the A2 bound.
 * The arrows-only map is re-measured here unchanged, so the fixed fixture and
 * the existing navigation are proven untouched.
 */

type KeyPress = { key: string; shiftKey?: boolean };

const ARROWS_KEYS: KeyPress[] = [
  { key: "ArrowLeft" },
  { key: "ArrowRight" },
  { key: "ArrowUp" },
  { key: "ArrowDown" },
  { key: "Enter" },
  { key: "Escape" },
  { key: "Tab" },
  { key: "Tab", shiftKey: true },
];

const DOCUMENTED_KEYS: KeyPress[] = [
  ...ARROWS_KEYS,
  { key: "n" },
  { key: "N" },
  { key: "Enter", shiftKey: true },
];

function actionFor(shortcut: Shortcut | null): AppAction | null {
  switch (shortcut) {
    case "left":
    case "right":
    case "up":
    case "down":
    case "enter":
    case "escape":
    case "tab":
    case "shiftTab":
      return { type: "move", command: shortcut };
    case "deepest":
      return { type: "deepest" };
    case "next-operand":
      return { type: "scan-operand", direction: "next" };
    case "previous-operand":
      return { type: "scan-operand", direction: "previous" };
    default:
      return null;
  }
}

function walk(state: AppState, presses: KeyPress[]): AppState {
  let next = state;
  for (const press of presses) {
    const action = actionFor(shortcutForEvent(press));
    if (!action) throw new Error(`unrouted key ${press.key}`);
    next = reduce(next, action).state;
  }
  return next;
}

/** Exhaustive breadth-first search over real key presses applied by `reduce`. */
function keymapCosts(root: AppState, keys: KeyPress[]): Map<string, number> {
  const costs = new Map<string, number>();
  costs.set(root.cursor.nodeId, 0);
  let frontier: AppState[] = [root];
  let distance = 0;
  while (frontier.length > 0) {
    distance += 1;
    const next: AppState[] = [];
    for (const state of frontier) {
      for (const press of keys) {
        const action = actionFor(shortcutForEvent(press));
        expect(action, `no action for ${press.key} shift=${press.shiftKey === true}`).not.toBeNull();
        const transition = reduce(state, action!);
        const id = transition.state.cursor.nodeId;
        // A trap would show up as a lost or inconsistent cursor.
        expect(id).toBeTruthy();
        expect(transition.state.tree).toBe(root.tree);
        expect(transition.state.cursor.depth).toBe(getDepth(root.tree, id));
        if (costs.has(id)) continue;
        costs.set(id, distance);
        next.push(transition.state);
      }
    }
    frontier = next;
  }
  return costs;
}

const state = () => createAppState({ tree: buildQuadratic() });

describe("review-97 Shift+Enter drills to the innermost operand", () => {
  it("maps Shift+Enter to the deepest jump without touching plain Enter", () => {
    expect(shortcutForEvent({ key: "Enter", shiftKey: true })).toBe("deepest");
    expect(shortcutForEvent({ key: "Enter" })).toBe("enter");
    // Typing still wins, and modified chords stay with the browser/OS.
    expect(
      shortcutForEvent({
        key: "Enter",
        shiftKey: true,
        target: { tagName: "TEXTAREA", isContentEditable: false } as unknown as EventTarget,
      }),
    ).toBeNull();
    expect(shortcutForEvent({ key: "Enter", shiftKey: true, ctrlKey: true })).toBeNull();
  });

  it("reaches the numerator in one press with a full path announcement", () => {
    const transition = reduce(state(), { type: "deepest" });
    expect(transition.state.cursor.nodeId).toBe("num");
    expect(transition.state.cursor.depth).toBe(4);
    // Orientation survives the shortcut: the path is spoken, not skipped.
    expect(transition.state.speechLine).toContain("numerator");
    expect(transition.state.speechLine).toContain("Path:");
    expect(transition.state.speechLine).not.toContain("Already at the innermost point");
  });

  it("is a no-op with an explanation on a leaf", () => {
    const atLeaf = walk(state(), [{ key: "n" }, { key: "n" }, { key: "n" }]);
    expect(atLeaf.cursor.nodeId).toBe("num");
    const transition = reduce(atLeaf, { type: "deepest" });
    expect(transition.state.cursor.nodeId).toBe("num");
    expect(transition.state.speechLine).toContain("Already at the innermost point of this part.");
  });

  it("drills from any container, not only the root", () => {
    // From the left-hand row, the deepest operand is still the numerator.
    const atLhs = walk(state(), [{ key: "ArrowDown" }]);
    expect(atLhs.cursor.nodeId).toBe("lhs");
    expect(reduce(atLhs, { type: "deepest" }).state.cursor.nodeId).toBe("num");
  });

  it("keeps every demo node reachable within the A2 bound of 5", () => {
    const start = state();
    const costs = keymapCosts(start, DOCUMENTED_KEYS);
    expect([...costs.keys()].sort()).toEqual(Object.keys(start.tree.nodes).sort());
    expect(Math.max(...costs.values())).toBeLessThanOrEqual(5);
    expect(costs.get("num")).toBe(1);
  });

  it("does not retune the arrows-only route: the numerator still costs 6", () => {
    const start = state();
    const costs = keymapCosts(start, ARROWS_KEYS);
    expect([...costs.keys()].sort()).toEqual(Object.keys(start.tree.nodes).sort());
    expect(costs.get("num")).toBe(6);
    expect(costs.get("den")).toBe(5);
    expect(costs.get("frac")).toBe(5);
  });

  it("leaves the fixed quadratic fixture intact: 13 nodes, same ids", () => {
    const tree = buildQuadratic();
    expect(Object.keys(tree.nodes).sort()).toEqual([
      "den",
      "eq",
      "frac",
      "lhs",
      "lhsTerm",
      "minus",
      "num",
      "plus",
      "quad",
      "six",
      "sup2",
      "x",
      "zero",
    ]);
    expect(getDepth(tree, "num")).toBe(4);
  });

  it("is published in the help table and wired through the real key handler", () => {
    const row = helpRows().find((entry) => entry.keys === "Shift+Enter");
    expect(row).toBeDefined();
    expect(row?.action).toContain("innermost point");
    // main.ts must route the shortcut and must not steal it from a focused control.
    expect(main).toContain('apply({ type: "deepest" })');
    expect(main).toMatch(/shortcut === "deepest"/);
  });
});
