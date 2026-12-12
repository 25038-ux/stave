/**
 * Pass 23 (feature discovery): `W` reads the whole equation once.
 *
 * Before this increment the instrument could speak one node at a time, repeat
 * that node (`R`), describe the graph (`G`) or show the linearised alt text in
 * the export panel. Nothing let a reader who cannot see the surface hear the
 * whole document in one action while staying in the editor. `readWholeEquation`
 * composes the canonical alt-text linearisation with the cursor location, so
 * the spoken reading and the export can never disagree.
 *
 * Module-level evidence only. Audible delivery through a screen reader is
 * NOTRUN; the browser key path is checked separately against the built bundle.
 */
import { describe, expect, it } from "vitest";
import { buildQuadratic, createTree, removeNode } from "../src/core/tree";
import { createCursor, focusNode, traversalOrder } from "../src/core/cursor";
import { createAppState, reduce } from "../src/ui/app";
import { helpRows } from "../src/ui/describe";
import { shortcutForEvent } from "../src/ui/keys";
import { readWholeEquation } from "../src/ui/read-all";
import { toAltText } from "../src/core/export";
import { symbolsFor } from "../src/ui/lexicon";

const demo = buildQuadratic();

describe("pass 23: W reads the whole equation", () => {
  it("reads the entire document once, then says where the cursor is", () => {
    const cursor = focusNode(demo, "den");
    const reading = readWholeEquation(demo, cursor);

    expect(reading.empty).toBe(false);
    expect(reading.equation).toBe(toAltText(demo));
    expect(reading.equation.length).toBeGreaterThan(10);
    // The fraction is read as a whole, not skipped because the cursor is on it.
    expect(reading.speech).toContain("numerator");
    expect(reading.speech).toContain("denominator");
    // The equation part is the export string byte for byte.
    expect(reading.speech).toContain(reading.equation);
    expect(reading.speech.startsWith("Whole equation. ")).toBe(true);
    expect(reading.speech.endsWith("Focused on term 1, depth 4.")).toBe(true);
    expect(reading.nodeId).toBe("den");
    expect(reading.depth).toBe(4);
  });

  it("gives the same equation from every cursor position in the demo", () => {
    const order = traversalOrder(demo);
    expect(order.length).toBe(13);
    for (const nodeId of order) {
      const cursor = focusNode(demo, nodeId);
      const reading = readWholeEquation(demo, cursor);
      expect(reading.equation).toBe(toAltText(demo));
      expect(reading.speech).toContain(reading.equation);
      expect(reading.nodeId).toBe(nodeId);
      expect(reading.depth).toBe(cursor.depth);
      expect(reading.speech).toContain(`depth ${cursor.depth}.`);
    }
  });

  it("follows a real value edit instead of repeating the old equation", () => {
    let state = createAppState({ tree: demo, cursorId: "den" });
    const before = readWholeEquation(state.tree, focusNode(state.tree, "den"));
    expect(before.equation).toContain("denominator 1");

    state = reduce(state, { type: "set-value", value: "2", nodeId: "den" }).state;
    const after = readWholeEquation(state.tree, focusNode(state.tree, "den"));

    expect(after.equation).toBe(toAltText(state.tree));
    expect(after.equation).toContain("denominator 2");
    expect(after.equation).not.toContain("denominator 1");
    expect(after.speech).not.toBe(before.speech);
  });

  it("says so plainly when the document has no readable content", () => {
    const empty = createTree({ id: "doc", kind: "Row", pack: "algebra" });
    const reading = readWholeEquation(empty, createCursor(empty));
    expect(reading.empty).toBe(true);
    expect(reading.equation).toBe("");
    expect(reading.speech).toContain("whole equation is empty");
    expect(reading.speech).toContain("no readable content");
    // An empty document is still located honestly at its root row.
    expect(reading.speech).toContain("Focused on row, depth 0.");
    expect(reading.nodeId).toBe("doc");
  });

  it("reads the surviving document and reports a stale cursor honestly", () => {
    const without = removeNode(demo, "frac");
    const stale = { nodeId: "frac", depth: 3, path: ["quad", "lhs", "x", "frac"] };
    const reading = readWholeEquation(without, stale);

    expect(reading.equation).toBe(toAltText(without));
    expect(reading.equation).not.toContain("denominator");
    expect(reading.nodeId).toBeNull();
    expect(reading.depth).toBe(3);
    expect(reading.speech).toContain(reading.equation);
    expect(reading.speech).toContain("not on a node in this document");
  });

  it("uses the same pack options as the export, so speech cannot drift", () => {
    const one = createTree({ id: "one", kind: "Term", pack: "algebra", value: "x" });
    const packs = {
      id: "algebra",
      symbols: symbolsFor("algebra").map((symbol) => ({
        token: symbol.token,
        speech: symbol.speech,
        kind: symbol.kind,
      })),
    };
    const reading = readWholeEquation(one, createCursor(one), { packs });
    expect(reading.equation).toBe(toAltText(one, { packs }));
    expect(reading.speech).toContain(reading.equation);
  });

  it("is a real, discoverable, text-field-safe shortcut", () => {
    expect(shortcutForEvent({ key: "w" })).toBe("read-equation");
    expect(shortcutForEvent({ key: "W" })).toBe("read-equation");
    const input = { tagName: "INPUT", isContentEditable: false } as unknown as EventTarget;
    expect(shortcutForEvent({ key: "w", target: input })).toBeNull();
    const row = helpRows().find((entry) => entry.keys === "W");
    expect(row).toBeDefined();
    expect(row?.action.toLowerCase()).toContain("whole equation");
  });
});
