import type { CursorState, StaveTree } from "../core/types";
import { toSubtreeAltText, type ExportOptions } from "../core/export";
import { findNode, getPath } from "../core/tree";
import { operandSlot } from "./describe";

/**
 * Reading one selected part (feature discovery, Pass 50).
 *
 * `W` reads the whole document and `R` repeats the one-node announcement, but
 * neither answers "what exactly is this part, on its own?" for a reader who
 * cannot see the surface. Inside a nested fraction the author has to descend
 * and reassemble the operands in memory, or replay the whole equation to hear
 * the boundaries again. A fraction operand announced alone ("one") also loses
 * the fact that it is a denominator.
 *
 * This module reads only the focused subtree, using the same linear boundaries
 * as the alt-text export (`toSubtreeAltText`), plus the node's slot in its
 * parent and its depth. That keeps a part reading and the export in agreement,
 * while making an operand's role audible in the same breath as its value.
 */

export type PartReading = {
  /** One sentence for the announcement, mirror and speech channel. */
  speech: string;
  /** Linear text of the focused subtree; "" when there is none. */
  text: string;
  /** True when the focused part has no readable content. */
  empty: boolean;
  /** Node the cursor points at, or null when the cursor is stale. */
  nodeId: string | null;
  /** Cursor depth, or the cursor's recorded depth when the node is gone. */
  depth: number;
};

export const PART_STALE =
  "The cursor is not on a node in this document. Press Home or Tab to return to the equation.";

export function readFocusedPart(
  tree: StaveTree,
  cursor: CursorState,
  options: ExportOptions = {},
): PartReading {
  const node = findNode(tree, cursor.nodeId);
  if (!node) {
    return {
      speech: PART_STALE,
      text: "",
      empty: true,
      nodeId: null,
      depth: cursor.depth,
    };
  }

  const text = toSubtreeAltText(tree, node.id, options);
  const depth = getPath(tree, node.id).length - 1;
  // Name the positional role as well as the kind: "one" alone does not say
  // that this operand is the denominator of the fraction around it.
  const slot = operandSlot(tree, node.id);
  const context = slot ? `, the ${slot.slot} of the ${slot.parentLabel}` : "";

  if (text === "") {
    return {
      speech: `Selected part${context} is empty: this part has no readable content yet. Depth ${depth}.`,
      text,
      empty: true,
      nodeId: node.id,
      depth,
    };
  }

  return {
    speech: `Selected part${context}: ${text}. Depth ${depth}.`,
    text,
    empty: false,
    nodeId: node.id,
    depth,
  };
}
