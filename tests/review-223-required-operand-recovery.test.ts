import { describe, expect, it } from "vitest";
import { createAppState, reduce } from "../src/ui/app";
import type { AppState, AppAction, AppTransition } from "../src/ui/app";
import { exportTree } from "../src/core/export";

/**
 * Pass 223 regression: the refusal that protects a required fraction operand
 * told the author how to get out ("press Escape to select the whole fraction,
 * then remove that") but the cue did not survive the first Escape, so the
 * documented recovery route was not followable by ear.
 *
 * Measured against the built bundle before the fix, denominator 1 selected,
 * Remove pressed: refusal line spoken, first Escape moved the cursor to the
 * fraction while `#status` was overwritten with the generic depth reminder, and
 * nothing ever said the fraction was now selected.
 *
 * These tests pin the parts of the route that live outside the DOM: the refusal
 * keeps the document whole and names the escape hatch, and the left-field cue
 * (spoken by `main.ts` when Escape leaves a field or control) names the very
 * next key. The browser half of the route is checked by hand against `dist/`.
 */
function latex(state: AppState): string {
  return exportTree(state.tree).latex;
}

function act(state: AppState, action: AppAction): AppTransition {
  return reduce(state, action);
}

function text(transition: AppTransition): string {
  if (!transition.announcement) throw new Error("expected an announcement");
  return transition.announcement.text;
}

const WHOLE = "press Escape to select the whole fraction";

describe("pass 223: a refused required operand names a recovery route that survives Escape", () => {
  it("refuses to remove the numerator and points at the whole fraction", () => {
    const start = reduce(createAppState(), { type: "select", nodeId: "num" }).state;
    const out = act(start, { type: "remove" });

    expect(latex(out.state)).toBe("x^{2}-x\\frac{5}{1}+6=0");
    expect(out.state.history).toHaveLength(0);
    expect(out.state.cursor.nodeId).toBe("num");
    expect(text(out)).toContain("The numerator is required in a fraction");
    expect(text(out)).toContain("Nothing was removed.");
    expect(text(out)).toContain(WHOLE);
  });

  it("refuses to blank the numerator in the value field and points at the whole fraction", () => {
    const start = reduce(createAppState(), { type: "select", nodeId: "num" }).state;
    const out = act(start, { type: "set-value", value: "" });

    expect(latex(out.state)).toBe("x^{2}-x\\frac{5}{1}+6=0");
    expect(out.state.tree.nodes["num"].value).toBe("5");
    expect(out.state.history).toHaveLength(0);
    expect(text(out)).toContain("It is still 5");
    expect(text(out)).toContain("Type a new value.");
    expect(text(out)).toContain(WHOLE);
  });

  it("keeps the route open: the fraction itself can still be removed after a refusal", () => {
    let state = reduce(createAppState(), { type: "select", nodeId: "den" }).state;
    state = reduce(state, { type: "remove" }).state;
    expect(state.tree.nodes["frac"]).toBeDefined();

    // What one Escape from the refused operand does in the browser: select the
    // fraction. Removing it must be allowed, so the cue's second half is real.
    state = reduce(state, { type: "select", nodeId: "frac" }).state;
    const removed = act(state, { type: "remove" });
    expect(removed.state.tree.nodes["frac"]).toBeUndefined();
    expect(removed.state.history.length).toBe(1);
    expect(text(removed)).toContain("Press U to undo");
  });

  it("undoes the removal the author was steered into", () => {
    let state = reduce(createAppState(), { type: "select", nodeId: "frac" }).state;
    state = reduce(state, { type: "remove" }).state;
    expect(latex(state)).not.toContain("\\frac");

    const undone = act(state, { type: "undo" });
    expect(latex(undone.state)).toBe("x^{2}-x\\frac{5}{1}+6=0");
    expect(undone.state.future).toHaveLength(1);
  });

  it("a refusal does not spend the redo branch the author stepped back from", () => {
    let state = reduce(createAppState(), { type: "select", nodeId: "six" }).state;
    state = reduce(state, { type: "set-value", value: "7" }).state;
    state = reduce(state, { type: "undo" }).state;
    expect(state.future).toHaveLength(1);

    const refused = act(reduce(state, { type: "select", nodeId: "num" }).state, {
      type: "remove",
    });
    expect(refused.state.history).toHaveLength(0);
    expect(refused.state.future).toHaveLength(1);
    expect(text(refused)).toContain(WHOLE);

    const redone = act(refused.state, { type: "redo" });
    expect(latex(redone.state)).toBe("x^{2}-x\\frac{5}{1}+7=0");
  });
});
