import type { CursorState, Node, StaveTree } from "../core/types";
import { traversalOrder } from "../core/cursor";
import { findNode, getPath } from "../core/tree";
import { echoValue } from "../core/labels";
import { nodeLabel, nodeLabelInPlace } from "./describe";

/**
 * Document outline (feature discovery, Pass 158).
 *
 * Reviewed hypothesis F083-1 (packet-083) asked for structural visibility: a
 * reader who cannot see the surface could hear one node at a time, or the whole
 * equation as one linear sentence (W), but nothing answered "what parts does
 * this document have, how deep is each one, and which one am I on?". Find (K)
 * only helps when the reader already knows a value or a part name to type; the
 * panel list (J) lists panels, not parts.
 *
 * This module is the packet's own fallback — a modal inspector rather than an
 * always-visible sidebar — so the keyboard-first layout does not grow another
 * region. Rows follow document order (the same order Tab and the alt-text
 * export use), and each row carries its depth as a word, because indentation
 * alone is invisible to a screen reader. It stays DOM-free so the ordering,
 * depth and current-part marking can be asserted exactly.
 */

/** Rows rendered at once. The summary says when the document is longer. */
export const OUTLINE_LIMIT = 40;

export type OutlineRow = {
  nodeId: string;
  /** 1-based position in document order, matching the row's printed number. */
  position: number;
  /** Root is 0, its children 1, and so on. */
  depth: number;
  /** What the reader hears for this part, e.g. "numerator term 5". */
  label: string;
  /** True for the part the structural cursor is on. */
  current: boolean;
};

/**
 * Every part in document order, with depth and the cursor's part marked.
 * `limit` bounds the rendered rows; callers learn the real total from
 * `outlineSummary` so a truncated outline never reads as the whole document.
 */
export function outlineRows(tree: StaveTree, cursor: CursorState, limit = OUTLINE_LIMIT): OutlineRow[] {
  const rows: OutlineRow[] = [];
  for (const id of traversalOrder(tree)) {
    if (rows.length >= limit) break;
    const node = findNode(tree, id);
    if (!node) continue;
    rows.push({
      nodeId: id,
      position: rows.length + 1,
      depth: Math.max(0, getPath(tree, id).length - 1),
      label: outlineLabel(tree, node),
      current: id === cursor.nodeId,
    });
  }
  return rows;
}

/** Spoken name of one part: the in-place name plus its value, bounded. */
export function outlineLabel(tree: StaveTree, node: Node): string {
  return nodeLabelInPlace(tree, node);
}

/** Total parts in the document, independent of the render limit. */
export function outlineTotal(tree: StaveTree): number {
  return traversalOrder(tree).length;
}

/**
 * The line above the list. It always states the document size in reading
 * order, says which numbered part has focus, and explains how to jump, so a
 * reader who opens the outline and stops hears the answer to "where am I" even
 * without moving. Echoes are bounded by the shared 40-character limit.
 */
export function outlineSummary(total: number, shown: number, current: OutlineRow | null): string {
  if (total === 0) return "This document has no parts to list. The cursor has not moved.";
  const size = total === 1 ? "1 part" : `${total} parts`;
  const where = current
    ? `The cursor is on part ${current.position}, depth ${current.depth}, ${echoValue(current.label)}.`
    : "The cursor is not on a part in this document.";
  const how = "Press a number 1 to 9 or Tab to a row, then Enter to jump. Escape closes this list.";
  const cut = shown < total ? ` Showing the first ${shown} in reading order.` : "";
  return `Document outline: ${size} in reading order.${cut} ${where} ${how}`;
}

/**
 * Visible text of one row, apart from the printed number, which is rendered
 * separately as a <kbd>. Both this string and the accessible name come from
 * here so the two can never drift.
 */
/**
 * Leading space plus two non-breaking spaces per level of depth.
 *
 * Pass 201. The number lives in its own <kbd> and the words live in the span
 * this indents, and adjacent text nodes concatenate with no separator, so a
 * depth-0 row's text stream read "1row". axe cannot split that into two words,
 * so SC 2.5.3 (Label in Name) failed on the row the cursor was on while deeper
 * rows passed — their indent happened to separate the two. The ordinary space
 * collapses at the start of the flex item and costs no pixels; the non-breaking
 * pairs are the indent that the eye reads.
 */
export function outlineRowIndent(depth: number): string {
  return ` ${"\u00a0\u00a0".repeat(depth)}`;
}

export function outlineRowText(row: OutlineRow): string {
  const label = echoValue(row.label);
  return row.current ? `${label} ← current` : label;
}

/**
 * Accessible name for one row: the words the row shows, then depth as a word.
 *
 * Pass 201. The name used to read "2. depth 1 — term x", which put the depth
 * between the printed number and the part name. WCAG 2.2 SC 2.5.3 (Label in
 * Name) asks the accessible name to contain the visible label as a contiguous
 * run, and it did not, so axe measured label-content-name-mismatch (serious) on
 * every row of the open outline — invisible to an idle-state scan because the
 * dialog starts closed. A speech-input user saying "2 term x" now matches.
 * Depth still trails the label so nesting is spoken rather than implied by the
 * indent, and the cursor's part is still marked in words.
 */
export function outlineRowName(row: OutlineRow): string {
  const own = `${row.position} ${echoValue(row.label)}${
    row.current ? " — current part" : ""
  }`;
  return `${own} — depth ${row.depth}`;
}
