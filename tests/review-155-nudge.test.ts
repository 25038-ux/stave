import { describe, expect, it } from "vitest";
import { createAppState, reduce } from "../src/ui/app";
import { buildQuadratic, findNode } from "../src/core/tree";
import { shortcutForEvent } from "../src/ui/keys";
import { nudgeDirectionFor, nudgeValue } from "../src/ui/nudge";

/**
 * Pass 155 (authoring and learning): = and - step the selected number by one.
 *
 * Measured before the change, on the shipped quadratic: hearing "what happens
 * as a grows?" for term x meant F, type 6, Enter, Escape and G — six actions
 * per trial. The step keys cut that to one key per trial, and route through the
 * same set-value reducer as the field, so the announcement, the undo entry and
 * the graph update are the ones a typed value already gets.
 *
 * What is pinned here: the key mapping (including the shifted spellings and
 * every key that must stay unmapped), the pure arithmetic on the values the app
 * actually stores, the refusals that keep a key press from inventing a number,
 * and one end-to-end authoring pass through the reducer with U taking it back.
 */

type KeyLike = { key: string; target?: null };

describe("review-155 nudge keys", () => {
  it("maps = and + up, - and _ down, and nothing else", () => {
    expect(nudgeDirectionFor("=")).toBe(1);
    expect(nudgeDirectionFor("+")).toBe(1);
    expect(nudgeDirectionFor("-")).toBe(-1);
    expect(nudgeDirectionFor("_")).toBe(-1);
    for (const key of ["0", "1", "a", "f", "*", "/", "Backspace", " ", ""]) {
      expect(nudgeDirectionFor(key)).toBe(null);
    }
  });

  it("reaches those keys through the shipped key map", () => {
    const shortcut = (key: string) =>
      shortcutForEvent({ key, target: null } as KeyLike as never);
    expect(shortcut("=")).toBe("nudge-up");
    expect(shortcut("+")).toBe("nudge-up");
    expect(shortcut("-")).toBe("nudge-down");
    expect(shortcut("_")).toBe("nudge-down");
    // Neighbours on the same row keep their own meaning.
    expect(shortcut(",")).toBe("move-earlier");
    expect(shortcut(".")).toBe("move-later");
    expect(shortcut("Delete")).toBe("remove-part");
  });

  it("keeps the chords that browsers and screen readers own out of the map", () => {
    // Shift/Ctrl/Meta variants are not nudge keys; the router only sees the
    // plain keydown, and these combinations stay with the OS.
    for (const key of ["=", "-", "+", "_"]) {
      expect(shortcutForEvent({ key, ctrlKey: true, target: null } as KeyLike as never)).toBe(null);
      expect(shortcutForEvent({ key, metaKey: true, target: null } as KeyLike as never)).toBe(null);
    }
  });
});

describe("review-155 nudgeValue", () => {
  it("steps whole numbers, decimals and negatives by exactly one", () => {
    const step = (raw: string, direction: 1 | -1) => {
      const result = nudgeValue(raw, direction);
      expect(result.ok).toBe(true);
      return result.ok ? result.value : "";
    };
    expect(step("2", 1)).toBe("3");
    expect(step("2", -1)).toBe("1");
    expect(step("0", 1)).toBe("1");
    expect(step("0", -1)).toBe("-1");
    expect(step("-3", 1)).toBe("-2");
    expect(step("-1", 1)).toBe("0");
    expect(step("2.5", 1)).toBe("3.5");
    expect(step("0.1", 1)).toBe("1.1");
    expect(step("-0.5", 1)).toBe("0.5");
    expect(step(".5", 1)).toBe("1.5");
    expect(step("5.", 1)).toBe("6"); // a trailing dot is not a decimal place
  });

  it("keeps a typed sign and unit tail but never invents one", () => {
    const step = (raw: string, direction: 1 | -1) => {
      const result = nudgeValue(raw, direction);
      return result.ok ? result.value : `refused:${result.reason}`;
    };
    expect(step("+2", 1)).toBe("+3");
    expect(step("5 kg", 1)).toBe("6 kg");
    expect(step("2 x", -1)).toBe("1 x");
    expect(step("\u22125", 1)).toBe("-4"); // unicode minus, as the export writes it
    expect(step("+0", -1)).toBe("-1");
  });

  it("refuses anything that is not one number instead of guessing", () => {
    const refusal = (raw: string | undefined | null) => {
      const result = nudgeValue(raw, 1);
      expect(result.ok).toBe(false);
      return result.ok ? "stepped" : result.reason;
    };
    expect(refusal(undefined)).toBe("empty");
    expect(refusal(null)).toBe("empty");
    expect(refusal("")).toBe("empty");
    expect(refusal("   ")).toBe("empty");
    expect(refusal("x")).toBe("not-a-single-number");
    expect(refusal("1/2")).toBe("not-a-single-number");
    expect(refusal("5 m2")).toBe("not-a-single-number");
    expect(refusal("1e3")).toBe("not-a-single-number");
    expect(refusal("--2")).toBe("not-a-single-number");
    expect(refusal("2+3")).toBe("not-a-single-number");
    expect(refusal("0.000000000000000000001")).toBe("too-many-decimals");
    expect(refusal(String(Number.MAX_SAFE_INTEGER))).toBe("too-large");
  });

  it("normalises -0 so a step never speaks a signed zero", () => {
    const result = nudgeValue("-0", 1);
    expect(result.ok && result.value).toBe("1");
    const back = nudgeValue("-1", 1);
    expect(back.ok && back.value).toBe("0");
    expect(back.ok && back.value.includes("-")).toBe(false);
  });
});

describe("review-155 stepping stays a normal, undoable edit", () => {
  it("announces the new coefficient and lets U take it back", () => {
    let state = createAppState({ tree: buildQuadratic() });
    state = reduce(state, { type: "select", nodeId: "num" }).state;
    const before = findNode(state.tree, "num")?.value;
    expect(before).toBe("5");

    const stepped = nudgeValue(findNode(state.tree, "num")?.value, 1);
    expect(stepped.ok).toBe(true);
    if (!stepped.ok) return;
    const afterNudge = reduce(state, { type: "set-value", value: stepped.value });
    expect(findNode(afterNudge.state.tree, "num")?.value).toBe("6");
    // Same voice as a typed edit: the value change names both numbers.
    expect(afterNudge.announcement?.text).toContain("6");
    expect(afterNudge.announcement?.nodeId).toBe("num");
    expect(afterNudge.state.history.length).toBe(1);

    const undone = reduce(afterNudge.state, { type: "undo" });
    expect(findNode(undone.state.tree, "num")?.value).toBe("5");
    expect(undone.state.cursor.nodeId).toBe("num");
  });

  it("steps the same node repeatedly without moving the cursor", () => {
    let state = createAppState({ tree: buildQuadratic() });
    state = reduce(state, { type: "select", nodeId: "num" }).state;
    for (const direction of [1, 1, -1, -1, -1] as const) {
      const stepped = nudgeValue(findNode(state.tree, "num")?.value, direction);
      expect(stepped.ok).toBe(true);
      if (!stepped.ok) return;
      state = reduce(state, { type: "set-value", value: stepped.value }).state;
    }
    expect(findNode(state.tree, "num")?.value).toBe("4");
    expect(state.cursor.nodeId).toBe("num");
    expect(state.history.length).toBe(5);
  });
});
