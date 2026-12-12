import { describe, expect, it } from "vitest";
import { NODE_KINDS, type Node, type StaveTree } from "../src/core/types";

describe("STAVE tree contract", () => {
  it("exposes the required 16 node kinds", () => {
    expect(NODE_KINDS).toHaveLength(16);
    expect(new Set(NODE_KINDS).size).toBe(16);
  });

  it("represents parent/child links without implementing tree behavior", () => {
    const root: Node = { id: "r", kind: "Row", parent: null, children: ["x"], pack: "algebra" };
    const x: Node = { id: "x", kind: "Term", parent: "r", children: [], value: "x", pack: "algebra" };
    const tree: StaveTree = { root: "r", nodes: { r: root, x } };
    expect(tree.nodes[tree.root]?.children).toContain(x.id);
    expect(tree.nodes[x.id]?.parent).toBe(tree.root);
  });
});
