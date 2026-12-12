import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import { buildBlank, buildQuadratic, validateTreeInvariants } from "../src/core/tree";
import { traversalOrder } from "../src/core/cursor";
import { isBlankEquation, readQuadraticFromTree } from "../src/ui/graph";
import { createAppState, reduce } from "../src/ui/app";
import { shortcutForEvent } from "../src/ui/keys";
import { helpRows } from "../src/ui/describe";
import { loadState, saveState } from "../src/ui/state";

/**
 * Pass 26 (feature discovery): start a new, empty equation.
 *
 * Reset restored the quadratic demo, which is a talk, not an authoring start.
 * The root row cannot be removed, so reaching a blank document meant deleting
 * twelve demo nodes one at a time — and there was no way at all to author, for
 * example, a chemistry equation from scratch. Measured claim: one action (C or
 * the "New empty equation" button) leaves exactly one node, the root row, in
 * the current lexicon; the graph then says it is empty instead of drawing the
 * demo curve; U restores the previous document byte-for-byte.
 */

const DEMO_NODE_COUNT = Object.keys(buildQuadratic().nodes).length;

/** Minimal keydown stand-in; only the fields keys.ts reads are provided. */
function key(init: { key: string; target?: EventTarget | null }) {
  return shortcutForEvent({
    key: init.key,
    target:
      init.target ??
      ({ tagName: "DIV", isContentEditable: false, getAttribute: () => null } as unknown as EventTarget),
  });
}

describe("review-32 new equation: buildBlank", () => {
  it("is exactly one root row in the requested lexicon and passes the tree invariants", () => {
    for (const pack of ["algebra", "chem", "mech"] as const) {
      const tree = buildBlank(pack);
      expect(Object.keys(tree.nodes)).toEqual([tree.root]);
      expect(tree.nodes[tree.root].kind).toBe("Row");
      expect(tree.nodes[tree.root].pack).toBe(pack);
      expect(tree.nodes[tree.root].children).toEqual([]);
      expect(validateTreeInvariants(tree).ok).toBe(true);
    }
  });

  it("is recognised as the empty equation, while the demo is not", () => {
    expect(isBlankEquation(buildBlank("chem"))).toBe(true);
    expect(isBlankEquation(buildQuadratic())).toBe(false);
  });

  it("still exposes the demo fallback the UI has to guard against", () => {
    // readQuadraticFromTree cannot express "no equation"; it returns the demo
    // coefficients. The render path and the graph shortcuts therefore check
    // isBlankEquation first instead of trusting the fallback.
    expect(readQuadraticFromTree(buildBlank("algebra"))).toEqual(
      readQuadraticFromTree(buildQuadratic()),
    );
  });
});

describe("review-32 new equation: reducer", () => {
  it("replaces the document with one root row and keeps the lexicon", () => {
    const start = reduce(createAppState(), { type: "set-pack", pack: "chem" }).state;
    expect(Object.keys(start.tree.nodes).length).toBe(DEMO_NODE_COUNT);

    const result = reduce(start, { type: "new-document" });
    expect(Object.keys(result.state.tree.nodes)).toEqual([result.state.tree.root]);
    expect(result.state.pack).toBe("chem");
    expect(result.state.cursor.nodeId).toBe(result.state.tree.root);
    expect(result.state.cursor.path).toEqual([result.state.tree.root]);
    expect(traversalOrder(result.state.tree)).toEqual([result.state.tree.root]);
  });

  it("announces the empty start, the current lexicon and how to undo", () => {
    const result = reduce(createAppState(), { type: "new-document" });
    expect(result.announcement?.text).toContain("New empty equation");
    expect(result.announcement?.text).toContain("Algebra lexicon");
    expect(result.announcement?.text).toContain("Press U to undo");
  });

  it("honours an explicit lexicon and keeps the reading settings", () => {
    const start = reduce(createAppState(), { type: "set-pack", pack: "mech" }).state;
    const result = reduce(start, { type: "new-document", pack: "chem" });
    expect(result.state.pack).toBe("chem");
    expect(result.state.tree.nodes[result.state.tree.root].pack).toBe("chem");
    expect(result.state.settings).toEqual(start.settings);
  });

  it("is undoable: U restores the whole previous document and its cursor", () => {
    const selected = reduce(createAppState(), { type: "select", nodeId: "x" }).state;
    const blank = reduce(selected, { type: "new-document" }).state;
    expect(blank.history.length).toBe(1);

    const undone = reduce(blank, { type: "undo" }).state;
    expect(Object.keys(undone.tree.nodes).length).toBe(DEMO_NODE_COUNT);
    expect(undone.tree).toEqual(selected.tree);
    expect(undone.cursor.nodeId).toBe("x");
    expect(undone.pack).toBe(selected.pack);
    expect(undone.history.length).toBe(0);
  });

  it("accepts an insert into the empty root, so authoring can begin at once", () => {
    const blank = reduce(createAppState(), { type: "new-document" }).state;
    const inserted = reduce(blank, { type: "insert", kind: "Term", value: "x", pack: blank.pack }).state;
    const root = inserted.tree.nodes[inserted.tree.root];
    expect(root.children.length).toBe(1);
    expect(inserted.tree.nodes[root.children[0]].kind).toBe("Term");
    expect(inserted.cursor.nodeId).toBe(root.children[0]);
    expect(isBlankEquation(inserted.tree)).toBe(false);
  });

  it("survives a save/load round trip, so a blank start is not a lost session", () => {
    const blank = reduce(createAppState(), { type: "new-document", pack: "chem" }).state;
    const memory = new Map<string, string>();
    const storage = {
      getItem: (name: string) => memory.get(name) ?? null,
      setItem: (name: string, value: string) => void memory.set(name, value),
      removeItem: (name: string) => void memory.delete(name),
    };
    expect(
      saveState(storage, {
        tree: blank.tree,
        cursorId: blank.cursor.nodeId,
        pack: blank.pack,
        settings: blank.settings,
      }),
    ).toBe(true);
    const loaded = loadState(storage);
    expect(loaded?.tree).toEqual(blank.tree);
    expect(loaded?.pack).toBe("chem");
    expect(loaded?.cursorId).toBe(blank.tree.root);
  });
});

describe("review-32 new equation: discovery", () => {
  it("maps C to the new-document shortcut, and not while typing a value", () => {
    expect(key({ key: "c" })).toBe("new-document");
    expect(key({ key: "C" })).toBe("new-document");
    expect(key({ key: "c", target: { tagName: "INPUT", isContentEditable: false } as unknown as EventTarget })).toBeNull();
  });

  it("ships the button and documents the key next to the other shortcuts", () => {
    expect(html).toMatch(/id="new-button"[\s\S]*New empty equation/);
    expect(helpRows().some((row) => row.keys === "C")).toBe(true);
  });
});
