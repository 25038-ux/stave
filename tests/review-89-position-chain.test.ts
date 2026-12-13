import { describe, expect, it } from "vitest";
import main from "../src/main.ts?raw";
import { focusNode } from "../src/core/cursor";
import { buildBlank, buildQuadratic, insertChild } from "../src/core/tree";
import { positionChain, helpRows } from "../src/ui/describe";
import { shortcutForEvent } from "../src/ui/keys";

/**
 * Pass 89 (feature discovery): report the cursor's sibling position, not only
 * its depth.
 *
 * Reproduced gap: on the quadratic demo the live announcement for the fraction
 * numerator says "depth 4, inside fraction, as the numerator. Path: row, term
 * x, fraction, numerator term 5". Nothing in that sentence says whether this is
 * the first of two operands or the last, and only the terminal node gets a slot
 * name. The author can walk Left/Right and count, but that loses their place.
 * Key I answers in one press: child 1 of 2 in fraction, child 1 of 1 in term x,
 * child 3 of 5 in row, child 1 of 3 in row, root has 3 children.
 *
 * The numbers come from `parent.children`, so they stay true after an insert or
 * remove instead of being cached in the cursor.
 */

const quad = buildQuadratic();
const at = (nodeId: string) => positionChain(quad, focusNode(quad, nodeId));

describe("review-89 position chain: child index and sibling total per level", () => {
  it("names the numerator as the first of two fraction operands", () => {
    expect(at("num")).toBe(
      "Position: numerator term 5 is child 1 of 2 in fraction; " +
        "fraction is child 1 of 1 in term x; " +
        "term x is child 3 of 5 in row; " +
        "row is child 1 of 3 in row; " +
        "the root is a row with 3 children.",
    );
  });

  it("names the denominator as the second of two", () => {
    expect(at("den")).toContain("denominator term 1 is child 2 of 2 in fraction");
  });

  it("describes the root without inventing a parent", () => {
    expect(at("quad")).toBe("Position: The root is a row with 3 children.");
  });

  it("says a leaf-only document has no children", () => {
    const blank = buildBlank("algebra");
    expect(positionChain(blank, focusNode(blank, "doc"))).toBe(
      "Position: The root is a row with no children.",
    );
  });

  it("recounts siblings after an insert instead of caching the old total", () => {
    const grown = insertChild(quad, "frac", {
      id: "third",
      kind: "Term",
      pack: "algebra",
      value: "2",
    });
    const cursor = focusNode(grown, "num");
    expect(positionChain(grown, cursor)).toContain("child 1 of 3 in fraction");
    expect(positionChain(quad, focusNode(quad, "num"))).toContain("child 1 of 2 in fraction");
  });

  it("follows parent links when the stored cursor path is stale", () => {
    const stale = { ...focusNode(quad, "num"), path: ["quad"] };
    expect(positionChain(quad, stale)).toContain("term x is child 3 of 5 in row");
  });

  it("caps a very deep chain and says how many levels it skipped", () => {
    let deep = buildBlank("algebra");
    let parentId = "doc";
    for (let level = 1; level <= 10; level += 1) {
      const id = `row-${level}`;
      deep = insertChild(deep, parentId, { id, kind: "Row", pack: "algebra" });
      parentId = id;
    }
    const message = positionChain(deep, focusNode(deep, parentId));
    // Ten parent segments exist; the six nearest are spoken and the rest are
    // counted, so one press cannot turn into an unbounded announcement.
    expect(message).toContain("4 more levels above;");
    expect(message.split(" is child ").length - 1).toBe(6);
    expect(message.length).toBeLessThan(400);
  });

  it("falls back to the recovery instruction for a lost cursor", () => {
    expect(positionChain(quad, { nodeId: "gone", path: [], depth: 0 })).toBe(
      "Cursor lost. Press Home or Tab to return to the document.",
    );
  });
});

describe("review-89 position chain: discoverable and wired to the real key", () => {
  it("binds lowercase and uppercase I to one command", () => {
    expect(shortcutForEvent({ key: "i" })).toBe("position");
    expect(shortcutForEvent({ key: "I" })).toBe("position");
    expect(shortcutForEvent({ key: "I", ctrlKey: true })).toBeNull();
    expect(shortcutForEvent({ key: "I", target: { tagName: "INPUT", getAttribute: () => "text" } as unknown as EventTarget })).toBeNull();
  });

  it("documents I exactly once and names the sibling counts", () => {
    const rows = helpRows().filter((row) => row.keys === "I");
    expect(rows).toHaveLength(1);
    expect(rows[0].action).toMatch(/child number/);
    expect(rows[0].action).toMatch(/siblings/);
  });

  it("announces the chain from the running app, not a dead branch", () => {
    expect(main).toContain('case "position"');
    expect(main).toContain("positionChain(state.tree, state.cursor)");
  });
});
