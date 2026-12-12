import type { CursorState, StaveTree } from "../core/types";
import { toAltText, type ExportOptions } from "../core/export";
import { findNode, getPath } from "../core/tree";
import { nodeLabel } from "./describe";

/**
 * Whole-equation reading (feature discovery, Pass 23).
 *
 * The instrument could say one node at a time (every cursor move), repeat that
 * node (`R`), describe the graph (`G`) or hand the linearised alt text to the
 * export panel. Nothing answered the most basic orientation question for a
 * reader who cannot see the surface: "what does the whole equation say now?".
 * Reading it node by node costs a key per node and loses the shape; opening the
 * export panel moves focus out of the equation and selects a textarea.
 *
 * This module composes the existing canonical linearisation (`toAltText`) with
 * the cursor location, so the spoken reading and the exported alt text can
 * never disagree: the equation part is the export string byte for byte. It is
 * DOM-free so the wording, the pack handling and the stale-cursor fallback can
 * be unit tested exactly.
 */

export type EquationReading = {
  /** One sentence for the announcement, mirror and speech channel. */
  speech: string;
  /** Canonical alt text of the whole document, identical to the export. */
  equation: string;
  /** True when the document has no readable content at all. */
  empty: boolean;
  /** Node the cursor points at, or null when the cursor is stale. */
  nodeId: string | null;
  /** Cursor depth, or the cursor's recorded depth when the node is gone. */
  depth: number;
};

/**
 * Reads the document root and then says where the author is. A stale cursor is
 * reported plainly rather than silently pretending the reading is the focused
 * node; the document text itself is still read, because it is still the tree
 * the author is editing.
 */
export function readWholeEquation(
  tree: StaveTree,
  cursor: CursorState,
  options: ExportOptions = {},
): EquationReading {
  const equation = toAltText(tree, options).replace(/\s+/g, " ").trim();
  const node = findNode(tree, cursor.nodeId);
  const depth = node ? getPath(tree, cursor.nodeId).length - 1 : cursor.depth;
  const where = node
    ? `Focused on ${nodeLabel(node)}, depth ${depth}.`
    : "The cursor is not on a node in this document.";

  if (equation === "") {
    return {
      speech: `The whole equation is empty: this document has no readable content. ${where}`,
      equation,
      empty: true,
      nodeId: node ? cursor.nodeId : null,
      depth,
    };
  }

  return {
    speech: `Whole equation. ${equation} ${where}`,
    equation,
    empty: false,
    nodeId: node ? cursor.nodeId : null,
    depth,
  };
}
