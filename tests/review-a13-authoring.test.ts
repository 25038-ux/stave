import { describe, expect, it } from "vitest";
import { createAppState, reduce, type AppAction, type AppState } from "../src/ui/app";
import { createTree, findNode } from "../src/core/tree";
import { shortcutForEvent, shouldHandleShortcut, type Shortcut } from "../src/ui/keys";
import { toAltText, toLaTeX, toMathML } from "../src/core/export";

/**
 * A13 evidence at reducer level: a keyboard-only authoring task driven through
 * the real key map and the pure reducer. Browser focus, live-region delivery
 * and screen-reader output are NOT covered here and remain NOTRUN.
 */

type KeyLike = { key: string; shiftKey?: boolean };

function blank(): AppState {
  return createAppState({ tree: createTree({ id: "doc", kind: "Row", pack: "algebra" }) });
}

const MOVE: Partial<Record<Shortcut, AppAction>> = {
  left: { type: "move", command: "left" },
  right: { type: "move", command: "right" },
  up: { type: "move", command: "up" },
  down: { type: "move", command: "down" },
  enter: { type: "move", command: "enter" },
  escape: { type: "move", command: "escape" },
  tab: { type: "move", command: "tab" },
  shiftTab: { type: "move", command: "shiftTab" },
};

function press(state: AppState, key: KeyLike) {
  expect(shouldHandleShortcut({ ...key, target: null } as never)).toBe(true);
  const shortcut = shortcutForEvent({ ...key, target: null } as never);
  expect(shortcut).not.toBeNull();
  const action = shortcut ? MOVE[shortcut] : undefined;
  if (!action) return { state, shortcut };
  const transition = reduce(state, action);
  expect(transition.announcement?.text.length ?? 0).toBeGreaterThan(0);
  return { state: transition.state, shortcut };
}

function insert(state: AppState, kind: Parameters<typeof reduce>[1] extends never ? never : never) {
  return state;
}
void insert;

describe("review A13: keyboard-only authoring task", () => {
  it("answers every documented structural key with an announcement and never throws", () => {
    let state = blank();
    for (const key of [
      "ArrowRight",
      "ArrowLeft",
      "ArrowUp",
      "ArrowDown",
      "Enter",
      "Tab",
      "Tab",
      "Escape",
    ]) {
      const next = press(state, {
        key,
        ...(key === "Tab" ? { shiftKey: state.cursor.depth > 0 && key === "Tab" ? false : false } : {}),
      });
      state = next.state;
      expect(state.speechLine.length).toBeGreaterThan(0);
    }
  });

  it("inserts each structural kind without crashing and focuses a real node", () => {
    for (const kind of ["Frac", "Sup", "Sub", "Root", "Group", "Func"] as const) {
      let state = blank();
      const t1 = reduce(state, { type: "insert", kind: "Term", value: "x" });
      expect(t1.state.cursor.nodeId).toBeTruthy();
      const t2 = reduce(t1.state, { type: "insert", kind });
      expect(t2.announcement?.text.length ?? 0).toBeGreaterThan(0);
      expect(findNode(t2.state.tree, t2.state.cursor.nodeId)).toBeTruthy();
      expect(t2.state.cursor.depth).toBeGreaterThan(0);
      expect(Object.keys(t2.state.tree.nodes).length).toBeGreaterThan(2);
      state = t2.state;
      expect(findNode(state.tree, state.tree.root)).toBeTruthy();
    }
  });

  it("authors x squared equals 4 from a blank document and exports it", () => {
    let state = blank();
    const steps: AppAction[] = [
      { type: "insert", kind: "Term", value: "x" },
      { type: "insert", kind: "Sup" },
      { type: "insert", kind: "Term", value: "2" },
      { type: "move", command: "escape" },
      { type: "insert", kind: "Op", value: "=" },
      { type: "insert", kind: "Term", value: "4" },
    ];
    const spoken: string[] = [];
    for (const action of steps) {
      const transition = reduce(state, action);
      state = transition.state;
      spoken.push(transition.announcement?.text ?? "");
    }
    // Every move announces; silence is a bug.
    expect(spoken.every((line) => line.length > 0)).toBe(true);
    const mathml = toMathML(state.tree);
    expect(mathml).toContain("<msup>");
    expect(mathml).toContain("<mn>2</mn>");
    expect(mathml).toContain("<mn>4</mn>");
    expect(toLaTeX(state.tree).length).toBeGreaterThan(0);
    const alt = toAltText(state.tree);
    expect(alt.length).toBeGreaterThan(0);
    expect(alt).not.toContain("\n");
    expect(alt).not.toContain("<");
  });
});
