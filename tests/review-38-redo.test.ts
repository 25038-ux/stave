import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import main from "../src/main.ts?raw";
import { buildQuadratic, findNode } from "../src/core/tree";
import { exportTree } from "../src/core/export";
import { createAppState, reduce } from "../src/ui/app";
import { HISTORY_LIMIT, pushEdit, takeEdit, undoDepth, type EditSnapshot } from "../src/ui/history";
import { shortcutForEvent } from "../src/ui/keys";
import { helpRows } from "../src/ui/describe";

/**
 * Pass 35 (feature discovery): redo after undo.
 *
 * Reproduced gap before the change: U undoes a destructive edit by taking the
 * snapshot off `history`, and the taken snapshot was discarded. A second slip
 * (pressing U once too often, or undoing to compare two versions of a term)
 * therefore left the author with no way forward except re-authoring the edit
 * node by node. Measured claim for this pass: after one undo, one redo restores
 * the byte-identical MathML, LaTeX and alt-text exports of the undone edit and
 * puts the cursor back where the edit had left it.
 */

function selectX() {
  return reduce(createAppState(), { type: "select", nodeId: "x" }).state;
}

function removeXThenUndo() {
  const before = selectX();
  const removed = reduce(before, { type: "remove" }).state;
  return { before, removed, undone: reduce(removed, { type: "undo" }).state };
}

describe("review-38 redo: bounded redo stack", () => {
  const snapshot = (label: string): EditSnapshot => ({
    tree: buildQuadratic(),
    cursorId: "quad",
    label,
  });

  it("reuses the same bounded stack operations for the redo side", () => {
    let stack: EditSnapshot[] = [];
    for (let index = 0; index < HISTORY_LIMIT + 3; index += 1) {
      stack = pushEdit(stack, snapshot(`undo ${index}`));
    }
    expect(undoDepth(stack)).toBe(HISTORY_LIMIT);
    expect(takeEdit(stack).entry?.label).toBe(`undo ${HISTORY_LIMIT + 2}`);
  });
});

