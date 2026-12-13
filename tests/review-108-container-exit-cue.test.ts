import { describe, expect, it } from "vitest";
import type { AppState } from "../src/ui/app";
import { createAppState, reduce } from "../src/ui/app";
import type { AppAction } from "../src/ui/app";
import type { StaveTree } from "../src/core/types";
import { buildQuadratic, createTree, insertChild, wrapChild } from "../src/core/tree";
import { containerExitCue, exitedContainers } from "../src/core/boundary";

/**
 * Pass 108: leaving a container is now named ("Left fraction."), the lexical
 * counterpart of the haptic boundary thump proposed as F054-2.
 *
 * Measured before the change on the shipped quadratic (driven through the real
 * reducer): numerator -> Up -> Up spoke "term x. depth 2, inside row. Path:
 * row, term x." Nothing in that sentence says a fraction was left; the listener
 * has to diff the path against the one they heard a keystroke earlier. These
 * tests pin the new clause and, just as importantly, pin its restraint: sibling
 * moves inside one container, container *entries*, and edge no-ops stay silent.
 *
 * Wording is an engineering default. No comprehension study of it was run.
 */

function press(state: AppState, action: AppAction): { state: AppState; text: string } {
  const transition = reduce(state, action);
  return { state: transition.state, text: transition.announcement?.text ?? "" };
}

function walk(start: AppState, actions: AppAction[]): { state: AppState; text: string } {
  let current = { state: start, text: "" };
  for (const action of actions) current = press(current.state, action);
  return current;
}

const select = (nodeId: string): AppAction => ({ type: "select", nodeId }) as AppAction;

/**
 * root -> t1 -> group -> fraction -> {numerator, denominator}, plus a sibling
 * `t2` after `t1` so one Tab can leave two named containers at once.
 */
function nestedFixture(): StaveTree {
  let tree = createTree({ id: "root", kind: "Row", pack: "algebra" });
  tree = insertChild(tree, "root", { id: "t1", kind: "Term", pack: "algebra", value: "a" });
  tree = insertChild(tree, "t1", { id: "frac", kind: "Frac", pack: "algebra" });
  tree = insertChild(tree, "frac", { id: "num", kind: "Term", pack: "algebra", value: "5" });
  tree = insertChild(tree, "frac", { id: "den", kind: "Term", pack: "algebra", value: "1" });
  tree = wrapChild(tree, "frac", { id: "group", kind: "Group", pack: "algebra" });
  tree = insertChild(tree, "root", { id: "t2", kind: "Term", pack: "algebra", value: "b" });
  return tree;
}

