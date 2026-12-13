import { describe, expect, it } from "vitest";
import { traversalOrder } from "../src/core/cursor";
import { createAppState, reduce } from "../src/ui/app";
import type { Node, StaveTree } from "../src/core/types";

/**
 * Pass 193: a restored document may nest deeper than the JavaScript call
 * stack. `validateDocument` accepts any depth from localStorage (it only
 * reports a depth bound), so the reducer must survive the same input.
 *
 * Measured baseline before this guard: a 12,000-level chain made both
 * `traversalOrder` and the Shift+Enter `deepest` reducer throw
 * `RangeError: Maximum call stack size exceeded`, while `validateDocument`
 * accepted the tree. Both walks are now explicit stacks. These are unit
 * tests; no browser, screen reader or audio output is claimed.
 */

const NESTING = 12000;

function chain(depth: number): StaveTree {
  const nodes: Record<string, Node> = {};
  for (let index = 0; index < depth; index += 1) {
    const id = `n${index}`;
    const leaf = index === depth - 1;
    nodes[id] = {
      id,
      kind: leaf ? "Term" : "Row",
      parent: index === 0 ? null : `n${index - 1}`,
      children: leaf ? [] : [`n${index + 1}`],
      value: leaf ? "x" : "",
      pack: "algebra",
    };
  }
  return { root: "n0", nodes };
}

/** Root with two equal-depth leaves: `first` precedes `second` in reading order. */
function branching(): StaveTree {
  return {
    root: "root",
    nodes: {
      root: { id: "root", kind: "Row", parent: null, children: ["first", "second"], pack: "algebra" },
      first: { id: "first", kind: "Term", parent: "root", children: [], value: "a", pack: "algebra" },
      second: { id: "second", kind: "Term", parent: "root", children: [], value: "b", pack: "algebra" },
    },
  };
}

describe("review-193: a deeply restored document never overflows the stack", () => {
  const tree = chain(NESTING);
  const leaf = `n${NESTING - 1}`;

  it("walks every reachable node once in pre-order", () => {
    const order = traversalOrder(tree);
    expect(order).toHaveLength(NESTING);
    expect(order[0]).toBe("n0");
    expect(order[NESTING - 1]).toBe(leaf);
    expect(new Set(order).size).toBe(NESTING);
  });

  it("Shift+Enter reaches the deepest node instead of throwing", () => {
    const state = createAppState({ tree });
    const transition = reduce(state, { type: "deepest" });
    expect(transition.state.cursor.nodeId).toBe(leaf);
    expect(transition.state.cursor.depth).toBe(NESTING - 1);
    expect(transition.state.cursor.path).toHaveLength(NESTING);
    expect(transition.state.speechLine.length).toBeGreaterThan(0);
  });

  it("the operand scan walks the same deep chain without throwing", () => {
    const atLeaf = reduce(createAppState({ tree }), { type: "deepest" }).state;
    const previous = reduce(atLeaf, { type: "scan-operand", direction: "previous" });
    expect(previous.state.cursor.nodeId).toBe(leaf);
    expect(previous.state.cursor.depth).toBe(NESTING - 1);
    const next = reduce(previous.state, { type: "scan-operand", direction: "next" });
    expect(next.state.cursor.nodeId).toBe(leaf);
  });

  it("keeps the first-in-reading-order tie-break on an ordinary tree", () => {
    const state = createAppState({ tree: branching() });
    expect(traversalOrder(state.tree)).toEqual(["root", "first", "second"]);
    const transition = reduce(state, { type: "deepest" });
    expect(transition.state.cursor.nodeId).toBe("first");
    expect(transition.state.cursor.depth).toBe(1);
    // Already innermost: it says so and does not move.
    const again = reduce(transition.state, { type: "deepest" });
    expect(again.state.cursor.nodeId).toBe("first");
  });
});
