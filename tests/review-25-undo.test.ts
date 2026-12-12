import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import { buildQuadratic } from "../src/core/tree";
import { exportTree } from "../src/core/export";
import { findNode } from "../src/core/tree";
import { createAppState, reduce } from "../src/ui/app";
import { HISTORY_LIMIT, pushEdit, takeEdit, undoDepth, type EditSnapshot } from "../src/ui/history";
import { shortcutForEvent } from "../src/ui/keys";
import { helpRows } from "../src/ui/describe";

/**
 * Pass 20 (feature discovery): local undo for destructive authoring edits.
 *
 * Before this change the document was one-way. "Remove selected" deleted the
 * selected node and its whole subtree, a value commit overwrote the old token
 * and Reset replaced the document; the only recovery was Reset, which discards
 * everything. For a keyboard user who cannot glance at the result, a slip was
 * unrecoverable. Measured claim: one undo restores the byte-identical MathML,
 * LaTeX and alt-text exports and puts the cursor back on the removed node.
 */

const X_SUBTREE = 4; // x, frac, num, den

function selectX() {
  return reduce(createAppState(), { type: "select", nodeId: "x" }).state;
}

describe("review-25 undo: bounded snapshot stack", () => {
  const snapshot = (label: string): EditSnapshot => ({
    tree: buildQuadratic(),
    cursorId: "quad",
    label,
  });

  it("pops the newest snapshot and leaves the rest untouched", () => {
    const stack = pushEdit(pushEdit([], snapshot("one")), snapshot("two"));
    const taken = takeEdit(stack);
    expect(taken.entry?.label).toBe("two");
    expect(taken.rest.map((entry) => entry.label)).toEqual(["one"]);
    expect(undoDepth(taken.rest)).toBe(1);
  });

  it("reports an empty stack rather than throwing", () => {
    expect(takeEdit([])).toEqual({ entry: null, rest: [] });
    expect(undoDepth([])).toBe(0);
  });

  it("keeps only the newest HISTORY_LIMIT snapshots", () => {
    let stack: EditSnapshot[] = [];
    for (let index = 0; index < HISTORY_LIMIT + 5; index += 1) {
      stack = pushEdit(stack, snapshot(`edit ${index}`));
    }
    expect(stack.length).toBe(HISTORY_LIMIT);
    expect(stack[0].label).toBe("edit 5");
    expect(stack[stack.length - 1].label).toBe(`edit ${HISTORY_LIMIT + 4}`);
  });
});

describe("review-25 undo: reducer", () => {
  it("restores a removed node and its subtree, and the cursor returns to it", () => {
    const before = selectX();
    const removed = reduce(before, { type: "remove" });
    expect(findNode(removed.state.tree, "x")).toBeUndefined();
    expect(removed.state.cursor.nodeId).toBe("lhs");
    expect(undoDepth(removed.state.history)).toBe(1);
    expect(removed.announcement?.text).toContain("Press U to undo.");

    const undone = reduce(removed.state, { type: "undo" });
    expect(undone.state.tree).toEqual(before.tree);
    expect(undone.state.cursor.nodeId).toBe("x");
    expect(undoDepth(undone.state.history)).toBe(0);
    expect(undone.announcement?.text).toContain("Undone: removed term x");
    expect(undone.announcement?.text).toContain("No earlier edit is left to undo.");
  });

  it("restores the exact export bundle a remove had changed", () => {
    const before = selectX();
    const original = exportTree(before.tree);
    const removed = reduce(before, { type: "remove" });
    const damaged = exportTree(removed.state.tree);
    expect(damaged.altText).not.toBe(original.altText);

    const undone = reduce(removed.state, { type: "undo" });
    expect(exportTree(undone.state.tree)).toEqual(original);
    expect(exportTree(undone.state.tree).mathml).toBe(original.mathml);
    expect(exportTree(undone.state.tree).latex).toBe(original.latex);
  });

  it("steps back through several edits one at a time", () => {
    let state = selectX();
    state = reduce(state, { type: "remove" }).state;
    state = reduce(state, { type: "insert", kind: "Term", value: "9" }).state;
    state = reduce(state, { type: "set-value", nodeId: "six", value: "7" }).state;
    expect(undoDepth(state.history)).toBe(3);
    expect(findNode(state.tree, "six")?.value).toBe("7");

    state = reduce(state, { type: "undo" }).state;
    expect(findNode(state.tree, "six")?.value).toBe("6");
    expect(findNode(state.tree, "x")).toBeUndefined();

    state = reduce(state, { type: "undo" }).state;
    expect(findNode(state.tree, "x")).not.toBeNull();
    expect(Object.values(state.tree.nodes).some((node) => node.value === "9")).toBe(false);
    // The mirror still has a cursor description to read after the undo.
    expect(state.speechLine.length).toBeGreaterThan(0);

    state = reduce(state, { type: "undo" }).state;
    expect(state.tree).toEqual(buildQuadratic());
    expect(undoDepth(state.history)).toBe(0);
  });

  it("undoes a Reset instead of losing the document", () => {
    let state = selectX();
    state = reduce(state, { type: "remove" }).state;
    const edited = state.tree;
    const reset = reduce(state, { type: "reset" });
    expect(reset.state.tree).toEqual(buildQuadratic());
    const undone = reduce(reset.state, { type: "undo" }).state;
    // The snapshot is taken at Reset time, so the cursor returns to where the
    // author was standing when they reset (the parent of the removed node).
    expect(undone.tree).toEqual(edited);
    expect(undone.cursor.nodeId).toBe("lhs");
  });

  it("says so plainly when there is nothing to undo", () => {
    const state = createAppState();
    const result = reduce(state, { type: "undo" });
    expect(result.announcement?.text).toContain("Nothing to undo.");
    expect(result.state.tree).toEqual(state.tree);
    expect(result.state.cursor.nodeId).toBe("quad");
    expect(undoDepth(result.state.history)).toBe(0);
  });

  it("never records moves, selections, settings or a refused removal", () => {
    let state = createAppState();
    for (const action of [
      { type: "move", command: "down" },
      { type: "move", command: "left" },
      { type: "scan-operand", direction: "next" },
      { type: "select", nodeId: "x" },
      { type: "settings", patch: { haptics: false } },
      { type: "set-pack", pack: "chem" },
      { type: "go-to-issue", direction: "next" },
    ] as const) {
      state = reduce(state, action).state;
      expect(undoDepth(state.history)).toBe(0);
    }
    // The root cannot be removed; a refused edit must not create an undo step.
    state = reduce(state, { type: "select", nodeId: "quad" }).state;
    const refused = reduce(state, { type: "remove" });
    expect(refused.announcement?.text).toContain("root row cannot be removed");
    expect(undoDepth(refused.state.history)).toBe(0);
  });

  it("keeps the restored cursor valid even for a stale snapshot id", () => {
    let state = selectX();
    state = reduce(state, { type: "remove" }).state;
    // Simulate a snapshot whose cursor node is gone from the snapshot tree.
    const broken = {
      ...state,
      history: [{ tree: state.tree, cursorId: "no-such-node", label: "ghost edit" }],
    };
    const undone = reduce(broken, { type: "undo" });
    expect(findNode(undone.state.tree, undone.state.cursor.nodeId)).not.toBeNull();
    expect(undone.state.cursor.nodeId).toBe("quad");
  });
});

