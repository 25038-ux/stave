/// <reference types="vite/client" />
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createAppState, reduce } from "../src/ui/app";
import type { AppState } from "../src/ui/app";
import { findNode } from "../src/core/tree";
import { focusNode } from "../src/core/cursor";
import { exportTree } from "../src/core/export";
import { commitValueField, leaveValueField } from "../src/ui/value-draft";

/**
 * Pass 199 regression: a refused commit left a phantom value in the field.
 *
 * Before this pass the commit handler only resynced the field after an *empty*
 * commit (pass 127), because an empty commit was the only refusal in the
 * catalogue. Measured with `reduce` against the quadratic fixture: select the
 * fraction, press F, type `9`, press Enter. The fraction draws its own bar and
 * reads its content from its children, so the commit is refused and the
 * document keeps no value -- but the field kept reading `9`. The field and the
 * document then disagreed about the same part: exactly the phantom draft pass
 * 22 removed from the Escape path. The next Escape silently resynced (the 9
 * vanished with no notice), and pressing F again preselected a value that was
 * never stored.
 *
 * The policy is now one sentence for both exits: after a commit the value
 * field shows exactly what the document holds. A refusal is already spoken by
 * the reducer, so the reset itself stays silent.
 */

function quadratic(): AppState {
  return createAppState({ pack: "algebra" });
}

function fracId(state: AppState): string {
  const frac = Object.values(state.tree.nodes).find((node) => node.kind === "Frac");
  expect(frac, "the demo quadratic still contains its fraction").toBeTruthy();
  return frac!.id;
}

describe("pass 199: commitValueField keeps the field and the document in step", () => {
  it("returns no change when the field already matches the document", () => {
    expect(commitValueField("6", "6")).toBeNull();
    expect(commitValueField("", "")).toBeNull();
    expect(commitValueField("", undefined)).toBeNull();
  });

  it("resets the field when a refusal left the document untouched", () => {
    expect(commitValueField("9", undefined)).toBe("");
    expect(commitValueField("9", "5")).toBe("5");
  });

  it("normalises stray whitespace to the stored value, like the Escape path", () => {
    expect(commitValueField("  9 ", "9")).toBe("9");
    // The two exits agree: leaving the field would report the same text.
    const leaving = leaveValueField("  9 ", "9", "numerator 9");
    expect(leaving).toEqual({ field: "9", discarded: false, message: null });
  });

  it("a refused fraction commit needs the reset, and the document keeps its value", () => {
    const state = quadratic();
    const fraction = fracId(state);
    const before = exportTree(state.tree);
    // F focuses the field for the selected part, so the cursor is on it.
    const selected = { ...state, cursor: focusNode(state.tree, fraction) };
    const out = reduce(selected, { type: "set-value", nodeId: fraction, value: "9" });
    // The reducer refused: nothing stored, cursor still on the fraction.
    expect(out.state.tree.nodes[fraction]?.value).toBeUndefined();
    expect(out.state.cursor.nodeId).toBe(fraction);
    expect(exportTree(out.state.tree)).toEqual(before);
    // So the commit handler is obliged to clear the field it was handed.
    const held = out.state.tree.nodes[out.state.cursor.nodeId]?.value ?? "";
    expect(commitValueField("9", held)).toBe("");
  });

  it("a refused value on a glyph container with an old value restores that old value", () => {
    const state = quadratic();
    const fraction = fracId(state);
    // A tree that arrived with a stored value can be repaired, not extended.
    const withValue = {
      ...state,
      cursor: focusNode(state.tree, fraction),
      tree: {
        ...state.tree,
        nodes: { ...state.tree.nodes, [fraction]: { ...state.tree.nodes[fraction]!, value: "5" } },
      },
    };
    const out = reduce(withValue, { type: "set-value", nodeId: fraction, value: "9" });
    expect(out.announcement?.text).toContain("It is still 5");
    expect(out.state.tree.nodes[fraction]?.value).toBe("5");
    const held = out.state.tree.nodes[out.state.cursor.nodeId]?.value ?? "";
    expect(commitValueField("9", held)).toBe("5");
  });

  it("covers the pass-127 empty-commit refusal on a required operand too", () => {
    const state = quadratic();
    const fraction = fracId(state);
    const numId = state.tree.nodes[fraction]!.children[0]!;
    const held = state.tree.nodes[numId]?.value ?? "";
    const out = reduce(state, { type: "set-value", nodeId: numId, value: "" });
    expect(out.state.tree.nodes[numId]?.value).toBe(held);
    expect(commitValueField("", out.state.tree.nodes[numId]?.value ?? "")).toBe(held);
  });

  it("leaves a successful commit's field alone", () => {
    const state = quadratic();
    const fraction = fracId(state);
    const numId = state.tree.nodes[fraction]!.children[0]!;
    const out = reduce(state, { type: "set-value", nodeId: numId, value: "7" });
    expect(out.state.tree.nodes[numId]?.value).toBe("7");
    expect(commitValueField("7", out.state.tree.nodes[numId]?.value ?? "")).toBeNull();
  });
});

describe("pass 199: the commit route uses the shared policy", () => {
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

  it("resets the field from the document after every commit, not only empty ones", () => {
    const submit = main.slice(main.indexOf('valueForm.addEventListener("submit"'));
    const body = submit.slice(0, submit.indexOf('el("insert-button")'));
    expect(body).toContain('apply({ type: "set-value", value: committed })');
    expect(body).toContain("commitValueField(committed, held)");
    // The pass-127 shape guarded the reset behind an empty commit only.
    expect(body).not.toMatch(/if \(!committed\.trim\(\)\)/);
    // The reset must run after the reducer, so it reads the committed document.
    expect(body.indexOf("commitValueField")).toBeGreaterThan(body.indexOf('type: "set-value"'));
  });

  it("still routes the field text through the reducer rather than writing the tree", () => {
    expect(main).not.toMatch(/nodes\[state\.cursor\.nodeId\]\.value\s*=/);
    expect(findNode).toBeTypeOf("function");
  });
});
