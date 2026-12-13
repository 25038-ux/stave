import { describe, expect, it } from "vitest";
import { buildQuadratic, getDepth } from "../src/core/tree";
import type { CursorState } from "../src/core/types";
import { shortcutForEvent } from "../src/ui/keys";
import type { Shortcut } from "../src/ui/keys";
import { createAppState, reduce } from "../src/ui/app";
import type { AppAction, AppState } from "../src/ui/app";

/**
 * A2 evidence, end to end through the published key map.
 *
 * review-3 measures the cursor core and review-10 measures the reducer. This
 * file closes the remaining gap: the same exhaustive breadth-first search, but
 * every edge is a real key event resolved by `shortcutForEvent` and applied by
 * `reduce`. It therefore measures what a keyboard user actually gets, and it
 * proves no documented key shadows another (for example a quick-symbol slot
 * stealing `n`).
 *
 * The literal spec row says "5 keys or fewer" from the root. With the operand
 * scan (`n` / `Shift+N`) published in the help table and the legend, every one
 * of the 13 demo nodes is reached within 5 keys; the numerator is 3 (`n n n`).
 */

type KeyPress = { key: string; shiftKey?: boolean };

/** The documented structural and operand-scan keys, as they arrive from the DOM. */
const DOCUMENTED_KEYS: KeyPress[] = [
  { key: "ArrowLeft" },
  { key: "ArrowRight" },
  { key: "ArrowUp" },
  { key: "ArrowDown" },
  { key: "Enter" },
  { key: "Escape" },
  { key: "Tab" },
  { key: "Tab", shiftKey: true },
  { key: "n" },
  { key: "N" },
];

const EXPECTED_SHORTCUTS: Array<[KeyPress, Shortcut]> = [
  [{ key: "ArrowLeft" }, "left"],
  [{ key: "ArrowRight" }, "right"],
  [{ key: "ArrowUp" }, "up"],
  [{ key: "ArrowDown" }, "down"],
  [{ key: "Enter" }, "enter"],
  [{ key: "Escape" }, "escape"],
  [{ key: "Tab" }, "tab"],
  [{ key: "Tab", shiftKey: true }, "shiftTab"],
  [{ key: "n" }, "next-operand"],
  [{ key: "N" }, "previous-operand"],
];

/** Shortcuts that move the cursor, mapped to the action `main.ts` dispatches. */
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
    case "next-operand":
      return { type: "scan-operand", direction: "next" };
    case "previous-operand":
      return { type: "scan-operand", direction: "previous" };
    default:
      return null;
  }
}

const KEY_ACTIONS: Array<[KeyPress, Shortcut, AppAction]> = EXPECTED_SHORTCUTS.map(([press, shortcut]) => {
  const action = actionFor(shortcut);
  if (!action) throw new Error(`no action for ${shortcut}`);
  return [press, shortcut, action];
});

type Route = { state: AppState; keys: KeyPress[] };

/** Exhaustive breadth-first search over real key presses applied by `reduce`. */
function keymapCosts(root: AppState): Map<string, Route> {
  const routes = new Map<string, Route>();
  routes.set(root.cursor.nodeId, { state: root, keys: [] });
  let frontier: Route[] = [{ state: root, keys: [] }];
  while (frontier.length > 0) {
    const next: Route[] = [];
    for (const route of frontier) {
      for (const [press, , action] of KEY_ACTIONS) {
        const transition = reduce(route.state, action);
        const id = transition.state.cursor.nodeId;
        // Traps would show up here: a key that loses the cursor.
        expect(id).toBeTruthy();
        expect(transition.state.tree).toBe(root.tree);
        if (routes.has(id)) continue;
        routes.set(id, { state: transition.state, keys: [...route.keys, press] });
        next.push(routes.get(id)!);
      }
    }
    frontier = next;
  }
  return routes;
}

describe("A2 route measured through the published key map", () => {
  it("resolves every documented key to its command without shadowing", () => {
    for (const [press, shortcut] of EXPECTED_SHORTCUTS) {
      expect(shortcutForEvent(press), `${press.key} (shift=${press.shiftKey === true})`).toBe(shortcut);
    }
    // Every documented key produces a distinct command: none is swallowed.
    const resolved = EXPECTED_SHORTCUTS.map(([press]) => shortcutForEvent(press));
    expect(new Set(resolved).size).toBe(resolved.length);
  });

  it("reaches all 13 demo nodes within 5 keys, none by a trap", () => {
    const state = createAppState({ tree: buildQuadratic() });
    const routes = keymapCosts(state);
    const all = Object.keys(state.tree.nodes).sort();
    expect([...routes.keys()].sort()).toEqual(all);
    const worst = Math.max(...[...routes.values()].map((route) => route.keys.length));
    expect(worst).toBeLessThanOrEqual(5);
    // Every arrival is announced with its depth and the new cursor is consistent.
    for (const [id, route] of routes) {
      expect(route.state.cursor.nodeId).toBe(id);
      expect(route.state.cursor.depth).toBe(getDepth(state.tree, id));
      expect(route.state.speechLine.length).toBeGreaterThan(0);
    }
  });

  it("reaches the numerator in 3 keys: n n n", () => {
    const state = createAppState({ tree: buildQuadratic() });
    const route = keymapCosts(state).get("num");
    expect(route).toBeDefined();
    // Three published presses, applied end to end: superscript, minus, numerator.
    let walked = state;
    const presses: KeyPress[] = [{ key: "n" }, { key: "n" }, { key: "n" }];
    for (const press of presses) {
      const action = actionFor(shortcutForEvent(press));
      expect(action).not.toBeNull();
      walked = reduce(walked, action!).state;
    }
    expect(route!.keys.length).toBe(3);
    expect(walked.cursor.nodeId).toBe("num");
    expect(walked.cursor.depth).toBe(4);
    expect(walked.cursor.path[walked.cursor.path.length - 1]).toBe("num");
    expect(walked.speechLine).toContain("numerator");
  });

  it("keeps the demo beats on the same nodes", () => {
    let state = createAppState({ tree: buildQuadratic() });
    for (let i = 0; i < 3; i += 1) {
      state = reduce(state, { type: "scan-operand", direction: "next" }).state;
    }
    expect(state.cursor.nodeId).toBe("num");

    const up = reduce(state, { type: "move", command: "up" });
    expect(up.state.cursor.nodeId).toBe("frac");
    const down = reduce(up.state, { type: "move", command: "down" });
    expect(down.state.cursor.nodeId).toBe("num");
    const right = reduce(state, { type: "move", command: "right" });
    expect(right.state.cursor.nodeId).toBe("den");
    const back = reduce(right.state, { type: "scan-operand", direction: "previous" });
    expect(back.state.cursor.nodeId).toBe("num");
  });

  it("announces the operand-scan edge instead of failing silently", () => {
    let state = createAppState({ tree: buildQuadratic() });
    // Scan to the final operand token (the right-hand 0).
    for (let i = 0; i < 20; i += 1) {
      const step = reduce(state, { type: "scan-operand", direction: "next" });
      if (step.state.cursor.nodeId === state.cursor.nodeId) break;
      state = step.state;
    }
    expect(state.cursor.nodeId).toBe("zero");
    const edge = reduce(state, { type: "scan-operand", direction: "next" });
    expect(edge.state.cursor.nodeId).toBe("zero");
    expect(edge.announcement?.text ?? edge.state.speechLine).toContain("Already at the last operand.");
  });
});
