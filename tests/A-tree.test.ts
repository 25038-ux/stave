import { describe, expect, it } from "vitest";
import { NODE_KINDS, type Node } from "../src/core/types";
import {
  buildQuadratic,
  createTree,
  findNode,
  getDepth,
  getPath,
  insertChild,
  isAncestor,
  makeNodeId,
  removeNode,
  reparentNode,
  searchTree,
  siblingsOf,
  validateTreeInvariants,
} from "../src/core/tree";

describe("A tree construction and invariants", () => {
  it("creates a tree whose root has no parent and stable ids", () => {
    const tree = createTree({ id: "root", kind: "Row", pack: "algebra" });
    expect(tree.root).toBe("root");
    expect(tree.nodes.root.parent).toBeNull();
    expect(tree.nodes.root.children).toEqual([]);
  });

  it("inserts children with parent/child links in both directions", () => {
    let tree = createTree({ id: "r", kind: "Row", pack: "algebra" });
    tree = insertChild(tree, "r", { id: "a", kind: "Term", pack: "algebra", value: "x" });
    tree = insertChild(tree, "r", { id: "b", kind: "Op", pack: "algebra", value: "+" });
    expect(tree.nodes.r.children).toEqual(["a", "b"]);
    expect(tree.nodes.a.parent).toBe("r");
    expect(getPath(tree, "b")).toEqual(["r", "b"]);
    expect(getDepth(tree, "b")).toBe(1);
    expect(siblingsOf(tree, "b")).toEqual(["a", "b"]);
    expect(findNode(tree, "a")?.value).toBe("x");
  });

  it("rejects duplicate ids, missing parents and cycles", () => {
    let tree = createTree({ id: "r", kind: "Row", pack: "algebra" });
    tree = insertChild(tree, "r", { id: "a", kind: "Group", pack: "algebra" });
    expect(() => insertChild(tree, "r", { id: "a", kind: "Term", pack: "algebra" })).toThrow(/duplicate/i);
    expect(() => insertChild(tree, "missing", { id: "z", kind: "Term", pack: "algebra" })).toThrow(/parent/i);
    expect(() => reparentNode(tree, "r", "a")).toThrow(/cycle/i);
  });

  it("detects tampered invariants instead of trusting the shape", () => {
    const tree = createTree({ id: "r", kind: "Row", pack: "algebra" });
    const broken = {
      root: "r",
      nodes: {
        r: { ...tree.nodes.r, children: ["ghost"] },
        x: { id: "x", kind: "Term", parent: "nope", children: [], pack: "algebra" } as Node,
      },
    };
    const invariants = validateTreeInvariants(broken);
    expect(invariants.ok).toBe(false);
    expect(invariants.errors.map((e) => e.code)).toEqual(
      expect.arrayContaining(["missing-child", "missing-parent", "orphan-node"]),
    );
  });

  it("removes a subtree without corrupting the parent", () => {
    let tree = createTree({ id: "r", kind: "Row", pack: "algebra" });
    tree = insertChild(tree, "r", { id: "g", kind: "Group", pack: "algebra" });
    tree = insertChild(tree, "g", { id: "t", kind: "Term", pack: "algebra" });
    const pruned = removeNode(tree, "g");
    expect(pruned.nodes.r.children).toEqual([]);
    expect(pruned.nodes.g).toBeUndefined();
    expect(pruned.nodes.t).toBeUndefined();
    expect(validateTreeInvariants(pruned).ok).toBe(true);
  });

  it("reparents a subtree and keeps path order", () => {
    let tree = createTree({ id: "r", kind: "Row", pack: "algebra" });
    tree = insertChild(tree, "r", { id: "g1", kind: "Group", pack: "algebra" });
    tree = insertChild(tree, "r", { id: "g2", kind: "Group", pack: "algebra" });
    tree = insertChild(tree, "g1", { id: "t", kind: "Term", pack: "algebra" });
    tree = reparentNode(tree, "t", "g2");
    expect(tree.nodes.g1.children).toEqual([]);
    expect(tree.nodes.g2.children).toEqual(["t"]);
    expect(getPath(tree, "t")).toEqual(["r", "g2", "t"]);
    expect(isAncestor(tree, "g2", "t")).toBe(true);
    expect(isAncestor(tree, "t", "g2")).toBe(false);
  });

  it("supports direct search for bounded access", () => {
    const tree = buildQuadratic();
    expect(searchTree(tree, { id: "x" }).map((n) => n.id)).toEqual(["x"]);
    expect(searchTree(tree, { kind: "Sup" }).map((n) => n.id)).toEqual(["sup2"]);
    expect(searchTree(tree, { value: "6" }).map((n) => n.id)).toEqual(["six"]);
    expect(searchTree(tree, { text: "fraction" }).map((n) => n.id)).toEqual(["frac"]);
  });

  it("builds x^2 - 5x + 6 = 0 with all 16 kinds representable", () => {
    expect(NODE_KINDS).toHaveLength(16);
    const tree = buildQuadratic();
    expect(validateTreeInvariants(tree).ok).toBe(true);
    const kinds = new Set(Object.values(tree.nodes).map((n) => n.kind));
    for (const kind of ["Row", "Term", "Op", "Frac"]) expect(kinds.has(kind as never)).toBe(true);
    expect(searchTree(tree, { value: "x" })).not.toHaveLength(0);
  });
});

describe("A stable ids and reachability", () => {
  it("generates deterministic collision-free ids for authoring", () => {
    let tree = createTree({ id: "r", kind: "Row", pack: "algebra" });
    const first = makeNodeId(tree, "Term");
    expect(first).toBe("term-1");
    expect(makeNodeId(tree, "Term")).toBe(first);
    tree = insertChild(tree, "r", { id: first, kind: "Term", pack: "algebra", value: "x" });
    expect(makeNodeId(tree, "Term")).toBe("term-2");
    expect(makeNodeId(tree, "Frac")).toBe("frac-1");
    expect(new Set([first, makeNodeId(tree, "Term")]).size).toBe(2);
  });

  it("keeps documented quadratic ids stable for the demo and exports", () => {
    const tree = buildQuadratic();
    expect(tree.nodes.lhsTerm.kind).toBe("Term");
    expect(tree.nodes.lhsTerm.value).toBe("x");
    expect(tree.nodes.sup2.parent).toBe("lhsTerm");
    expect(getPath(tree, "sup2")).toEqual(["quad", "lhs", "lhsTerm", "sup2"]);
    expect(tree.nodes.x.children).toContain("frac");
  });
});