describe("review-25 undo: keyboard and surface wiring", () => {
  it("maps U to undo but leaves browser chords and text fields alone", () => {
    expect(shortcutForEvent({ key: "u" })).toBe("undo");
    expect(shortcutForEvent({ key: "U", shiftKey: true })).toBe("undo");
    // Ctrl/Cmd/Alt+Z and any shortcut inside a field stay with the browser.
    expect(shortcutForEvent({ key: "u", ctrlKey: true })).toBeNull();
    expect(shortcutForEvent({ key: "u", metaKey: true })).toBeNull();
    const input = { tagName: "INPUT" } as unknown as EventTarget;
    expect(shortcutForEvent({ key: "u", target: input })).toBeNull();
  });

  it("documents the key beside the other named shortcuts", () => {
    const row = helpRows().find((entry) => entry.keys === "U");
    expect(row?.action).toContain("Undo");
    expect(helpRows().filter((entry) => entry.keys === "U")).toHaveLength(1);
  });

  it("ships an Undo button that starts disabled", () => {
    expect(html).toMatch(/id="undo-button"[^>]*disabled/);
    expect(html.indexOf('id="undo-button"')).toBeGreaterThan(html.indexOf('id="remove-button"'));
  });
});

describe("review-25 undo: the Reset button is recoverable too", () => {
  it("undoes a whole-document replacement byte-for-byte", () => {
    let state = reduce(createAppState(), { type: "select", nodeId: "six" }).state;
    state = reduce(state, { type: "insert", kind: "Term" }).state;
    const before = exportTree(state.tree);

    // Exactly what the Reset button does in main.ts: fresh document in, old out.
    const replaced = reduce(state, {
      type: "replace-tree",
      tree: buildQuadratic(),
      pack: "algebra",
      cursorId: "quad",
    });
    expect(replaced.state.tree).toEqual(buildQuadratic());
    expect(undoDepth(replaced.state.history)).toBeGreaterThan(0);

    const undone = reduce(replaced.state, { type: "undo" });
    expect(exportTree(undone.state.tree)).toEqual(before);
    expect(undone.announcement?.text).toContain("the document was replaced");
  });

  it("restores the lexicon and reading settings the old document was authored under", () => {
    let state = reduce(createAppState(), { type: "set-pack", pack: "chem" }).state;
    state = reduce(state, { type: "settings", patch: { haptics: false, register: "verbose" } }).state;

    const replaced = reduce(state, {
      type: "replace-tree",
      tree: buildQuadratic(),
      pack: "algebra",
      cursorId: "quad",
    }).state;
    expect(replaced.pack).toBe("algebra");

    const undone = reduce(replaced, { type: "undo" }).state;
    expect(undone.pack).toBe("chem");
    expect(undone.settings.haptics).toBe(false);
    expect(undone.settings.register).toBe("verbose");
  });

  it("leaves current preferences alone when undoing an ordinary edit", () => {
    let state = reduce(createAppState(), { type: "select", nodeId: "x" }).state;
    state = reduce(state, { type: "remove" }).state;
    const switched = reduce(state, { type: "set-pack", pack: "mech" }).state;
    const undone = reduce(switched, { type: "undo" }).state;
    expect(findNode(undone.tree, "x")).not.toBeNull();
    expect(undone.pack).toBe("mech");
  });

  it("does not record a rejected replacement", () => {
    const state = createAppState();
    const invalid = { version: 1, rootId: "missing", nodes: {} } as never;
    const rejected = reduce(state, { type: "replace-tree", tree: invalid });
    expect(rejected.announcement?.text).toContain("structurally invalid");
    expect(undoDepth(rejected.state.history)).toBe(0);
  });
});
