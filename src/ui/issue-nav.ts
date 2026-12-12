import type { CursorState, StaveTree } from "../core/types";
import type { ValidationIssue, ValidationReport } from "../core/validate";
import { focusNode, traversalOrder } from "../core/cursor";
import { findNode, getPath } from "../core/tree";
import { nodeLabel, pathLabel } from "./describe";

/**
 * Validation issue navigation (feature discovery, Pass 17).
 *
 * Validation already told the reader *what* was wrong through a status line and
 * a "Speak validation status" button, but never *where*. In a deep document
 * that meant hunting for the offending node with arrow keys while the message
 * scrolled away. This module turns a report into keyboard destinations: one
 * stop per node, in document (reading) order, wrapping at both ends.
 *
 * It is DOM-free so the ordering, the wrapping and the exact wording can be
 * unit tested without a browser.
 */

/** One node that carries at least one navigable issue. */
export type IssueStop = {
  nodeId: string;
  /** First issue reported for that node, in report order. */
  issue: ValidationIssue;
  /** Further issues on the same node, so a stop never hides a second problem. */
  extra: ValidationIssue[];
};

export type IssueStep = {
  cursor: CursorState;
  stop: IssueStop;
  /** 1-based position among the stops. */
  index: number;
  total: number;
  /** True when stepping past an end landed back on the first or last stop. */
  wrapped: boolean;
};

/**
 * Issues that can be navigated to: those carrying a `nodeId` that still exists
 * in the tree, grouped per node and ordered by document position. A warning
 * without a node (for example a document-level balance check) has no
 * destination and is deliberately excluded rather than faked onto the root.
 */
export function issueStops(tree: StaveTree, report: ValidationReport): IssueStop[] {
  const order = traversalOrder(tree);
  const position = new Map(order.map((id, index) => [id, index]));
  const stops = new Map<string, IssueStop>();
  const reported: string[] = [];
  for (const issue of report.issues) {
    const nodeId = issue.nodeId;
    if (!nodeId || !position.has(nodeId)) continue;
    const existing = stops.get(nodeId);
    if (existing) {
      existing.extra.push(issue);
      continue;
    }
    stops.set(nodeId, { nodeId, issue, extra: [] });
    reported.push(nodeId);
  }
  return reported
    .map((nodeId, sequence) => ({
      stop: stops.get(nodeId) as IssueStop,
      sequence,
      position: position.get(nodeId) ?? Number.MAX_SAFE_INTEGER,
    }))
    .sort((a, b) => a.position - b.position || a.sequence - b.sequence)
    .map((entry) => entry.stop);
}

/**
 * The stop after (or before) the cursor's own position. A cursor sitting on a
 * stop moves past it, so repeated presses visit every node exactly once. At an
 * end the step wraps and says so instead of silently reappearing at the start.
 * Returns null when the document has no navigable issue.
 */
export function stepIssue(
  tree: StaveTree,
  cursor: CursorState,
  report: ValidationReport,
  direction: "next" | "previous",
): IssueStep | null {
  const stops = issueStops(tree, report);
  if (stops.length === 0) return null;
  const order = traversalOrder(tree);
  const cursorPosition = order.indexOf(cursor.nodeId);
  const positions = stops.map((stop) => order.indexOf(stop.nodeId));

  if (direction === "next") {
    const found = positions.findIndex((value) => value > cursorPosition);
    const index = found === -1 ? 0 : found;
    return stepTo(tree, stops[index], index, stops.length, found === -1);
  }
  for (let i = positions.length - 1; i >= 0; i -= 1) {
    if (positions[i] < cursorPosition) return stepTo(tree, stops[i], i, stops.length, false);
  }
  const last = stops.length - 1;
  return stepTo(tree, stops[last], last, stops.length, true);
}

function stepTo(
  tree: StaveTree,
  stop: IssueStop,
  index: number,
  total: number,
  wrapped: boolean,
): IssueStep {
  return { cursor: focusNode(tree, stop.nodeId), stop, index: index + 1, total, wrapped };
}

/**
 * Spoken text for one stop. The severity leads, the author-facing sentence is
 * reused verbatim from validation (so speech and status can never disagree),
 * and the path is spelled out because "depth 9" alone does not locate a node.
 */
export function issueAnnouncement(tree: StaveTree, step: IssueStep): string {
  const node = findNode(tree, step.stop.nodeId);
  const label = node ? nodeLabel(node) : "node";
  const severity = step.stop.issue.severity;
  const more =
    step.stop.extra.length === 0
      ? ""
      : ` Plus ${step.stop.extra.length} more issue${step.stop.extra.length === 1 ? "" : "s"} at this node.`;
  const back = step.wrapped
    ? step.index === 1
      ? " Wrapped to the first issue."
      : " Wrapped to the last issue."
    : "";
  const depth = getPath(tree, step.stop.nodeId).length - 1;
  return `Issue ${step.index} of ${step.total}, ${severity}: ${step.stop.issue.accessibleMessage} At ${label}, depth ${depth}. Path: ${pathLabel(tree, step.cursor)}.${more}${back}`;
}
