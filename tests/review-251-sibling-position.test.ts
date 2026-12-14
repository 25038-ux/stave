import { describe, expect, it } from "vitest";
import type { AppAction, AppState } from "../src/ui/app";
import { createAppState, reduce } from "../src/ui/app";
import type { StaveTree } from "../src/core/types";
import { buildChemistryExample, buildQuadratic, createTree, insertChild } from "../src/core/tree";
import { siblingPositionCue } from "../src/core/boundary";

/**
 * Pass 251 (feature discovery, reviewed hypothesis F164-1).
 *
 * F164-1 asked for a high-contrast turn-direction arrow overlay. Its packet
 * (/evidence/packet-164.json) is metadata/abstract only, its source is outdoor
 * wayfinding sonification (https://doi.org/10.1016/j.ijhcs.2023.103057), and no
 * user was tested, so the overlay and its "20% faster across 30 trials" success
 * criterion are not shipped. The transferable part is that a listener never
 * learns *where the current branch sits among its siblings*: moving Right
 * through the five operands of `x² − 5x + 6` spoke
 * "term x. depth 2, inside row. Path: row, term x." for every stop, with no
 * ordinal. A solver counting presses from the last remembered landmark has to
 * reconstruct it from memory.
 *
 * These tests pin the clause and, as importantly, its restraint: two-branch
 * parents, vertical moves, jumps and edge no-ops stay silent. Wording is an
 * engineering default; no comprehension study of it was run.
 */

function press(state: AppState, action: AppAction): { state: AppState; text: string } {
  const transition = reduce(state, action);
  return { state: transition.state, text: transition.announcement?.text ?? "" };
}

const move = (command: "left" | "right" | "up" | "down"): AppAction => ({ type: "move", command });

describe("review 251: siblingPositionCue", () => {
  it("names the destination's ordinal in a five-operand row", () => {
    const tree = buildQuadratic();
    // lhs Row: lhsTerm, minus, x, plus, six.
    expect(siblingPositionCue(tree, "lhsTerm", "minus")).toBe("Sibling 2 of 5. ");
    expect(siblingPositionCue(tree, "x", "plus")).toBe("Sibling 4 of 5. ");
    expect(siblingPositionCue(tree, "six", "lhsTerm")).toBe("Sibling 1 of 5. ");
  });

  it("stays silent for a two-branch parent, where direction already decides", () => {
    const tree = buildQuadratic();
    // frac -> {num, den}
    expect(siblingPositionCue(tree, "num", "den")).toBe("");
  });

  it("stays silent for vertical moves, unknown ids and no-ops", () => {
    const tree = buildQuadratic();
    expect(siblingPositionCue(tree, "lhs", "lhsTerm")).toBe("");
    expect(siblingPositionCue(tree, "lhsTerm", "lhs")).toBe("");
    expect(siblingPositionCue(tree, "lhs", "quad")).toBe("");
    expect(siblingPositionCue(tree, "minus", "minus")).toBe("");
    expect(siblingPositionCue(tree, "lhsTerm", "missing")).toBe("");
    expect(siblingPositionCue(tree, "missing", "minus")).toBe("");
    expect(siblingPositionCue(tree, "quad", "lhs")).toBe("");
  });

  it("counts the root's children and a chemistry species row the same way", () => {
    const quad = buildQuadratic();
    // Root has lhs, eq, zero.
    expect(siblingPositionCue(quad, "lhs", "eq")).toBe("Sibling 2 of 3. ");
    // chem row: the two species, the plus, the arrow and the two water terms.
    const chem = buildChemistryExample();
    expect(siblingPositionCue(chem, "chem-h2", "chem-plus")).toBe("Sibling 2 of 6. ");
    expect(siblingPositionCue(chem, "chem-plus", "chem-arrow")).toBe("Sibling 4 of 6. ");
  });
});

describe("review 251: move announcements carry the ordinal", () => {
  it("prefixes the node sentence on a real Right press", () => {
    const tree = buildQuadratic();
    let state = createAppState({ tree, cursorId: "lhsTerm" });
    const first = press(state, move("right"));
    expect(first.text.startsWith("Sibling 2 of 5. ")).toBe(true);
    expect(first.text).toContain("operator -");
    state = first.state;
    const second = press(state, move("right"));
    expect(second.text.startsWith("Sibling 3 of 5. ")).toBe(true);
    const back = press(second.state, move("left"));
    expect(back.text.startsWith("Sibling 2 of 5. ")).toBe(true);
  });

  it("keeps the edge no-op message and adds no ordinal", () => {
    const tree = buildQuadratic();
    let state = createAppState({ tree, cursorId: "six" });
    const edge = press(state, move("right"));
    expect(edge.text).toContain("Already at the edge of this level.");
    expect(edge.text).not.toContain("Sibling ");
  });

  it("does not cue climbing or descending", () => {
    const tree = buildQuadratic();
    const up = press(createAppState({ tree, cursorId: "minus" }), move("up"));
    expect(up.text).not.toContain("Sibling ");
    const down = press(createAppState({ tree, cursorId: "lhs" }), move("down"));
    expect(down.text).not.toContain("Sibling ");
  });

  it("does not cue a jump, which is not a walk", () => {
    const tree = buildQuadratic();
    const jumped = press(createAppState({ tree, cursorId: "lhsTerm" }), {
      type: "select",
      nodeId: "six",
    });
    expect(jumped.text).not.toContain("Sibling ");
  });

  it("stays silent on a two-branch parent driven through the reducer", () => {
    const tree = buildQuadratic();
    const across = press(createAppState({ tree, cursorId: "num" }), move("right"));
    expect(across.text).not.toContain("Sibling ");
  });

  it("keeps the whole announcement short enough to follow", () => {
    const tree = buildQuadratic();
    const state = createAppState({ tree, cursorId: "lhsTerm" });
    const text = press(state, move("right")).text;
    expect(text.length).toBeLessThan(120);
    // The ordinal precedes the node sentence rather than trailing it.
    expect(text.indexOf("Sibling ")).toBe(0);
  });
});

describe("review 251: ordinal on a wide hand-built row", () => {
  it("is exact at the two ends of a long row", () => {
    let tree: StaveTree = createTree({ id: "r", kind: "Row", pack: "algebra" });
    const ids = ["a", "b", "c", "d", "e", "f"];
    for (const id of ids) {
      tree = insertChild(tree, "r", { id, kind: "Term", pack: "algebra", value: id });
    }
    expect(siblingPositionCue(tree, "a", "f")).toBe("Sibling 6 of 6. ");
    expect(siblingPositionCue(tree, "f", "a")).toBe("Sibling 1 of 6. ");
  });
});
