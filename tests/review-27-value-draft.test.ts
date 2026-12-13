/// <reference types="vite/client" />
/**
 * Pass 22: the value field kept a phantom draft after the author left it.
 *
 * Measured in headless Chromium against the built app before this change:
 * focus `#value-input`, type `9`, Enter (commit), then `u` hoping for undo. `u`
 * is a character in a text field, so the field read `9u` while the document held
 * `9`; Escape returned to the equation without resetting the field, and a later
 * Enter on that field committed `9u` — a value the author never chose.
 *
 * The fix has two halves, both pinned here:
 *  1. `leaveValueField` is the DOM-free policy: after leaving, the field shows
 *     the document value, and a real discard is described in words because a
 *     keyboard user cannot see the field to notice the silent reset.
 *  2. the value commit now says how to undo it, without naming a key that only
 *     works once focus is back on the equation.
 */
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import { buildQuadratic, findNode } from "../src/core/tree";
import { createAppState, reduce } from "../src/ui/app";
import { helpRows } from "../src/ui/describe";
import { leaveValueField, undoGuidance } from "../src/ui/value-draft";

describe("review-27 value draft: leaving the field resyncs to the document", () => {
  it("keeps the held value when the draft matches it", () => {
    expect(leaveValueField("9", "9", "row 9")).toEqual({
      field: "9",
      discarded: false,
      message: null,
    });
  });

  it("treats stray whitespace as the same edit and resyncs silently", () => {
    expect(leaveValueField("  9 ", "9", "row 9")).toEqual({
      field: "9",
      discarded: false,
      message: null,
    });
  });

  it("discards uncommitted text and says what the document still holds", () => {
    const leaving = leaveValueField("9u", "9", "row 9");
    expect(leaving.field).toBe("9");
    expect(leaving.discarded).toBe(true);
    expect(leaving.message).toBe("Uncommitted value discarded. row 9 is still 9.");
  });

  it("distinguishes a node that has no value at all", () => {
    const leaving = leaveValueField("12", undefined, "term x");
    expect(leaving.field).toBe("");
    expect(leaving.message).toBe("Uncommitted value discarded. term x still has no value.");
  });

  it("asks for a commit when the field was emptied but the node still has a value", () => {
    const leaving = leaveValueField("", "5", "coefficient 5");
    expect(leaving.field).toBe("5");
    expect(leaving.discarded).toBe(true);
    expect(leaving.message).toContain("coefficient 5 is still 5");
  });

  it("says nothing when both the draft and the node are empty", () => {
    const leaving = leaveValueField("", undefined, "term x");
    expect(leaving).toEqual({ field: "", discarded: false, message: null });
  });

  it("never returns a field value the document does not hold", () => {
    const committed = "x^2";
    for (const draft of ["", " ", "x^", "x^2^3", "x^2 ", "\n", "0"]) {
      expect(leaveValueField(draft, committed, "term x^2").field).toBe(committed);
    }
  });

  it("keeps a long uncommitted draft out of the document and out of the message body", () => {
    const draft = `9${"u".repeat(400)}`;
    const leaving = leaveValueField(draft, "9", "row 9");
    expect(leaving.field).toBe("9");
    expect(leaving.message).not.toContain("uuu");
    expect(leaving.message?.length ?? 0).toBeLessThan(80);
  });
});

describe("review-27 value draft: the commit announcement names a key that works", () => {
  const selectValue = () => {
    const state = createAppState();
    const node = findNode(state.tree, "x");
    if (!node) throw new Error("fixture node x missing");
    return node;
  };

  it("adds undo guidance to a value commit", () => {
    const node = selectValue();
    const result = reduce(createAppState(), {
      type: "set-value",
      nodeId: node.id,
      value: "7",
    });
    expect(result.announcement?.text).toContain("Value set to 7.");
    expect(result.announcement?.text).toContain(undoGuidance());
    expect(result.state.history.length).toBe(1);
  });

  it("adds the same guidance when a value is cleared", () => {
    const node = selectValue();
    const result = reduce(createAppState(), {
      type: "set-value",
      nodeId: node.id,
      value: "   ",
    });
    expect(result.announcement?.text).toContain("Value cleared.");
    expect(result.announcement?.text).toContain("to undo");
  });

  it("names both the route back to the equation and the undo key", () => {
    // `shortcutForEvent` deliberately ignores single letters in a text field, so
    // the guidance must not say a bare "Press U" with no condition. Pass 67: a
    // commit leaves focus in the field, so naming the condition ("on the
    // equation") was not enough - it now names Escape as the route there, and
    // still names U, not Escape, as the undo key.
    const guidance = undoGuidance();
    expect(guidance).toContain("equation");
    expect(guidance).toContain("Escape");
    expect(guidance).toMatch(/\bthen U to undo\b/);
    // Escape returns focus; it must never be described as the undo itself.
    expect(guidance.toLowerCase()).not.toContain("escape to undo");
  });

  it("undo after a commit returns the node to its earlier value", () => {
    const node = selectValue();
    const before = buildQuadratic();
    const committed = reduce(createAppState(), {
      type: "set-value",
      nodeId: node.id,
      value: "7",
    });
    expect(findNode(committed.state.tree, node.id)?.value).toBe("7");
    const undone = reduce(committed.state, { type: "undo" });
    expect(findNode(undone.state.tree, node.id)?.value).toBe(findNode(before, node.id)?.value);
  });
});

describe("review-27 value draft: the shipped help text describes the real behaviour", () => {
  it("documents the discard rule next to the value field", () => {
    const hint = /<p id="value-hint"[\s\S]*?<\/p>/.exec(html)?.[0] ?? "";
    expect(hint).toContain("Escape");
    expect(hint.toLowerCase()).toContain("discard");
    expect(hint).toContain("commit");
  });

  it("documents Escape's field behaviour in the help table", () => {
    const escape = helpRows().find((row) => row.keys === "Escape");
    expect(escape?.action).toContain("discard");
  });
});
