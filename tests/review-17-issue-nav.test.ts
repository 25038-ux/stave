/**
 * Pass 17 (feature discovery): validation says what is wrong, and now also
 * where. Before this increment the only way to reach an offending node was to
 * arrow-hunt while the warning scrolled away; `E` (and the "Go to next issue"
 * button) step the structural cursor to each issue-bearing node in reading
 * order, wrap at both ends, and announce the problem with its path.
 *
 * Module-level evidence only. Screen-reader delivery of the announcement is
 * NOTRUN; browser behaviour is checked separately against the built bundle.
 */
import { describe, expect, it } from "vitest";
import { createTree, insertChild } from "../src/core/tree";
import { focusNode } from "../src/core/cursor";
import {
  DEMO_MAX_DEPTH,
  validateDocument,
  type ValidationIssue,
  type ValidationReport,
} from "../src/core/validate";
import type { StaveTree } from "../src/core/types";
import { issueAnnouncement, issueStops, stepIssue } from "../src/ui/issue-nav";

function threeSiblings(): StaveTree {
  let tree = createTree({ id: "doc", kind: "Row", pack: "algebra", meta: { label: "doc" } });
  tree = insertChild(tree, "doc", { id: "a", kind: "Row", pack: "algebra" });
  tree = insertChild(tree, "doc", { id: "b", kind: "Row", pack: "algebra" });
  tree = insertChild(tree, "doc", { id: "c", kind: "Row", pack: "algebra" });
  return tree;
}

function issue(nodeId: string | undefined, message: string, severity: "error" | "warning" = "warning"): ValidationIssue {
  return {
    code: "test-issue",
    severity,
    ...(nodeId === undefined ? {} : { nodeId }),
    message,
    accessibleMessage: `${message} (accessible)`,
  };
}

function report(issues: ValidationIssue[]): ValidationReport {
  return { ok: issues.every((entry) => entry.severity !== "error"), canSimulate: true, issues };
}

describe("issueStops", () => {
  it("orders stops by document position, not by report order", () => {
    const tree = threeSiblings();
    const stops = issueStops(tree, report([issue("c", "third"), issue("a", "first"), issue("b", "second")]));
    expect(stops.map((stop) => stop.nodeId)).toEqual(["a", "b", "c"]);
    expect(stops.map((stop) => stop.issue.message)).toEqual(["first", "second", "third"]);
  });

  it("groups repeated issues on one node into a single stop, keeping the extras", () => {
    const tree = threeSiblings();
    const stops = issueStops(tree, report([issue("b", "one"), issue("a", "other"), issue("b", "two"), issue("b", "three")]));
    expect(stops).toHaveLength(2);
    const second = stops[1];
    expect(second.nodeId).toBe("b");
    expect(second.issue.message).toBe("one");
    expect(second.extra.map((entry) => entry.message)).toEqual(["two", "three"]);
  });

  it("drops issues with no node and issues pointing at nodes that no longer exist", () => {
    const tree = threeSiblings();
    const stops = issueStops(
      tree,
      report([issue(undefined, "document-level"), issue("ghost", "stale"), issue("a", "real")]),
    );
    expect(stops.map((stop) => stop.nodeId)).toEqual(["a"]);
  });

  it("reports no stops for a clean document", () => {
    expect(issueStops(threeSiblings(), report([]))).toEqual([]);
  });
});