describe("review-38 redo: reducer", () => {
  it("restores the exact exports and cursor position an undo had removed", () => {
    const { removed, undone } = removeXThenUndo();
    const wanted = exportTree(removed.tree);
    expect(findNode(undone.tree, "x")).not.toBeUndefined();
    expect(undone.future.length).toBe(1);

    const redone = reduce(undone, { type: "redo" });
    expect(findNode(redone.state.tree, "x")).toBeUndefined();
    expect(redone.state.cursor.nodeId).toBe("lhs");
    expect(exportTree(redone.state.tree)).toEqual(wanted);
    expect(redone.state.history.length).toBe(1);
    expect(redone.state.future.length).toBe(0);
    expect(redone.announcement?.text).toContain("Redone: removed term x.");
    expect(redone.announcement?.text).toContain("Nothing is left to redo.");
    expect(redone.state.speechLine).toContain("Redone: removed term x.");
  });

  it("undo after redo returns to the same document, so U and Y toggle one edit", () => {
    const { before, undone } = removeXThenUndo();
    const redone = reduce(undone, { type: "redo" }).state;
    const undoneAgain = reduce(redone, { type: "undo" }).state;
    expect(exportTree(undoneAgain.tree)).toEqual(exportTree(before.tree));
    expect(undoneAgain.cursor.nodeId).toBe("x");
    expect(undoneAgain.future.length).toBe(1);
  });

  it("reports an empty redo stack without touching the document or cursor", () => {
    const state = createAppState();
    const result = reduce(state, { type: "redo" });
    expect(result.state.tree).toBe(state.tree);
    expect(result.state.cursor.nodeId).toBe(state.cursor.nodeId);
    expect(result.announcement?.text).toBe(
      "Nothing to redo. No edit has been undone in this session.",
    );
    expect(result.announcement?.nodeId).toBe(state.cursor.nodeId);
  });

  it("clears redo history when a new edit replaces the undone branch", () => {
    const { undone } = removeXThenUndo();
    // The undo put x back and selected it; removing it again is a new edit on
    // the other branch, so Y must no longer re-apply the original removal.
    expect(findNode(undone.tree, "x")).not.toBeUndefined();
    const edited = reduce(undone, { type: "remove" }).state;
    expect(edited.future.length).toBe(0);

    const afterRedo = reduce(edited, { type: "redo" });
    expect(afterRedo.state.tree).toBe(edited.tree);
    expect(afterRedo.announcement?.text).toContain("Nothing to redo.");
    expect(findNode(afterRedo.state.tree, "x")).toBeUndefined();
    // One undo now takes back the second removal, not the first.
    const onceUndone = reduce(afterRedo.state, { type: "undo" }).state;
    expect(findNode(onceUndone.tree, "x")).not.toBeUndefined();
  });

  it("keeps a refused edit from clearing an available redo", () => {
    const { undone } = removeXThenUndo();
    const refused = reduce(
      reduce(undone, { type: "select", nodeId: "quad" }).state,
      { type: "remove" },
    ).state;
    expect(refused.future.length).toBe(1);
    expect(reduce(refused, { type: "redo" }).state.tree).not.toBe(undone.tree);
  });

  it("redoes a value commit down to the exact token", () => {
    let state = reduce(createAppState(), { type: "set-value", nodeId: "six", value: "7" }).state;
    state = reduce(state, { type: "undo" }).state;
    expect(findNode(state.tree, "six")?.value).toBe("6");
    state = reduce(state, { type: "redo" }).state;
    expect(findNode(state.tree, "six")?.value).toBe("7");
    expect(exportTree(state.tree).altText).toContain("7");
    expect(state.cursor.nodeId).toBe("six");
  });

  it("restores lexicon and settings only for whole-document edits", () => {
    const chem = createAppState({ pack: "chem" });
    const replaced = reduce(chem, {
      type: "replace-tree",
      tree: buildQuadratic(),
      pack: "algebra",
      settings: { ...chem.settings, register: "verbose" },
    }).state;
    const undone = reduce(replaced, { type: "undo" }).state;
    expect(undone.pack).toBe("chem");
    const redone = reduce(undone, { type: "redo" }).state;
    expect(redone.pack).toBe("algebra");
    expect(redone.settings.register).toBe("verbose");
    const undoneAgain = reduce(redone, { type: "undo" }).state;
    expect(undoneAgain.pack).toBe("chem");

    // An ordinary edit never owned the lexicon: a pack switch between undo and
    // redo must survive the redo instead of being rolled back.
    const { undone: plainUndone } = removeXThenUndo();
    const switched = reduce(plainUndone, { type: "set-pack", pack: "mech" }).state;
    const plainRedone = reduce(switched, { type: "redo" }).state;
    expect(plainRedone.pack).toBe("mech");
  });

  it("does not grow the redo stack past HISTORY_LIMIT", () => {
    let state = createAppState();
    for (let index = 0; index < HISTORY_LIMIT + 4; index += 1) {
      state = reduce(state, { type: "insert", kind: "Term", value: String(index) }).state;
    }
    for (let index = 0; index < HISTORY_LIMIT + 4; index += 1) {
      state = reduce(state, { type: "undo" }).state;
    }
    expect(state.future.length).toBe(HISTORY_LIMIT);
    expect(state.history.length).toBe(0);
  });
});

describe("review-38 redo: keyboard, help and surface wiring", () => {
  it("maps Y to redo and leaves text fields and chords alone", () => {
    expect(shortcutForEvent({ key: "y" })).toBe("redo");
    expect(shortcutForEvent({ key: "Y", shiftKey: true })).toBe("redo");
    expect(shortcutForEvent({ key: "y", ctrlKey: true })).toBeNull();
    expect(shortcutForEvent({ key: "y", metaKey: true })).toBeNull();
    expect(
      shortcutForEvent({
        key: "y",
        target: {
          tagName: "INPUT",
          getAttribute: (name: string) => (name === "type" ? "text" : null),
        } as unknown as EventTarget,
      }),
    ).toBeNull();
  });

  it("documents Y exactly once and pairs it with U in the help table", () => {
    const redoRow = helpRows().find((entry) => entry.keys === "Y");
    expect(redoRow).toBeDefined();
    expect(redoRow?.action).toContain("Redo");
    expect(redoRow?.action).toContain("U");
    expect(helpRows().filter((entry) => entry.keys === "Y")).toHaveLength(1);
  });

  it("ships a visible Redo button after Undo and wires it to the reducer", () => {
    expect(html).toMatch(/id="redo-button"[^>]*disabled/);
    expect(html.indexOf('id="redo-button"')).toBeGreaterThan(html.indexOf('id="undo-button"'));
    expect(main).toContain('el("redo-button").addEventListener');
    expect(main).toContain('case "redo":');
    expect(main).toContain("state.future.length");
  });
});
