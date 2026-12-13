/**
 * Pass 90 (performance and resilience): alt text must visit each node a
 * constant number of times.
 *
 * Measured before the change, by linearising a chain of nested fractions with
 * `toAltText` (Node 22, this sandbox): depth 8 → 1.0 ms, 12 → 5.6 ms, 16 →
 * 65 ms, 20 → 1628 ms — 2^depth, while `toMathML` and `validateDocument` on the
 * same trees stayed under a millisecond. Cause: `altFor` computed the joined
 * child text eagerly for every node, and the Frac/Sup/Sub branches then
 * linearised those same children again through `scriptAlt`, so each nesting
 * level did its child's work twice. `W` (whole-equation reading), `L`
 * (selected part) and the export panel all call this on a keystroke path, so a
 * few levels of nested fractions could freeze the tab.
 *
 * The wording must not change: the same function computes the same strings, it
 * is only called once per node now. The visit counter below is deterministic,
 * so this regression test does not depend on machine speed; the one wall-clock
 * assertion keeps a ~500x margin over the measured time.
 */
import { describe, expect, it } from "vitest";
import { buildBlank, createTree, insertChild } from "../src/core/tree";
import type { StaveTree } from "../src/core/types";
import { toAltText, toSubtreeAltText } from "../src/core/export";

/** Nested fractions: n0 has one child n1, n1 has n2, ... (the pathological shape). */
function nestedFractions(depth: number): StaveTree {
  let tree = createTree({ id: "n0", kind: "Frac", pack: "algebra" });
  let parent = "n0";
  for (let k = 1; k < depth; k += 1) {
    tree = insertChild(tree, parent, { id: `n${k}`, kind: "Frac", pack: "algebra" });
    parent = `n${k}`;
  }
  return tree;
}

/**
 * Wraps `tree.nodes` so every property read is counted per node id. `nodeOf`
 * (and therefore `childrenOf`) reaches a node through exactly this map, so the
 * count is the number of times the lineariser asked for that node — independent
 * of wall-clock time.
 */
function countingTree(tree: StaveTree): { tree: StaveTree; reads: Record<string, number> } {
  const reads: Record<string, number> = {};
  const nodes = new Proxy(tree.nodes, {
    get(target, prop, receiver) {
      if (typeof prop === "string") reads[prop] = (reads[prop] ?? 0) + 1;
      return Reflect.get(target, prop, receiver);
    },
    has(target, prop) {
      if (typeof prop === "string") reads[prop] = (reads[prop] ?? 0) + 1;
      return Reflect.has(target, prop);
    },
  });
  return { tree: { root: tree.root, nodes }, reads };
}

describe("pass 90: alt text linearises in linear time", () => {
  it("visits the deepest node a constant number of times, not 2^depth", () => {
    const depth = 18;
    const { tree, reads } = countingTree(nestedFractions(depth));

    toAltText(tree);

    // With the eager `childText` the innermost fraction was linearised 2^17
    // times; the lineariser now reaches it once (two reads at most, since the
    // map is consulted both for the child lookup and the node itself).
    expect(reads[`n${depth - 1}`]).toBeLessThanOrEqual(4);
    const totalReads = Object.values(reads).reduce((sum, n) => sum + n, 0);
    expect(totalReads).toBeLessThanOrEqual(depth * 4);
  });

  it("keeps the same nested-fraction wording as before the change", () => {
    const tree = nestedFractions(3);

    // Verbatim output of the eager implementation: three opened fractions, three
    // closed ones, no duplicated or dropped boundary word.
    expect(toAltText(tree)).toBe(
      "Fraction numerator fraction numerator fraction numerator over denominator end fraction " +
        "over denominator end fraction over denominator end fraction.",
    );
    expect(toSubtreeAltText(tree, "n0")).toBe(
      "fraction numerator fraction numerator fraction numerator over denominator end fraction " +
        "over denominator end fraction over denominator end fraction",
    );
  });

  it("still reads a wide row's terms in order with one visit each", () => {
    let tree = buildBlank("algebra");
    const row = tree.root;
    for (let i = 0; i < 60; i += 1) {
      tree = insertChild(tree, row, { id: `term-${i}`, kind: "Term", pack: "algebra", value: String(i) });
    }
    const { tree: counted, reads } = countingTree(tree);

    const text = toAltText(counted);

    expect(text.startsWith("0 1 2 3")).toBe(true);
    expect(text.endsWith("58 59.")).toBe(true);
    expect(reads["term-59"]).toBeLessThanOrEqual(4);
    const totalReads = Object.values(reads).reduce((sum, n) => sum + n, 0);
    // Row plus 60 terms: a linear walk reads about 2 nodes per node in the path.
    expect(totalReads).toBeLessThanOrEqual(61 * 4);
  });

  it("linearises a 24-level nested fraction well inside a keystroke budget", () => {
    const { tree } = countingTree(nestedFractions(24));

    const started = performance.now();
    const text = toAltText(tree);
    const elapsed = performance.now() - started;

    // Measured after the fix: about 0.3 ms. The eager implementation needed
    // about 26 s at this depth extrapolated from the measured x2 per level
    // (not timed before the fix), so the default 5 s test timeout alone would
    // have failed. 250 ms is a wide margin that still catches 2^depth.
    expect(elapsed).toBeLessThan(250);
    // 24 opened and 24 closed boundaries: the outermost is capitalised as the
    // first word of the sentence, so match the phrase case-insensitively.
    expect(text.match(/fraction numerator/gi)?.length).toBe(24);
    expect(text.match(/end fraction/g)?.length).toBe(24);
  });
});