describe("stepIssue", () => {
  it("from a node before the first stop, next lands on the first stop without wrapping", () => {
    const tree = threeSiblings();
    const rep = report([issue("b", "bee"), issue("c", "see")]);
    const step = stepIssue(tree, focusNode(tree, "doc"), rep, "next");
    expect(step).not.toBeNull();
    expect(step?.stop.nodeId).toBe("b");
    expect(step?.index).toBe(1);
    expect(step?.total).toBe(2);
    expect(step?.wrapped).toBe(false);
    expect(step?.cursor.nodeId).toBe("b");
    expect(step?.cursor.depth).toBe(1);
  });

  it("walks every stop exactly once in both directions", () => {
    const tree = threeSiblings();
    const rep = report([issue("a", "one"), issue("b", "two"), issue("c", "three")]);

    const forward: string[] = [];
    let cursor = focusNode(tree, "doc");
    for (let i = 0; i < 3; i += 1) {
      const step = stepIssue(tree, cursor, rep, "next");
      if (!step) throw new Error("expected a step");
      forward.push(step.stop.nodeId);
      expect(step.wrapped).toBe(false);
      cursor = step.cursor;
    }
    expect(forward).toEqual(["a", "b", "c"]);

    const backward: string[] = [];
    cursor = focusNode(tree, "doc");
    // Start past the end so "previous" is meaningful from the root.
    for (let i = 0; i < 3; i += 1) {
      const step = stepIssue(tree, cursor, rep, "previous");
      if (!step) throw new Error("expected a step");
      backward.push(step.stop.nodeId);
      cursor = step.cursor;
    }
    expect([...backward].reverse()).toEqual(["a", "b", "c"]);
  });

  it("skips the stop the cursor is already on", () => {
    const tree = threeSiblings();
    const rep = report([issue("a", "one"), issue("b", "two"), issue("c", "three")]);
    const step = stepIssue(tree, focusNode(tree, "b"), rep, "next");
    expect(step?.stop.nodeId).toBe("c");
    expect(step?.index).toBe(3);
    expect(step?.wrapped).toBe(false);

    const back = stepIssue(tree, focusNode(tree, "b"), rep, "previous");
    expect(back?.stop.nodeId).toBe("a");
    expect(back?.index).toBe(1);
  });

  it("wraps forward from the last stop to the first and says so", () => {
    const tree = threeSiblings();
    const rep = report([issue("a", "one"), issue("c", "three")]);
    const step = stepIssue(tree, focusNode(tree, "c"), rep, "next");
    expect(step?.stop.nodeId).toBe("a");
    expect(step?.index).toBe(1);
    expect(step?.wrapped).toBe(true);
  });

  it("wraps backward from a node before the first stop to the last and says so", () => {
    const tree = threeSiblings();
    const rep = report([issue("a", "one"), issue("c", "three")]);
    const step = stepIssue(tree, focusNode(tree, "doc"), rep, "previous");
    expect(step?.stop.nodeId).toBe("c");
    expect(step?.index).toBe(2);
    expect(step?.wrapped).toBe(true);
  });

  it("returns null when nothing is navigable", () => {
    const tree = threeSiblings();
    expect(stepIssue(tree, focusNode(tree, "doc"), report([]), "next")).toBeNull();
    expect(stepIssue(tree, focusNode(tree, "doc"), report([issue(undefined, "document-level")]), "next")).toBeNull();
  });

  it("navigates the real report of an over-deep document to distinct nodes", () => {
    let tree = createTree({ id: "root-row", kind: "Row", pack: "algebra" });
    let parent = "root-row";
    for (let depth = 1; depth <= DEMO_MAX_DEPTH + 3; depth += 1) {
      const id = `row-${depth}`;
      tree = insertChild(tree, parent, { id, kind: "Row", pack: "algebra" });
      parent = id;
    }
    const rep = validateDocument(tree);
    const stops = issueStops(tree, rep);
    // Nodes at depth <= DEMO_MAX_DEPTH sit inside the published bound; every
    // node past it is a warning, so three of the seven nested rows qualify.
    expect(stops.map((stop) => stop.nodeId)).toEqual(["row-5", "row-6", "row-7"]);
    expect(stops.every((stop) => stop.issue.code === "depth-beyond-bound")).toBe(true);

    const first = stepIssue(tree, focusNode(tree, "root-row"), rep, "next");
    expect(first?.stop.nodeId).toBe("row-5");
    expect(first?.cursor.nodeId).toBe("row-5");
    expect(first?.cursor.depth).toBe(DEMO_MAX_DEPTH + 1);
  });
});

describe("issueAnnouncement", () => {
  function treeWithValue(): StaveTree {
    let tree = createTree({ id: "doc", kind: "Row", pack: "algebra", meta: { label: "doc" } });
    tree = insertChild(tree, "doc", { id: "x", kind: "Term", pack: "algebra", value: "x" });
    return tree;
  }

  it("leads with position and severity, reuses the accessible message verbatim, and names the path", () => {
    const tree = treeWithValue();
    const rep = report([issue("x", "Mass must be greater than zero", "error"), issue("x", "Second problem")]);
    const step = stepIssue(tree, focusNode(tree, "doc"), rep, "next");
    if (!step) throw new Error("expected a step");
    const text = issueAnnouncement(tree, step);
    expect(text).toBe(
      "Issue 1 of 1, error: Mass must be greater than zero (accessible) At term x, depth 1. Path: row, term x. Plus 1 more issue at this node.",
    );
  });

  it("adds the wrap note only when the step wrapped", () => {
    const tree = treeWithValue();
    const rep = report([issue("x", "Only problem")]);
    const plain = stepIssue(tree, focusNode(tree, "doc"), rep, "next");
    const wrapped = stepIssue(tree, focusNode(tree, "x"), rep, "next");
    if (!plain || !wrapped) throw new Error("expected steps");
    expect(issueAnnouncement(tree, plain)).not.toContain("Wrapped");
    expect(issueAnnouncement(tree, wrapped)).toContain("Wrapped to the first issue.");
  });

  it("says nothing extra for a single issue on a node", () => {
    const tree = treeWithValue();
    const rep = report([issue("x", "Only problem")]);
    const step = stepIssue(tree, focusNode(tree, "doc"), rep, "next");
    if (!step) throw new Error("expected a step");
    expect(issueAnnouncement(tree, step)).not.toContain("more issue");
  });
});
