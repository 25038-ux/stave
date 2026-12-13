import type { CursorState, NodeKind, StaveTree } from "../core/types";
import { findNode } from "../core/tree";
import { kindLabel, nodeLabelInPlace } from "./describe";

/**
 * Size-and-shape summary of the focused part (feature discovery, pass 188,
 * reviewed hypothesis F106-1).
 *
 * `O` lists every part and `I` gives the cursor's position, but neither answers
 * "how much is in this part and how deeply does it nest?" without reading the
 * list or walking the subtree. For a reader who cannot see the surface, the
 * only earlier way to gauge the size of a part was to remember how many nodes
 * they had already traversed. This module counts the focused subtree in one
 * pass and states only facts that are in the tree: parts below the node,
 * levels below it, the structural kinds present and the number of operators.
 *
 * It deliberately does not label an expression "easy" or "hard". The reviewed
 * hypothesis proposes a complexity score, but no calibrated score exists in
 * this codebase and the linked packet is metadata plus an abstract, not a
 * validated threshold. Counts are verifiable; a difficulty judgement would
 * not be.
 *
 * DOM-free so the counting and the wording can be unit tested exactly.
 */

export type ComplexityPart = {
  /** Kind name, e.g. "fraction". */
  kind: NodeKind;
  /** Number of nodes of this kind strictly below the focused part. */
  count: number;
};

export type PartComplexity = {
  /** One sentence for the announcement, mirror and speech channel. */
  speech: string;
  /** Compact visible read-out. */
  readout: string;
  /** Node the cursor points at, or null when the cursor is stale. */
  nodeId: string | null;
  /** Descendants of the focused part, excluding the part itself. */
  parts: number;
  /** Edges from the focused part to its deepest descendant. */
  levels: number;
  /** Edges from the document root to the focused part. */
  depth: number;
  /** Structural categories present below the part, largest first. */
  structure: ComplexityPart[];
  /** Operator nodes strictly below the part. */
  operators: number;
};

export const COMPLEXITY_STALE =
  "The cursor is not on a node in this document. Press Home or Tab to return to the equation.";

/**
 * Kinds worth naming in a size summary. Terms and plain values are already
 * counted as parts, so naming "6 terms" as well would repeat the same nodes;
 * containers and operators describe the shape a reader has to traverse.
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

/** At most this many structural categories fit one short spoken sentence. */
const STRUCTURE_LIMIT = 3;

function plural(label: string): string {
  return label.endsWith("s") ? label : `${label}s`;
}

/** "1 fraction", "3 fractions": the count decides the word. */
function counted(count: number, kind: NodeKind): string {
  const label = kindLabel(kind);
  return `${count} ${count === 1 ? label : plural(label)}`;
}

/** Edges from the root to `id`, walking parent links defensively. */
function documentDepth(tree: StaveTree, id: string): number {
  let depth = 0;
  let current: string | null = id;
  const seen = new Set<string>();
  while (current !== null && !seen.has(current)) {
    seen.add(current);
    const node = findNode(tree, current);
    if (!node || node.parent === null) break;
    depth += 1;
    current = node.parent;
  }
  return depth;
}

function emptySummary(nodeId: string | null, depth: number): PartComplexity {
  return {
    speech: COMPLEXITY_STALE,
    readout: "",
    nodeId,
    parts: 0,
    levels: 0,
    depth,
    structure: [],
    operators: 0,
  };
}

export function partComplexity(tree: StaveTree, cursor: CursorState): PartComplexity {
  const node = findNode(tree, cursor.nodeId);
  if (!node) return emptySummary(null, cursor.depth);

  const seen = new Set<string>([node.id]);
  const stack: Array<{ id: string; level: number }> = node.children.map((id) => ({
    id,
    level: 1,
  }));
  const counts = new Map<NodeKind, number>();
  let parts = 0;
  let levels = 0;
  let operators = 0;

  while (stack.length > 0) {
    const { id, level } = stack.pop() as { id: string; level: number };
    // A stored document is shape-checked on load, but a cycle here would hang
    // the announcement; the guard makes the summary finite even for bad data.
    if (seen.has(id)) continue;
    const child = findNode(tree, id);
    if (!child) continue;
    seen.add(id);
    parts += 1;
    if (level > levels) levels = level;
    if (child.kind === "Op") operators += 1;
    if (STRUCTURE_ORDER.includes(child.kind)) {
      counts.set(child.kind, (counts.get(child.kind) ?? 0) + 1);
    }
    for (const grandchild of child.children) {
      stack.push({ id: grandchild, level: level + 1 });
    }
  }

  const structure: ComplexityPart[] = STRUCTURE_ORDER.map((kind, order) => ({
    kind,
    count: counts.get(kind) ?? 0,
    order,
  }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count || a.order - b.order)
    .slice(0, STRUCTURE_LIMIT)
    .map(({ kind, count }) => ({ kind, count }));

  const label = nodeLabelInPlace(tree, node);
  const depth = documentDepth(tree, node.id);
  const shape = structure.map((entry) => counted(entry.count, entry.kind));
  const list =
    shape.length === 0
      ? ""
      : shape.length === 1
        ? shape[0]
        : `${shape.slice(0, -1).join(", ")} and ${shape[shape.length - 1]}`;

  const speech =
    parts === 0
      ? `${label}: no parts below it. Document depth ${depth}.`
      : `${label}: ${parts} part${parts === 1 ? "" : "s"} below it, ` +
        `${levels} level${levels === 1 ? "" : "s"} deep` +
        `${list ? `, including ${list}` : ""}. Document depth ${depth}.`;

  const readout =
    parts === 0
      ? `${label} · nothing below · depth ${depth}`
      : `${label} · ${parts} below · ${levels} deep${list ? ` · ${list}` : ""} · depth ${depth}`;

  return {
    speech,
    readout,
    nodeId: node.id,
    parts,
    levels,
    depth,
    structure,
    operators,
  };
}
