import { describe, expect, it } from "vitest";
import type { Node, NodeKind, StaveTree } from "../src/core/types";
import {
  buildChemistryExample,
  buildKindShowcase,
  buildMechanicsExample,
  buildQuadratic,
  createTree,
  insertChild,
} from "../src/core/tree";
import { shortcutForEvent } from "../src/ui/keys";
import { createAppState } from "../src/ui/app";
import { filterHelpRows, helpRows } from "../src/ui/describe";
import { COMPLEXITY_STALE, partComplexity } from "../src/ui/complexity";

/**
 * Review 188 — the H key answers "how large is this part and how deeply does
 * it nest?" in one sentence.
 *
 * The counts are checked against an independent walk of the same tree rather
 * than against the implementation's own arithmetic, so a counting bug cannot
 * be blessed by the test. The exact demo sentences pin the wording the demo
 * script and the mirror show. Stale, dangling and cyclic trees are included
 * because a restored local document can contain links this module must not
 * follow forever.
 */

const STRUCTURE_ORDER: readonly NodeKind[] = [
  "Frac",
  "Root",
  "Sup",
  "Sub",
  "Group",
  "Func",
  "Delim",
  "Vector",
  "Op",
];

type Expected = {
  parts: number;
  levels: number;
  counts: Map<NodeKind, number>;
  operators: number;
};

/** A second, deliberately simple walk used only to check the module. */
function expectedFor(tree: StaveTree, id: string): Expected {
  const counts = new Map<NodeKind, number>();
  let parts = 0;
  let levels = 0;
  let operators = 0;
  const walk = (parentId: string, level: number): void => {
    for (const childId of tree.nodes[parentId]?.children ?? []) {
      const child = tree.nodes[childId];
      if (!child) continue;
      parts += 1;
      levels = Math.max(levels, level);
      if (child.kind === "Op") operators += 1;
      if (STRUCTURE_ORDER.includes(child.kind)) {
        counts.set(child.kind, (counts.get(child.kind) ?? 0) + 1);
      }
      walk(childId, level + 1);
    }
  };
  walk(id, 1);
  return { parts, levels, counts, operators };
}

/** The same top-three ordering the summary promises: largest first, then the
 * fixed structural order for ties. */
