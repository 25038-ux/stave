import { describe, expect, it } from "vitest";
import {
  announceCursor,
  createCursor,
  focusNode,
  isCursorConsistent,
  moveCursor,
  traversalOrder,
} from "../src/core/cursor";
import { buildQuadratic, createTree, getPath, insertChild, reparentNode, validateTreeInvariants } from "../src/core/tree";

function sampleTree() {
  let tree = createTree({ id: "r", kind: "Row", pack: "algebra" });
  tree = insertChild(tree, "r", { id: "a", kind: "Term", pack: "algebra", value: "x" });
  tree = insertChild(tree, "r", { id: "b", kind: "Op", pack: "algebra", value: "+" });
  tree = insertChild(tree, "r", { id: "c", kind: "Term", pack: "algebra", value: "2" });
  return tree;
}

describe("A cursor structural transitions", () => {
  it("starts at the root with depth and path as data", () => {
    const tree = sampleTree();
    const cursor = createCursor(tree);
    expect(cursor).toEqual({ nodeId: "r", depth: 0, path: ["r"] });
    expect(isCursorConsistent(tree, cursor)).toBe(true);
  });

  it("moves between siblings without leaving the tree", () => {
    const tree = sampleTree();
    let cursor = createCursor(tree);
    cursor = moveCursor(tree, cursor, "down");
    expect(cursor.nodeId).toBe("a");
    cursor = moveCursor(tree, cursor, "right");
    expect(cursor.nodeId).toBe("b");
    cursor = moveCursor(tree, cursor, "right");
    expect(cursor.nodeId).toBe("c");
    cursor = moveCursor(tree, cursor, "right");
    expect(cursor.nodeId).toBe("c");
    cursor = moveCursor(tree, cursor, "left");
    expect(cursor.nodeId).toBe("b");
    expect(cursor).toMatchObject({ depth: 1, path: ["r", "b"] });
  });

  it("descends into containers and climbs with up/escape", () => {
    const tree = sampleTree();
    let cursor = focusNode(tree, "b");
    cursor = moveCursor(tree, cursor, "down");
    expect(cursor.nodeId).toBe("b");
    cursor = moveCursor(tree, cursor, "up");
    expect(cursor.nodeId).toBe("r");
    cursor = focusNode(tree, "a");
    cursor = moveCursor(tree, cursor, "escape");
    expect(cursor.nodeId).toBe("r");
  });

  it("reaches every node once with tab and back with shiftTab", () => {
    const tree = buildQuadratic();
    const order = traversalOrder(tree);
    expect(new Set(order).size).toBe(order.length);
    expect([...order].sort()).toEqual(Object.keys(tree.nodes).sort());

    let cursor = createCursor(tree);
    const visited = [cursor.nodeId];
    for (let i = 0; i < order.length - 1; i += 1) {
      cursor = moveCursor(tree, cursor, "tab");
      visited.push(cursor.nodeId);
    }
    expect(new Set(visited).size).toBe(Object.keys(tree.nodes).length);
    for (let i = 0; i < order.length - 1; i += 1) cursor = moveCursor(tree, cursor, "shiftTab");
    expect(cursor.nodeId).toBe(tree.root);
  });

  it("supports bounded direct focus instead of an impossible five-key promise", () => {
    const tree = buildQuadratic();
    for (const id of Object.keys(tree.nodes)) {
      const cursor = focusNode(tree, id);
      expect(cursor.path[cursor.path.length - 1]).toBe(id);
      expect(cursor.depth).toBe(cursor.path.length - 1);
      expect(isCursorConsistent(tree, cursor)).toBe(true);
    }
    expect(() => focusNode(tree, "not-a-node")).toThrow(/unknown/i);
  });

  it("announces node, depth and path as deterministic data", () => {
    const tree = buildQuadratic();
    const cursor = focusNode(tree, "sup2");
    const first = announceCursor(tree, cursor);
    const second = announceCursor(tree, cursor);
    expect(first).toEqual(second);
    expect(first).toMatchObject({ nodeId: "sup2", depth: 3, kind: "Sup" });
    expect(first.path).toEqual(["quad", "lhs", "lhsTerm", "sup2"]);
    expect(first.text.length).toBeGreaterThan(0);
    expect(first.text.toLowerCase()).toContain("exponent");
    expect(first.pack).toBe("algebra");
  });

  it("keeps cursor valid across empty and missing boundary moves", () => {
    let tree = createTree({ id: "r", kind: "Row", pack: "algebra" });
    let cursor = createCursor(tree);
    for (const command of ["left", "right", "down", "up", "tab", "shiftTab"] as const) {
      cursor = moveCursor(tree, cursor, command);
      expect(isCursorConsistent(tree, cursor)).toBe(true);
    }
    expect(cursor.nodeId).toBe("r");
    tree = insertChild(tree, "r", { id: "g", kind: "Group", pack: "algebra" });
    cursor = moveCursor(tree, createCursor(tree), "enter");
    expect(cursor.nodeId).toBe("g");
  });
});

describe("A basic fraction, group and subscript editing", () => {
  it("inserts a subscript, announces it and keeps it reachable after reparenting", () => {
    let tree = createTree({ id: "r", kind: "Row", pack: "algebra" });
    tree = insertChild(tree, "r", { id: "t", kind: "Term", pack: "algebra", value: "x" });
    tree = insertChild(tree, "t", { id: "sub_i", kind: "Sub", pack: "algebra", value: "i" });
    tree = insertChild(tree, "r", { id: "u", kind: "Term", pack: "algebra", value: "y" });

    expect(getPath(tree, "sub_i")).toEqual(["r", "t", "sub_i"]);

    const cursor = focusNode(tree, "sub_i");
    expect(isCursorConsistent(tree, cursor)).toBe(true);
    const announcement = announceCursor(tree, cursor);
    expect(announcement).toMatchObject({ nodeId: "sub_i", depth: 2, path: ["r", "t", "sub_i"] });
    expect(announcement.text).toContain("i");

    const moved = reparentNode(tree, "sub_i", "u");
    expect(getPath(moved, "sub_i")).toEqual(["r", "u", "sub_i"]);
    expect(validateTreeInvariants(moved).ok).toBe(true);
    expect(traversalOrder(moved)).toEqual(["r", "t", "u", "sub_i"]);
  });

  it("edits a fraction inside the quadratic fixture without losing the superscript", () => {
    let tree = buildQuadratic();
    tree = insertChild(tree, "frac", { id: "newDen", kind: "Term", pack: "algebra", value: "2" });
    const node = focusNode(tree, "newDen");
    expect(isCursorConsistent(tree, node)).toBe(true);
    expect(getPath(tree, "sup2")).toEqual(["quad", "lhs", "lhsTerm", "sup2"]);
    expect(validateTreeInvariants(tree).ok).toBe(true);
  });
});
