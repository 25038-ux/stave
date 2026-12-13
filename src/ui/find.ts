import type { Node, StaveTree } from "../core/types";
import { focusNode, traversalOrder } from "../core/cursor";
import { findNode } from "../core/tree";
import { echoValue } from "../core/labels";
import { nodeLabelInPlace, pathLabel } from "./describe";

/**
 * Feature discovery (Pass 149): direct access to a part anywhere in the
 * document. Arrow keys make access O(depth + siblings), and the demo already
 * has 13 nodes, so finding "the fraction" or "the 6" meant walking the tree and
 * remembering the path. The core `searchTree` exists, but its text query also
 * matches node ids (every demo id starts with "quad"), which would make a
 * one-letter query match almost everything. This matcher therefore searches
 * only what the reader hears: the value, the in-place part name (including
 * "numerator" or "denominator") and the kind word.
 *
 * Results follow document order, not insertion order, so the list reads like
 * the equation and a reorder (comma/period) is reflected in the next search.
 */

/** Cap on rendered result rows; the status line says when more matched. */
export const FIND_RESULT_LIMIT = 25;

/**
 * Case-insensitive, all-terms matcher over value, in-place label and kind.
 * Empty or whitespace-only queries match nothing so the dialog can ask for a
 * query instead of dumping every node. No regular expressions are used, so
 * punctuation such as "(" or "[" is a literal character.
 */
export function findParts(tree: StaveTree, query: string): Node[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  const matches: Node[] = [];
  for (const id of traversalOrder(tree)) {
    const node = findNode(tree, id);
    if (!node) continue;
    const haystack = `${node.value ?? ""} ${nodeLabelInPlace(tree, node)} ${node.kind}`.toLowerCase();
    if (terms.every((term) => haystack.includes(term))) matches.push(node);
  }
  return matches;
}

/** Full root-to-node breadcrumb for one result row. */
export function findResultPath(tree: StaveTree, node: Node): string {
  return pathLabel(tree, focusNode(tree, node.id));
}

/**
 * The line under the query field. It always names the query back (bounded by
 * the same 40-character echo every other live region uses) and states whether
 * the cursor moved, so a zero-result search cannot sound like a jump.
 */
export function findSummary(query: string, total: number, shown: number): string {
  const echoed = echoValue(query.trim());
  if (!echoed) return "Type a value or part name, such as 5, fraction or numerator.";
  if (total === 0) return `No part matches "${echoed}". The cursor has not moved.`;
  if (total === 1) return `1 match for "${echoed}". Press Enter to jump to it.`;
  if (shown >= total) return `${total} matches for "${echoed}". Press Enter to jump to the first.`;
  return `${total} matches for "${echoed}". Showing the first ${shown}; narrow the search to see the rest.`;
}
