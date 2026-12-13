import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import mainSource from "../src/main.ts?raw";
import { buildQuadratic } from "../src/core/tree";
import { createAppState, reduce } from "../src/ui/app";
import { shortcutForEvent } from "../src/ui/keys";
import { FIND_RESULT_LIMIT, findParts, findResultPath, findSummary } from "../src/ui/find";
import { traversalOrder } from "../src/core/cursor";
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

describe("review-149: find a part", () => {
  it("binds bare k/K and leaves browser and OS chords native", () => {
    expect(shortcutForEvent(key({ key: "k" }))).toBe("find-part");
    expect(shortcutForEvent(key({ key: "K", shiftKey: true }))).toBe("find-part");
    expect(shortcutForEvent(key({ key: "k", ctrlKey: true }))).toBeNull();
    expect(shortcutForEvent(key({ key: "k", metaKey: true }))).toBeNull();
    expect(shortcutForEvent(key({ key: "k", altKey: true }))).toBeNull();
  });

  it("finds by value, by spoken part name and through the operand slot", () => {
    const tree = buildQuadratic();
    expect(findParts(tree, "fraction").map((node) => node.kind)).toContain("Frac");
    expect(findParts(tree, "numerator").every((node) => node.kind !== "Row")).toBe(true);
    expect(findParts(tree, "5").some((node) => node.value === "5")).toBe(true);
    expect(findParts(tree, "EXPONENT").some((node) => node.kind === "Sup")).toBe(true);
  });

  it("requires every term, ignores case, and treats punctuation literally", () => {
    const tree = buildQuadratic();
    const both = findParts(tree, "term 5");
    expect(both.length).toBeGreaterThan(0);
    expect(both.every((node) => `${node.value ?? ""}`.includes("5"))).toBe(true);
    expect(findParts(tree, "term 5")).toEqual(findParts(tree, "  TERM   5 "));
    expect(findParts(tree, "(")).toEqual(findParts(tree, "("));
    expect(findParts(tree, "(((")).toHaveLength(0);
  });

  it("does not match the shared id prefix, and an empty query matches nothing", () => {
    const tree = buildQuadratic();
    // Every demo id begins "quad"; searching ids would return the whole tree
    // and make a one-character query useless.
    expect(findParts(tree, "quad")).toHaveLength(0);
    expect(findParts(tree, "")).toHaveLength(0);
    expect(findParts(tree, "   ")).toHaveLength(0);
  });

  it("returns matches in document order and a full path for each row", () => {
    const tree = buildQuadratic();
    const order = traversalOrder(tree);
    const matches = findParts(tree, "term");
    const indexes = matches.map((node) => order.indexOf(node.id));
    expect(indexes).toEqual([...indexes].sort((a, b) => a - b));
    for (const node of matches.slice(0, 3)) {
      expect(findResultPath(tree, node)).toContain("row");
      expect(findResultPath(tree, node)).toContain(node.kind === "Row" ? "row" : "term");
    }
  });

  it("selecting a found node moves the cursor and names the match", () => {
    const tree = buildQuadratic();
    const state = createAppState({ tree, cursorId: "quad" });
    const fraction = findParts(tree, "fraction")[0];
    expect(fraction).toBeDefined();
    expect(fraction.id).not.toBe(state.cursor.nodeId);
    const next = reduce(state, { type: "select", nodeId: fraction.id });
    expect(next.state.cursor.nodeId).toBe(fraction.id);
    expect(next.state.cursor.depth).toBeGreaterThan(0);
    expect(next.announcement?.text.toLowerCase()).toContain("fraction");
    expect(next.announcement?.text).toContain("Path:");
  });

  it("summarises zero, one, many and unbounded queries without claiming a move", () => {
    expect(findSummary("", 0, 0)).toMatch(/Type a value or part name/);
    expect(findSummary("zzz", 0, 0)).toMatch(/No part matches "zzz"\. The cursor has not moved\./);
    expect(findSummary("5", 1, 1)).toMatch(/^1 match for "5"\./);
    expect(findSummary("term", 4, 4)).toMatch(/^4 matches/);
    expect(findSummary("term", 40, FIND_RESULT_LIMIT)).toMatch(/Showing the first 25/);
    // The live line echoes the query through the shared 40-character bound.
    expect(findSummary("a".repeat(500), 1, 1).length).toBeLessThan(120);
  });

  it("wires a labelled dialog, a query field, a result list and a visible opener", () => {
    const dialog = html.slice(html.indexOf('id="find-dialog"'), html.indexOf('id="help-dialog"'));
    expect(dialog).toContain('aria-labelledby="find-heading"');
    expect(dialog).toContain('id="find-input"');
    expect(dialog).toContain('type="search"');
    expect(dialog).toContain('id="find-results"');
    expect(dialog).toContain('id="find-status"');
    expect(dialog).toContain('id="find-close"');
    expect(html).toContain('id="find-open"');
    expect(html).toMatch(/id="find-open"[^>]*>\s*Find a part/);
    expect(mainSource).toContain('el("find-open")');
  });

  it("routes K to the dialog, keeps query letters inside it, and jumps on Enter", () => {
    expect(mainSource).toContain('case "find-part":');
    expect(mainSource).toContain("function showFind(): void");
    expect(mainSource).toContain("function closeFind(): void");
    expect(mainSource).toContain("function renderFindResults(");
    expect(mainSource).toContain("findParts(state.tree");
    expect(mainSource).toContain("apply({ type: \"select\", nodeId })");
    const gate = mainSource.slice(
      mainSource.indexOf("if (findDialog.open) {"),
      mainSource.indexOf("if (jumpDialog.open) {"),
    );
    expect(gate).toContain('shortcut === "escape"');
    expect(gate).toContain("closeFind()");
    expect(gate).toContain("return;");
    // Escape restores focus; choosing a result deliberately does not.
    expect(mainSource).toContain("if (findReturnFocus) returnFindFocus()");
  });

  it("documents the key in the help table", () => {
    expect(helpRows().some((row) => row.keys === "K" && /find a part/i.test(row.action))).toBe(true);
  });
});
