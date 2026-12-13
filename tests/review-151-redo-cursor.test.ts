import { describe, expect, it } from "vitest";
import { createAppState, reduce, type AppState } from "../src/ui/app";
import { buildQuadratic, findNode } from "../src/core/tree";
import { exportTree } from "../src/core/export";
import { validateDocument } from "../src/core/validate";
import { issueStops } from "../src/ui/issue-nav";
import { shortcutForEvent } from "../src/ui/keys";
import { pushEdit } from "../src/ui/history";

/**
 * Pass 151 (authoring and learning): redo must land on the node the redone
 * edit touched.
 *
 * Measured before the change, through the shipped quadratic and the pure
 * reducer: edit the numerator (5 -> 7), move term 6 earlier, insert a `+` at
 * the end of the left row, then press U three times and Y three times. The
 * redo announcements read
 *
 *   "Redone: changed term 5 to 7. term 6. depth 2, inside row. Path: row, term 6."
 *
 * The cursor was put wherever the *previous undo* had left it, because the
 * redo snapshot stored `state.cursor` at the moment U was pressed. After two
 * undos that is the pre-edit cursor of the older edit, so the author who
 * redid the value change sat on term 6 and the next value commit edited term 6
 * instead of the coefficient they had just redone.
 *
 * What is pinned here: every edit records the cursor it left behind
 * (`afterCursorId`), redo restores that cursor, U/Y keep toggling one edit,
 * hand-built snapshots without the field still redo to the old cursor, and the
 * structural warning a redone mistake raises keeps its recovery cue pointed at
 * the node the cursor is actually on.
 */

type KeyLike = { key: string; target?: null };

const KEY_ACTION = {
  u: { type: "undo" },
  y: { type: "redo" },
} as const;

function press(state: AppState, key: "u" | "y") {
  const shortcut = shortcutForEvent({ key, target: null } as KeyLike as never);
  expect(shortcut === "undo" || shortcut === "redo").toBe(true);
  return reduce(state, KEY_ACTION[key]);
}

/** The complete edit: value change, structural reorder, structural mistake. */
function authorSession(): AppState {
  let state = createAppState({ tree: buildQuadratic() });
  state = reduce(state, { type: "select", nodeId: "num" }).state;
  state = reduce(state, { type: "set-value", value: "7" }).state;
  expect(state.cursor.nodeId).toBe("num");
  state = reduce(state, { type: "select", nodeId: "six" }).state;
  state = reduce(state, { type: "reorder", direction: "earlier" }).state;
  expect(state.cursor.nodeId).toBe("six");
  state = reduce(state, { type: "select", nodeId: "lhs" }).state;
  state = reduce(state, { type: "insert", kind: "Op", value: "+" }).state;
  expect(state.cursor.nodeId).toBe("op-1");
  return state;
}

describe("review-151 redo returns the cursor to the redone edit", () => {
  it("lands on the node each redone edit touched after three undos", () => {
    let state = authorSession();
    const authored = exportTree(state.tree);
    expect(authored.latex).toBe("x^{2}+6-x\\frac{7}{1}+=0");
    expect(validateDocument(state.tree).issues.map((issue) => `${issue.code}@${issue.nodeId}`)).toEqual([
      "operator-operand@op-1",
    ]);

    for (let index = 0; index < 3; index += 1) state = press(state, "u").state;
    expect(state.history.length).toBe(0);
    expect(state.cursor.nodeId).toBe("num");
    expect(exportTree(state.tree).latex).toBe("x^{2}-x\\frac{5}{1}+6=0");

    const first = press(state, "y");
    expect(first.state.cursor.nodeId).toBe("num");
    expect(findNode(first.state.tree, "num")?.value).toBe("7");
    expect(first.announcement?.text).toContain("Redone: changed term 5 to 7.");
    // The sentence after the label describes the same node, not a neighbour.
    expect(first.announcement?.text).toContain("term 7. depth 4, inside fraction, as the numerator.");
    expect(first.announcement?.nodeId).toBe("num");

    const second = press(first.state, "y");
    expect(second.state.cursor.nodeId).toBe("six");
    expect(second.announcement?.text).toContain("Redone: moved term 6 earlier.");
    expect(second.announcement?.text).toContain("term 6. depth 2, inside row.");

    const third = press(second.state, "y");
    expect(third.state.cursor.nodeId).toBe("op-1");
    expect(third.announcement?.text).toContain("Redone: inserted operator +.");
    expect(exportTree(third.state.tree)).toEqual(authored);
  });

  it("makes the next value commit edit the coefficient that was redone", () => {
    // The harm: after reding 5 -> 7 the author pressed F and typed. Before the
    // change the cursor was still on term 6, so the quadratic silently lost a
    // constant instead of gaining a coefficient.
    let state = authorSession();
    for (let index = 0; index < 3; index += 1) state = press(state, "u").state;
    state = press(state, "y").state;
    state = reduce(state, { type: "set-value", value: "9" }).state;
    expect(findNode(state.tree, "num")?.value).toBe("9");
    expect(findNode(state.tree, "six")?.value).toBe("6");
    expect(exportTree(state.tree).latex).toBe("x^{2}-x\\frac{9}{1}+6=0");
  });

  it("keeps U and Y toggling one edit on the same node", () => {
    let state = createAppState({ tree: buildQuadratic() });
    state = reduce(state, { type: "select", nodeId: "six" }).state;
    state = reduce(state, { type: "set-value", value: "7" }).state;
    // Navigating away after the edit must not move the redo target: redo
    // describes the edit, so it returns to the node that edit changed.
    state = reduce(state, { type: "select", nodeId: "quad" }).state;
    for (let round = 0; round < 3; round += 1) {
      state = press(state, "u").state;
      expect(state.cursor.nodeId).toBe("six");
      state = press(state, "y").state;
      expect(state.cursor.nodeId).toBe("six");
      expect(findNode(state.tree, "six")?.value).toBe("7");
    }
    expect(state.future.length).toBe(0);
  });

  it("still redoes hand-built snapshots that predate the field", () => {
    const base = createAppState({ tree: buildQuadratic() });
    const withoutField = {
      ...base,
      future: pushEdit([], { tree: base.tree, cursorId: "six", label: "an older edit" }),
    };
    const redone = press(withoutField, "y");
    expect(redone.state.cursor.nodeId).toBe("six");
    expect(redone.announcement?.text).toContain("Redone: an older edit.");
  });

  it("keeps the recovery cue of a redone structural mistake on the redone node", () => {
    let state = authorSession();
    state = press(state, "u").state;
    const redone = press(state, "y");
    expect(redone.state.cursor.nodeId).toBe("op-1");
    expect(redone.announcement?.text).toContain("Validation changed: 1 new warning.");
    expect(redone.announcement?.text).toContain("insert the missing side beside it");
    // E can jump straight to the operator the redo restored, so the cue is
    // actionable rather than a memory test.
    const stops = issueStops(redone.state.tree, validateDocument(redone.state.tree));
    expect(stops.map((stop) => stop.nodeId)).toEqual(["op-1"]);
    const repaired = reduce(redone.state, { type: "insert", kind: "Term", value: "6" });
    expect(findNode(repaired.state.tree, "op-1")?.children.length).toBe(0);
    expect(validateDocument(repaired.state.tree).issues).toEqual([]);
  });
});