function expectedStructure(expected: Expected): Array<{ kind: NodeKind; count: number }> {
  return STRUCTURE_ORDER.map((kind, order) => ({
    kind,
    count: expected.counts.get(kind) ?? 0,
    order,
  }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count || a.order - b.order)
    .slice(0, 3)
    .map(({ kind, count }) => ({ kind, count }));
}

describe("review-188: H summarises the selected part", () => {
  it("pins the exact demo sentences the recording and mirror use", () => {
    const tree = buildQuadratic();
    const root = partComplexity(tree, createAppState({ tree }).cursor);
    expect(root.speech).toBe(
      "row: 12 parts below it, 4 levels deep, including 3 operators, 1 fraction and 1 exponent. Document depth 0.",
    );
    expect(root.readout).toBe(
      "row · 12 below · 4 deep · 3 operators, 1 fraction and 1 exponent · depth 0",
    );
    expect(root).toMatchObject({ parts: 12, levels: 4, depth: 0, operators: 3 });

    const frac = partComplexity(tree, createAppState({ tree, cursorId: "frac" }).cursor);
    expect(frac.speech).toBe("fraction: 2 parts below it, 1 level deep. Document depth 3.");
    expect(frac).toMatchObject({ parts: 2, levels: 1, depth: 3 });

    const num = partComplexity(tree, createAppState({ tree, cursorId: "num" }).cursor);
    expect(num.speech).toBe("numerator term 5: no parts below it. Document depth 4.");
    expect(num.readout).toBe("numerator term 5 · nothing below · depth 4");
    expect(num).toMatchObject({ parts: 0, levels: 0, depth: 4, structure: [] });
  });

  it("agrees with an independent walk on every node of all four fixtures", () => {
    const fixtures = [
      buildQuadratic(),
      buildChemistryExample(),
      buildMechanicsExample(),
      buildKindShowcase(),
    ];
    for (const tree of fixtures) {
      const all = Object.keys(tree.nodes);
      expect(all.length).toBeGreaterThan(0);
      for (const id of all) {
        const expected = expectedFor(tree, id);
        const actual = partComplexity(tree, createAppState({ tree, cursorId: id }).cursor);
        expect(actual.nodeId).toBe(id);
        expect(actual.parts, `${id} parts`).toBe(expected.parts);
        expect(actual.levels, `${id} levels`).toBe(expected.levels);
        expect(actual.operators, `${id} operators`).toBe(expected.operators);
        expect(actual.structure, `${id} structure`).toEqual(expectedStructure(expected));
      }
    }
  });

  it("names at most three structural kinds, largest first, and counts operators once", () => {
    let tree = createTree({ id: "root", kind: "Row", pack: "algebra" });
    for (let i = 0; i < 3; i += 1) {
      tree = insertChild(tree, "root", { id: `frac-${i}`, kind: "Frac", pack: "algebra" });
    }
    tree = insertChild(tree, "root", { id: "sup-1", kind: "Sup", pack: "algebra", value: "2" });
    tree = insertChild(tree, "root", { id: "op-1", kind: "Op", pack: "algebra", value: "+" });
    tree = insertChild(tree, "root", { id: "root-1", kind: "Root", pack: "algebra" });
    const summary = partComplexity(tree, createAppState({ tree }).cursor);
    expect(summary.structure).toEqual([
      { kind: "Frac", count: 3 },
      { kind: "Root", count: 1 },
      { kind: "Sup", count: 1 },
    ]);
    expect(summary.speech).toContain("including 3 fractions, 1 root and 1 exponent");
    expect(summary.speech).toContain("6 parts below it, 1 level deep");
    expect(summary.operators).toBe(1);
  });

  it("reports a stale cursor without inventing counts and does not mutate the tree", () => {
    const tree = buildQuadratic();
    const before = JSON.stringify(tree);
    const stale = partComplexity(tree, {
      nodeId: "gone",
      depth: 3,
      path: ["quad", "lhs", "gone"],
    });
    expect(stale.speech).toBe(COMPLEXITY_STALE);
    expect(stale.readout).toBe("");
    expect(stale.parts).toBe(0);
    expect(stale.depth).toBe(3);
    expect(JSON.stringify(tree)).toBe(before);
  });

  it("stays finite on a dangling child link and on a parent cycle", () => {
    const dangling = createTree({ id: "root", kind: "Row", pack: "algebra" });
    dangling.nodes.root.children = ["missing"];
    const empty = partComplexity(dangling, createAppState({ tree: dangling }).cursor);
    expect(empty.speech).toBe("row: no parts below it. Document depth 0.");

    const nodes: Record<string, Node> = {
      a: { id: "a", kind: "Row", parent: null, children: ["b"], pack: "algebra" },
      b: { id: "b", kind: "Group", parent: "a", children: ["a"], pack: "algebra" },
    };
    const cyclic: StaveTree = { root: "a", nodes };
    const fromA = partComplexity(cyclic, createAppState({ tree: cyclic }).cursor);
    expect(fromA).toMatchObject({ parts: 1, levels: 1, depth: 0 });
    expect(fromA.speech).toContain("1 group");
    const fromB = partComplexity(cyclic, createAppState({ tree: cyclic, cursorId: "b" }).cursor);
    expect(fromB).toMatchObject({ parts: 1, levels: 1, depth: 1 });
  });

  it("walks a 2,000-level restored document without recursing to a stack overflow", () => {
    const length = 2_000;
    const nodes: Record<string, Node> = {};
    for (let i = 0; i < length; i += 1) {
      nodes[`n${i}`] = {
        id: `n${i}`,
        kind: "Group",
        parent: i === 0 ? null : `n${i - 1}`,
        children: i === length - 1 ? [] : [`n${i + 1}`],
        pack: "algebra",
      };
    }
    const deep: StaveTree = { root: "n0", nodes };
    const summary = partComplexity(deep, createAppState({ tree: deep }).cursor);
    expect(summary.parts).toBe(length - 1);
    expect(summary.levels).toBe(length - 1);
    expect(summary.depth).toBe(0);
    expect(summary.structure).toEqual([{ kind: "Group", count: length - 1 }]);
    expect(summary.speech).toContain(`${length - 1} groups`);
  });

  it("routes H from the equation and keeps h typeable in a text field", () => {
    expect(shortcutForEvent({ key: "h" })).toBe("part-complexity");
    expect(shortcutForEvent({ key: "H", shiftKey: true })).toBe("part-complexity");
    expect(shortcutForEvent({ key: "h", ctrlKey: true })).toBeNull();
    const input = { tagName: "INPUT", isContentEditable: false } as unknown as EventTarget;
    expect(shortcutForEvent({ key: "h", target: input })).toBeNull();
    const textarea = { tagName: "TEXTAREA", isContentEditable: false } as unknown as EventTarget;
    expect(shortcutForEvent({ key: "H", shiftKey: true, target: textarea })).toBeNull();
    // H displaced nothing: q was free when H was added and is now claimed by a
    // later pass (pass 206, find x at a height), so assert that instead.
    expect(shortcutForEvent({ key: "q" })).toBe("solve-height");
  });

  it("documents H once and the help filter finds it by the hypothesis word", () => {
    const rows = helpRows().filter((row) => row.keys === "H");
    expect(rows).toHaveLength(1);
    expect(rows[0].action).toMatch(/parts below it/i);
    expect(rows[0].action).toMatch(/document depth/i);
    const found = filterHelpRows(helpRows(), "complexity");
    expect(found.some((row) => row.keys === "H")).toBe(true);
  });
});
