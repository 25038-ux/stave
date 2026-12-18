// jsxgraph-visual: pure conversion + DOM mount tests.
// Importing the module must NOT resolve jsxgraph or WebGL at import time.
import { describe, expect, test } from "vitest";
import {
  quadraticSpec,
  adjustQuadratic,
  graphAlternative,
  mountQuadratic,
} from "../src/ui/jsxgraph-visual";

type FakeNode = {
  tagName: string;
  attrs: Record<string, string>;
  children?: FakeNode[];
  textContent: string;
  setAttribute(k: string, v: string): void;
  appendChild(child: FakeNode): void;
  addEventListener(): void;
};

function makeNode(tagName: string): FakeNode {
  const node: FakeNode = {
    tagName,
    attrs: {},
    textContent: "",
    setAttribute(k: string, v: string) {
      node.attrs[k] = v;
    },
    appendChild(child: FakeNode) {
      (node.children ??= []).push(child);
    },
    addEventListener() {},
  };
  return node;
}

function makeDoc(): { createElement: (t: string) => FakeNode; createElementNS: (n: string, t: string) => FakeNode } {
  return {
    createElement: (t: string) => makeNode(t),
    createElementNS: (_n: string, t: string) => makeNode(t),
  };
}

describe("jsxgraph-visual", () => {
  test("converts quadratic data and keyboard changes to roots, vertex, and text", () => {
    const spec = quadraticSpec({ a: 1, b: -5, c: 6 });
    expect(spec.roots).toEqual([2, 3]);
    expect(spec.vertex).toEqual({ x: 2.5, y: -0.25 });
    expect(adjustQuadratic({ a: 1, b: -5, c: 6 }, "ArrowUp").c).toBe(5);
    expect(graphAlternative(spec)).toContain("roots 2 and 3");
  });

  test("mounts an accessible fallback without resolving JSXGraph at import time", () => {
    const nodes: FakeNode[] = [];
    const root = {
      children: nodes,
      appendChild(node: FakeNode) {
        nodes.push(node);
      },
      replaceChildren(...children: FakeNode[]) {
        nodes.length = 0;
        nodes.push(...children);
      },
    };
    const cleanup = mountQuadratic(root as any, { a: 1, b: -5, c: 6 }, makeDoc() as any);
    expect(nodes.length).toBe(1);
    expect(nodes[0].attrs.role).toBe("img");
    cleanup();
    expect(nodes).toHaveLength(0);
  });
});
