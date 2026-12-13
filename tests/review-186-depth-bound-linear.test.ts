import { describe, expect, it } from "vitest";
import { DEMO_MAX_DEPTH, validateDepthBound } from "../src/core/validate";
import type { Node, NodeKind, StaveTree } from "../src/core/types";

/**
 * Pass 186: `validateDepthBound` used to walk every node's full ancestor chain
 * with a fresh cycle set, so cost grew with nodes x depth. A restored document
 * is untrusted input - `loadState` bounds nothing about depth - and a measured
 * 1200-level chain spent ~150 ms per keypress in this one loop (CDP profile of
 * three ArrowLeft presses: 457 ms self time), which made the editor unusable.
 * The walk is now memoised. These tests pin both halves of that change:
 * identical verdicts to the old algorithm, and no quadratic blow-up.
 */

/** The reference implementation, kept verbatim as an oracle. */
function naiveDepthBound(tree: StaveTree, maxDepth: number = DEMO_MAX_DEPTH) {
  const issues: { nodeId?: string; depth: number }[] = [];
  for (const id of Object.keys(tree.nodes).sort()) {
    let depth = 0;
    let current: string | undefined = tree.nodes[id]?.parent ?? undefined;
    const seen = new Set<string>([id]);
    while (current !== undefined && !seen.has(current)) {
      seen.add(current);
      depth += 1;
      current = tree.nodes[current]?.parent ?? undefined;
    }
    if (depth > maxDepth) issues.push({ nodeId: id, depth });
  }
  return issues;
}

function observed(tree: StaveTree, maxDepth: number = DEMO_MAX_DEPTH) {
  return validateDepthBound(tree, maxDepth).issues.map((issue) => ({
    nodeId: issue.nodeId,
    depth: Number(issue.meta?.depth),
    maxDepth: Number(issue.meta?.maxDepth),
  }));
}

/** Small deterministic PRNG so a failure is reproducible from the seed. */
function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const KINDS: NodeKind[] = ["Row", "Group", "Term", "Frac", "Sup"];

function randomTree(seed: number, size: number): StaveTree {
  const rand = rng(seed);
  const nodes: Record<string, Node> = {
    n0: { id: "n0", kind: "Row", parent: null, children: [], pack: "algebra" },
  };
  const ids = ["n0"];
  for (let i = 1; i < size; i += 1) {
    const id = `n${i}`;
    const roll = rand();
    // Mostly a real parent, sometimes a dangling id (a node dropped from the
    // map but still referenced), and sometimes a later-cycle link added below.
    const parent = roll < 0.04 ? `ghost${i}` : ids[Math.floor(rand() * ids.length)];
    nodes[id] = {
      id,
      kind: KINDS[Math.floor(rand() * KINDS.length)],
      parent,
      children: [],
      pack: "algebra",
    };
    if (nodes[parent]) nodes[parent].children.push(id);
    ids.push(id);
  }
  // Introduce a back edge in roughly half the cases: cycles must not change
  // any reported depth, so nothing on a cyclic path may be memoised.
  if (size > 3 && rand() < 0.5) {
    const from = ids[Math.floor(rand() * ids.length)];
    const to = ids[Math.floor(rand() * ids.length)];
    nodes[from].parent = to;
  }
  return { root: "n0", nodes };
}

/** A single chain root -> d1 -> ... -> d<depth>. */
function chain(depth: number): StaveTree {
  const nodes: Record<string, Node> = {
    root: { id: "root", kind: "Row", parent: null, children: [], pack: "algebra" },
  };
  let parent = "root";
  for (let i = 0; i < depth; i += 1) {
    const id = `d${i}`;
    nodes[id] = { id, kind: "Row", parent, children: [], pack: "algebra" };
    nodes[parent].children.push(id);
    parent = id;
  }
  return { root: "root", nodes };
}

describe("review 186: the published depth bound is enforced in linear time", () => {
  it("reports exactly the depths the naive per-node walk reported", () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const tree = randomTree(seed, 24);
      const expected = naiveDepthBound(tree);
      const actual = validateDepthBound(tree).issues.map((issue) => ({
        nodeId: issue.nodeId,
        depth: Number(issue.meta?.depth),
      }));
      // Ordering is by sorted node id in both, so compare the full sequence.
      expect(actual, `seed ${seed}`).toEqual(expected);
    }
  });

  it("keeps the documented bound contract on a deep chain", () => {
    const depth = 2000;
    const report = validateDepthBound(chain(depth));
    expect(report.ok).toBe(true); // announced, never blocked
    // Every node past the bound is reported exactly once. Issues are emitted
    // in sorted-id order (so "d999" follows "d1999"), which is why the deepest
    // node is looked up by id rather than read off the end of the list.
    expect(report.issues).toHaveLength(depth - DEMO_MAX_DEPTH);
    const deepest = report.issues.filter((issue) => issue.nodeId === `d${depth - 1}`);
    expect(deepest).toHaveLength(1);
    expect(deepest[0].meta).toEqual({ depth, maxDepth: DEMO_MAX_DEPTH });
    expect(deepest[0].severity).toBe("warning");
    // The bound is inclusive: root is depth 0, so d3 is depth 4 (allowed) and
    // d4 is depth 5 (the first node reported).
    expect(report.issues.some((issue) => issue.nodeId === `d${DEMO_MAX_DEPTH - 1}`)).toBe(false);
    expect(report.issues.find((issue) => issue.nodeId === `d${DEMO_MAX_DEPTH}`)?.meta).toEqual({
      depth: DEMO_MAX_DEPTH + 1,
      maxDepth: DEMO_MAX_DEPTH,
    });
  });

  it("does not spend quadratic time on a restored 2000-level document", () => {
    const tree = chain(2000);
    validateDepthBound(tree); // warm the JIT away from the timed call
    const started = performance.now();
    validateDepthBound(tree);
    const elapsed = performance.now() - started;
    // The old walk measured ~400 ms for this shape in this sandbox; the
    // memoised walk measures single-digit ms. 150 ms is a wide guard that
    // still fails loudly if the per-node ancestor walk comes back.
    expect(elapsed).toBeLessThan(150);
  });
});
