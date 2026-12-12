import { describe, expect, it } from "vitest";
import {
  announceCursor,
  createCursor,
  focusNode,
  isCursorConsistent,
  moveCursor,
  traversalOrder,
} from "../src/core/cursor";
import type { CursorCommand } from "../src/core/cursor";
import { buildKindShowcase, buildQuadratic, createTree, findNode, getDepth, insertChild } from "../src/core/tree";
import { DEMO_MAX_DEPTH, validateDepthBound } from "../src/core/validate";
import type { CursorState, StaveTree } from "../src/core/types";

/**
 * A2 evidence: cost of the published cursor commands.
 *
 * The engineering notes replaced the literal "5 keys or fewer" claim with a
 * bounded, testable guarantee: every node of the published fixture is reachable
 * by the documented commands without a trap, and the depth bound is announced.
 * This file measures the actual worst case with an exhaustive search over the
 * documented command set instead of asserting the impossible literal claim.
 */

const COMMANDS: CursorCommand[] = [
  "left",
  "right",
  "up",
  "down",
  "enter",
  "escape",
  "tab",
  "shiftTab",
];

/** Breadth-first search over real cursor transitions: minimum keystrokes per node. */
function keystrokeCosts(tree: StaveTree): Map<string, number> {
  const costs = new Map<string, number>();
  const start = createCursor(tree);
  costs.set(start.nodeId, 0);
  let frontier: CursorState[] = [start];
  let distance = 0;
  while (frontier.length > 0) {
    distance += 1;
    const next: CursorState[] = [];
    for (const cursor of frontier) {
      for (const command of COMMANDS) {
        const moved = moveCursor(tree, cursor, command);
        // A trap would be a move that leaves the tree or lands on a ghost node.
        if (!findNode(tree, moved.nodeId)) throw new Error(`move ${command} left the tree`);
        if (costs.has(moved.nodeId)) continue;
        costs.set(moved.nodeId, distance);
        next.push(moved);
      }
    }
    frontier = next;
  }
  return costs;
}

function chemFixture(): StaveTree {
  let t = createTree({ id: "rxn", kind: "Row", pack: "chem" });
  t = insertChild(t, "rxn", { id: "h2", kind: "Term", pack: "chem", value: "2H2" });
  t = insertChild(t, "rxn", { id: "plus", kind: "Op", pack: "chem", value: "+" });
  t = insertChild(t, "rxn", { id: "o2", kind: "Term", pack: "chem", value: "O2" });
  t = insertChild(t, "rxn", { id: "arrow", kind: "Arrow", pack: "chem", value: "->" });
  t = insertChild(t, "rxn", { id: "water", kind: "Term", pack: "chem", value: "2H2O" });
  t = insertChild(t, "water", { id: "aq", kind: "State", pack: "chem", value: "(aq)" });
  t = insertChild(t, "water", { id: "charge", kind: "Charge", pack: "chem", value: "-1" });
  return t;
}

function mechFixture(): StaveTree {
  let t = createTree({ id: "sys", kind: "Row", pack: "mech" });
  t = insertChild(t, "sys", { id: "F", kind: "Vector", pack: "mech", value: "F" });
  t = insertChild(t, "F", { id: "newton", kind: "Unit", pack: "mech", value: "N" });
  t = insertChild(t, "sys", { id: "eq", kind: "Op", pack: "mech", value: "=" });
  t = insertChild(t, "sys", { id: "m", kind: "Term", pack: "mech", value: "m" });
  t = insertChild(t, "m", { id: "kg", kind: "Unit", pack: "mech", value: "kg" });
  t = insertChild(t, "sys", { id: "a", kind: "Term", pack: "mech", value: "a" });
  t = insertChild(t, "a", { id: "accel", kind: "Unit", pack: "mech", value: "m/s^2" });
  return t;
}

const FIXTURES: Array<[string, () => StaveTree]> = [
  ["quadratic demo", buildQuadratic],
  ["kind showcase", buildKindShowcase],
  ["chemistry reaction", chemFixture],
  ["mechanics system", mechFixture],
];