describe("review 108: a move that leaves a container names it", () => {
  it("names the fraction left on the shipped quadratic", () => {
    const start = createAppState({ tree: buildQuadratic() });
    const inFraction = walk(start, [select("num"), { type: "move", command: "up" } as AppAction]);
    // Still inside the fraction (the fraction is on both paths), so no cue.
    expect(inFraction.text).toBe(
      "numerator. depth 3, inside term x. Path: row, term x, fraction.",
    );

    const outside = press(inFraction.state, { type: "move", command: "up" } as AppAction);
    expect(outside.text.startsWith("Left fraction. ")).toBe(true);
    expect(outside.text).toBe(
      "Left fraction. term x. depth 2, inside row. Path: row, term x.",
    );
  });

  it("keeps the node, depth and path sentence after the cue", () => {
    const start = createAppState({ tree: nestedFixture() });
    const out = walk(start, [select("den"), { type: "move", command: "tab" } as AppAction]);
    // Tab jumps pre-order out of both the fraction and the group in one press.
    expect(out.text).toBe("Left fraction and group. term b. depth 1, inside row. Path: row, term b.");
  });

  it("stays silent for sibling moves inside one container", () => {
    const start = createAppState({ tree: buildQuadratic() });
    const sibling = walk(start, [select("num"), { type: "move", command: "right" } as AppAction]);
    expect(sibling.text).toContain("term 1");
    expect(sibling.text).not.toContain("Left fraction");
  });

  it("stays silent when the move only enters a container or hits an edge", () => {
    const start = createAppState({ tree: buildQuadratic() });
    // Entry: the fraction itself is announced as the destination.
    const entered = walk(start, [select("x"), { type: "move", command: "enter" } as AppAction]);
    expect(entered.text).not.toContain("Left ");
    // Edge no-op: nothing was left, and the old edge notice still appears.
    const edge = walk(start, [select("quad"), { type: "move", command: "left" } as AppAction]);
    expect(edge.text).not.toContain("Left ");
    expect(edge.text).toContain("Already at the edge of this level.");
  });

  it("puts the cue on the mirror line too, because it rides the announcement", () => {
    const start = createAppState({ tree: buildQuadratic() });
    const outside = walk(start, [select("frac"), { type: "move", command: "up" } as AppAction]);
    expect(outside.state.speechLine).toBe(outside.text);
    expect(outside.state.speechLine.startsWith("Left fraction. ")).toBe(true);
  });

  it("applies to jumps within the document (deepest and operand scan) as well", () => {
    const start = createAppState({ tree: nestedFixture() });
    // Deepest from the group lands on the numerator: an entry, so silent.
    const deepest = walk(start, [select("group"), { type: "deepest" } as AppAction]);
    expect(deepest.state.cursor.nodeId).toBe("num");
    expect(deepest.text).not.toContain("Left ");
    // One leaf further (the denominator) is still inside the fraction.
    const sibling = press(deepest.state, { type: "scan-operand", direction: "next" } as AppAction);
    expect(sibling.state.cursor.nodeId).toBe("den");
    expect(sibling.text).not.toContain("Left ");
    // The next one leaves both containers, and says so.
    const out = press(sibling.state, { type: "scan-operand", direction: "next" } as AppAction);
    expect(out.text.startsWith("Left fraction and group. ")).toBe(true);
  });
});

describe("review 108: exitedContainers / containerExitCue", () => {
  it("returns names deepest-first and de-duplicates repeated nesting", () => {
    let tree = createTree({ id: "root", kind: "Row", pack: "algebra" });
    tree = insertChild(tree, "root", { id: "g1", kind: "Group", pack: "algebra" });
    tree = insertChild(tree, "g1", { id: "g2", kind: "Group", pack: "algebra" });
    tree = insertChild(tree, "g2", { id: "leaf", kind: "Term", pack: "algebra", value: "x" });
    tree = insertChild(tree, "root", { id: "end", kind: "Term", pack: "algebra", value: "y" });

    // Two nested groups collapse to one word instead of "group and group".
    expect(exitedContainers(tree, "leaf", "end")).toEqual(["group"]);
    expect(containerExitCue(tree, "leaf", "end")).toBe("Left group. ");
    // Nothing was left on a same-node edge move or an unknown id.
    expect(containerExitCue(tree, "leaf", "leaf")).toBe("");
    expect(containerExitCue(tree, "missing", "end")).toBe("");
  });

  it("counts a third distinct container instead of listing it all", () => {
    let tree = createTree({ id: "root", kind: "Row", pack: "algebra" });
    tree = insertChild(tree, "root", { id: "root-wrap", kind: "Root", pack: "algebra" });
    tree = insertChild(tree, "root-wrap", { id: "g", kind: "Group", pack: "algebra" });
    tree = insertChild(tree, "g", { id: "f", kind: "Frac", pack: "algebra" });
    tree = insertChild(tree, "f", { id: "leaf", kind: "Term", pack: "algebra", value: "x" });
    tree = insertChild(tree, "root", { id: "end", kind: "Term", pack: "algebra", value: "y" });

    expect(containerExitCue(tree, "leaf", "end")).toBe("Left fraction, group and 1 more. ");
  });

  it("never names a plain row or term as a container", () => {
    const tree = buildQuadratic();
    // lhs Row -> outer Row: a row is not a scope the reader has to remember.
    expect(containerExitCue(tree, "lhs", "quad")).toBe("");
    expect(containerExitCue(tree, "six", "plus")).toBe("");
  });
});
