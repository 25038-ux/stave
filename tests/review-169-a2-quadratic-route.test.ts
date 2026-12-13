import { describe, expect, it } from "vitest";
import {
  buildChemistryExample,
  buildKindShowcase,
  buildMechanicsExample,
  buildQuadratic,
  getDepth,
} from "../src/core/tree";
import type { StaveTree } from "../src/core/types";
import { shortcutForEvent } from "../src/ui/keys";
import type { Shortcut } from "../src/ui/keys";
import { createAppState, reduce } from "../src/ui/app";
import type { AppAction, AppState } from "../src/ui/app";

/**
 * Review 169 — A2, the six-key route to the fraction numerator.
 *
 * STATUS.md used to report the quadratic fixture's worst node as `num` in 6
 * keys. Passes 97/121 added Shift+Enter (`deepest`) and Home (`go-to-root`),
 * so the claim is stale: this test measures the route a user actually has —
 * events through `shortcutForEvent` into the real reducer — and pins it, so
 * the six-key route cannot quietly come back and the fixture cannot be
 * retuned to flatter the number.
 */

type KeyPress = { key: string; shiftKey?: boolean };

/** The pre-existing navigation keys, unchanged since review-3. */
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

/** Exactly the structural keys the help table documents (describe.ts). */
const DOCUMENTED_KEYS: KeyPress[] = [
  ...ARROWS_KEYS,
  { key: "n" },
  { key: "N" },
  { key: "Enter", shiftKey: true },
  { key: "Home" },
];

function actionFor(shortcut: Shortcut | null, rootId: string): AppAction | null {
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
    case "go-to-root":
      return { type: "select", nodeId: rootId };
    default:
      return null;
  }
}

/**
 * Breadth-first minimal key count from the root to every node. Every edge is
 * checked for the invariant that matters for A2: the cursor's announced depth
 * equals the node's real depth after each press, so a route can never be
 * "short" by claiming a wrong depth.
 */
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
        const action = actionFor(shortcutForEvent(press), root.tree.root);
        if (!action) throw new Error(`unrouted key ${press.key}`);
        const transition = reduce(state, action);
        const id = transition.state.cursor.nodeId;
        expect(getDepth(root.tree, id)).toBe(transition.state.cursor.depth);
        if (costs.has(id)) continue;
        costs.set(id, distance);
        next.push(transition.state);
      }
    }
    frontier = next;
  }
  return costs;
}

const FIXTURES: [string, () => StaveTree][] = [
  ["quadratic", buildQuadratic],
  ["chemistry", buildChemistryExample],
  ["mechanics", buildMechanicsExample],
  ["showcase", buildKindShowcase],
];

function worst(costs: Map<string, number>, ids: string[]): [string, number] {
  return ids.reduce<[string, number]>(
    (best, id) => ((costs.get(id) ?? 0) > best[1] ? [id, costs.get(id) ?? 0] : best),
    [ids[0], costs.get(ids[0]) ?? 0],
  );
}

describe("review-169 A2: documented key route on the quadratic fixture", () => {
  const state = createAppState({ tree: buildQuadratic() });
  const ids = Object.keys(state.tree.nodes).sort();
  const arrows = keymapCosts(state, ARROWS_KEYS);
  const documented = keymapCosts(state, DOCUMENTED_KEYS);

  it("keeps the 13-node fixture exactly as measured before", () => {
    expect(ids.length).toBe(13);
    expect(ids).toContain("num");
    expect(ids).toContain("den");
    expect(getDepth(state.tree, "num")).toBe(4);
  });

  it("reaches the numerator in one documented key", () => {
    expect(documented.get("num")).toBe(1);
    const drilled = reduce(state, { type: "deepest" });
    expect(drilled.state.cursor.nodeId).toBe("num");
    expect(drilled.state.cursor.depth).toBe(4);
  });

  it("bounds every documented route at three keys", () => {
    expect(worst(documented, ids)).toEqual(["plus", 3]);
    for (const id of ids) expect(documented.get(id)).toBeLessThanOrEqual(3);
  });

  it("leaves the arrows-only route and the fixture untouched", () => {
    // The fixture was not weakened and moveCursor was not retuned: six arrow
    // presses still reach the numerator, which is what STATUS.md pinned.
    expect(arrows.get("num")).toBe(6);
    expect(documented.get("num")).toBe(1);
    expect(frictionNote(arrows)).toBe(6);
  });
});

function frictionNote(costs: Map<string, number>): number {
  return costs.get("num") ?? -1;
}

describe("review-169 A2: the same keys on the other fixtures", () => {
  for (const [name, build] of FIXTURES) {
    it(`${name}: every node reachable, no trap, depth always correct`, () => {
      const state = createAppState({ tree: build() });
      const ids = Object.keys(state.tree.nodes).sort();
      const arrows = keymapCosts(state, ARROWS_KEYS);
      const documented = keymapCosts(state, DOCUMENTED_KEYS);

      // No node is unreachable and the shortcut keys never cost more than the
      // arrows-only route does.
      for (const id of ids) {
        expect(documented.has(id)).toBe(true);
        expect(documented.get(id)).toBeLessThanOrEqual(arrows.get(id) ?? 0);
      }

      // Escape climbs to the parent, so depth presses from anywhere reach the
      // root: no route can strand the cursor inside a subtree.
      for (const id of ids) {
        let current = reduce(createAppState({ tree: build() }), {
          type: "select",
          nodeId: id,
        }).state;
        expect(current.cursor.nodeId).toBe(id);
        for (let step = getDepth(state.tree, id); step > 0; step -= 1) {
          current = reduce(current, { type: "move", command: "escape" }).state;
          expect(current.cursor.depth).toBe(step - 1);
        }
        expect(current.cursor.nodeId).toBe(state.tree.root);
      }
    });
  }

  it("records the measured worst cases so a change is visible", () => {
    // Measured, not asserted as a requirement: only the quadratic fixture is
    // part of the demo and A2's bound. On a wide tree the shortcuts save
    // nothing, because `deepest` only descends and Home only returns.
    const expected: Record<string, number> = {
      quadratic: 3,
      chemistry: 6,
      mechanics: 4,
      showcase: 15,
    };
    for (const [name, build] of FIXTURES) {
      const state = createAppState({ tree: build() });
      const ids = Object.keys(state.tree.nodes).sort();
      expect(worst(keymapCosts(state, DOCUMENTED_KEYS), ids)[1]).toBe(expected[name]);
    }
  });
});