describe("A2 cursor cost over the documented commands", () => {
  for (const [name, build] of FIXTURES) {
    it(`reaches every ${name} node without a trap`, () => {
      const tree = build();
      const costs = keystrokeCosts(tree);
      const all = Object.keys(tree.nodes);
      expect([...costs.keys()].sort()).toEqual([...all].sort());
      // Minimum cost is never larger than the number of nodes: nothing is stranded.
      expect(Math.max(...costs.values())).toBeLessThanOrEqual(all.length);
      // The cursor built by the search agrees with the tree at every node.
      for (const id of all) {
        const cursor = focusNode(tree, id);
        expect(isCursorConsistent(tree, cursor)).toBe(true);
        expect(cursor.depth).toBe(getDepth(tree, id));
        expect(cursor.path[cursor.path.length - 1]).toBe(id);
      }
    });

    it(`announces node, depth and path for every ${name} node`, () => {
      const tree = build();
      for (const id of Object.keys(tree.nodes)) {
        const cursor = focusNode(tree, id);
        const announcement = announceCursor(tree, cursor);
        expect(announcement.nodeId).toBe(id);
        expect(announcement.depth).toBe(cursor.depth);
        expect(announcement.path).toEqual(cursor.path);
        expect(announcement.text).toContain(`depth ${cursor.depth}`);
        expect(announcement.text).toContain(`path ${cursor.path.join(" > ")}`);
      }
    });
  }

  it("reaches the published demo fixture within the measured 6-key bound", () => {
    const tree = buildQuadratic();
    const costs = keystrokeCosts(tree);
    // Measured, not assumed: the literal "5 keys or fewer" holds for 12 of the
    // 13 demo nodes; the fraction numerator needs one more key (tab order, or
    // right/right/... into the fraction and then down twice).
    expect(costs.get("quad")).toBe(0);
    expect(costs.get("lhs")).toBe(1);
    const overFive = [...costs.entries()].filter(([, cost]) => cost > 5).map(([id]) => id);
    expect(overFive).toEqual(["num"]);
    expect(costs.get("num")).toBeLessThanOrEqual(6);
    for (const [id, cost] of costs) {
      expect(cost, `${id} cost`).toBeLessThanOrEqual(id === "num" ? 6 : 5);
    }
  });

  it("keeps the demo inside the published depth bound that is announced", () => {
    const tree = buildQuadratic();
    const deepest = Math.max(...Object.keys(tree.nodes).map((id) => getDepth(tree, id)));
    expect(deepest).toBe(DEMO_MAX_DEPTH);
    expect(validateDepthBound(tree).issues).toEqual([]);
    // A document past the bound is reported, not silently accepted.
    let deeper = createTree({ id: "deep", kind: "Row", pack: "algebra" });
    let parent = "deep";
    for (let level = 0; level <= DEMO_MAX_DEPTH + 1; level += 1) {
      const id = `l${level}`;
      deeper = insertChild(deeper, parent, { id, kind: "Row", pack: "algebra" });
      parent = id;
    }
    const beyond = validateDepthBound(deeper).issues;
    expect(beyond.length).toBeGreaterThan(0);
    expect(beyond[0].code).toBe("depth-beyond-bound");
    // Announced, never blocked: the report stays usable and speakable.
    expect(beyond[0].accessibleMessage).toContain(String(DEMO_MAX_DEPTH));
  });

  it("offers direct focus for every node as the bounded access path", () => {
    for (const [, build] of FIXTURES) {
      const tree = build();
      for (const id of Object.keys(tree.nodes)) {
        const cursor = focusNode(tree, id);
        expect(cursor.nodeId).toBe(id);
        expect(cursor.depth).toBe(getDepth(tree, id));
      }
    }
    // Traversal order is a permutation of the node ids: no duplicates, no gaps.
    const tree = buildQuadratic();
    const order = traversalOrder(tree);
    expect(order).toHaveLength(Object.keys(tree.nodes).length);
    expect(new Set(order).size).toBe(order.length);
  });
});
