import { describe, expect, it } from "vitest";
import { buildChemistryExample, buildKindShowcase, buildMechanicsExample, buildQuadratic, findNode, getDepth } from "../src/core/tree";
import { isFormControlTarget, shortcutForEvent } from "../src/ui/keys";
import type { Shortcut } from "../src/ui/keys";
import { createAppState, reduce } from "../src/ui/app";
import type { AppAction, AppState } from "../src/ui/app";
import { helpRows } from "../src/ui/describe";

/**
 * Pass 121 (A2 follow-up). The six-press route to the quadratic numerator is
 * already gone (pass 97: Shift+Enter drills, one press root -> numerator, bound
 * re-measured below on the unchanged fixture). This pass pins that route with an
 * exhaustive keymap search over every shipped fixture and closes the edge the
 * browser probe exposed on the same key family:
 *
 * With the export-scope radio focused, Home was claimed by the editor: it moved
 * focus to the equation surface and reset the structural cursor to the root
 * (measured in Chromium against the built bundle: depth 4 numerator -> depth 0),
 * while the radio set itself stayed unchanged. Home is a native control key
 * (first option of a select, start of a range/number field), so the control now
 * keeps it. Escape still means "back to the equation" from every control, so no
 * recovery key is lost.
 */

type KeyPress = { key: string; shiftKey?: boolean };

const KEYS: KeyPress[] = [
  { key: "ArrowLeft" },
  { key: "ArrowRight" },
  { key: "ArrowUp" },
  { key: "ArrowDown" },
  { key: "Enter" },
  { key: "Enter", shiftKey: true },
  { key: "Escape" },
  { key: "Tab" },
  { key: "Tab", shiftKey: true },
  { key: "n" },
  { key: "N" },
  { key: "Home" },
];

function actionFor(shortcut: Shortcut | null, state: AppState): AppAction | null {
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
      return { type: "select", nodeId: state.tree.root };
    default:
      return null;
  }
}

/** Exhaustive breadth-first search through the real key map and reducer. */
function keymapCosts(start: AppState, keys: KeyPress[] = KEYS): Map<string, number> {
  const costs = new Map<string, number>([[start.cursor.nodeId, 0]]);
  let frontier: AppState[] = [start];
  let distance = 0;
  while (frontier.length > 0) {
    distance += 1;
    const next: AppState[] = [];
    for (const state of frontier) {
      for (const press of keys) {
        const action = actionFor(shortcutForEvent(press), state);
        expect(action, `unrouted key ${press.key} shift=${press.shiftKey === true}`).not.toBeNull();
        const step = reduce(state, action!).state;
        const id = step.cursor.nodeId;
        // A trap shows up as a lost cursor, a swapped tree or a stale depth.
        expect(findNode(start.tree, id), `cursor left the tree at ${id}`).toBeTruthy();
        expect(step.tree).toBe(start.tree);
        expect(step.cursor.depth, `depth mismatch at ${id}`).toBe(getDepth(start.tree, id));
        if (costs.has(id)) continue;
        costs.set(id, distance);
        next.push(step);
      }
    }
    frontier = next;
  }
  return costs;
}

function control(tagName: string, type?: string): EventTarget {
  const element = {
    tagName,
    isContentEditable: false,
    getAttribute: (name: string) => (name === "type" && type ? type : null),
  };
  return element as unknown as EventTarget;
}

describe("review 121: Home is released on form controls and the A2 route stays short", () => {
  it("keeps Home off every form control so the control and the cursor cannot disagree", () => {
    for (const target of [
      control("INPUT", "radio"),
      control("INPUT", "checkbox"),
      control("INPUT", "range"),
      control("INPUT", "number"),
      control("SELECT"),
    ]) {
      expect(isFormControlTarget(target)).toBe(true);
      expect(shortcutForEvent({ key: "Home", target })).toBeNull();
    }
  });

  it("still jumps to the root from the equation surface and from a plain container", () => {
    expect(shortcutForEvent({ key: "Home" })).toBe("go-to-root");
    const group = { tagName: "DIV", isContentEditable: false, getAttribute: () => null };
    expect(shortcutForEvent({ key: "Home", target: group as unknown as EventTarget })).toBe(
      "go-to-root",
    );
    // Text entry keeps its own Home too, and Escape is still the way back out.
    expect(shortcutForEvent({ key: "Home", target: control("TEXTAREA") })).toBeNull();
    expect(shortcutForEvent({ key: "Escape", target: control("INPUT", "radio") })).toBe("escape");
  });

  it("measures the quadratic route through the real key map: numerator in one press, every node in five", () => {
    const tree = buildQuadratic();
    const costs = keymapCosts(createAppState({ tree }), KEYS.filter((press) => press.key !== "Home"));
    expect([...costs.keys()].sort()).toEqual(Object.keys(tree.nodes).sort());
    expect(costs.get("num")).toBe(1);
    expect(Math.max(...costs.values())).toBeLessThanOrEqual(5);
  });

  it("reaches every node of every shipped fixture with no traps and no stale depth", () => {
    for (const tree of [buildQuadratic(), buildKindShowcase(), buildChemistryExample(), buildMechanicsExample()]) {
      const costs = keymapCosts(createAppState({ tree }));
      expect([...costs.keys()].sort(), `unreachable node in ${tree.root}`).toEqual(
        Object.keys(tree.nodes).sort(),
      );
    }
  });

  it("documents the control boundary next to the Home key", () => {
    const row = helpRows().find((entry) => entry.keys === "Home");
    expect(row).toBeDefined();
    expect(row?.action.toLowerCase()).toContain("whole equation");
    expect(row?.action.toLowerCase()).toContain("control");
  });
});
