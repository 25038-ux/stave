import { describe, expect, it } from "vitest";
import { createAppState, reduce } from "../src/ui/app";
import type { AppState, AppAction, AppTransition } from "../src/ui/app";
import { exportTree } from "../src/core/export";

/**
 * Pass 127 regression: the value field could blank a required positional
 * operand. Removal already refuses ("The denominator is required in a
 * fraction"), but committing an empty value stripped the operand while the
 * fraction kept both children, so the export read
 * `x^{2}-x\frac{5}{}+6=0` and validation still reported "No issues to fix":
 * a silently incomplete document with nothing for E to jump to.
 *
 * The quadratic fixture, as measured before the fix:
 *   tree = x^{2}-x\frac{5}{1}+6=0
 *   ids  = six (term), num (numerator 5), den (denominator 1), sup2 (exponent 2)
 */
function latex(state: AppState): string {
  return exportTree(state.tree).latex;
}

function act(state: AppState, action: AppAction): AppTransition {
  return reduce(state, action);
}

// `announcement` is nullable on AppTransition; every call below is asserted to
// speak, so a missing line should fail loudly rather than throw a TypeError.
function text(transition: AppTransition): string {
  if (!transition.announcement) throw new Error("expected an announcement");
  return transition.announcement.text;
}

describe("required fraction operands cannot be blanked in the value field", () => {
  it("refuses to clear the denominator and keeps the document whole", () => {
    const start = reduce(createAppState(), { type: "select", nodeId: "den" }).state;
    const out = act(start, { type: "set-value", value: "" });

    expect(latex(out.state)).toBe("x^{2}-x\\frac{5}{1}+6=0");
    expect(out.state.tree.nodes["den"].value).toBe("1");
    // A refusal is not an edit: no undo step appears out of nowhere.
    expect(out.state.history).toHaveLength(0);
    expect(text(out)).toContain("The denominator is required in a fraction");
    expect(text(out)).toContain("It is still 1");
    expect(text(out)).toContain("press Escape to select the whole fraction");
  });

  it("refuses to clear the numerator", () => {
    const start = reduce(createAppState(), { type: "select", nodeId: "num" }).state;
    const out = act(start, { type: "set-value", value: "" });

    expect(latex(out.state)).toBe("x^{2}-x\\frac{5}{1}+6=0");
    expect(out.state.history).toHaveLength(0);
    expect(text(out)).toContain("The numerator is required in a fraction");
    expect(text(out)).toContain("It is still 5");
  });

  it("treats a whitespace-only commit as an attempt to clear, not as a value", () => {
    const start = reduce(createAppState(), { type: "select", nodeId: "den" }).state;
    const out = act(start, { type: "set-value", value: "   " });

    expect(latex(out.state)).toBe("x^{2}-x\\frac{5}{1}+6=0");
    expect(out.state.history).toHaveLength(0);
    expect(text(out)).toContain("required in a fraction");
  });

  it("keeps the redo branch the author stepped back from", () => {
    let state = reduce(createAppState(), { type: "select", nodeId: "six" }).state;
    state = reduce(state, { type: "set-value", value: "7" }).state;
    state = reduce(state, { type: "undo" }).state;
    expect(state.future).toHaveLength(1);

    const refused = act(reduce(state, { type: "select", nodeId: "den" }).state, {
      type: "set-value",
      value: "",
    });
    expect(refused.state.history).toHaveLength(0);
    expect(refused.state.future).toHaveLength(1);

    const redone = act(refused.state, { type: "redo" });
    expect(latex(redone.state)).toBe("x^{2}-x\\frac{5}{1}+7=0");
    expect(text(redone)).toContain("Redone");
  });

  it("still lets ordinary values be cleared, so the guard stays narrow", () => {
    const start = reduce(createAppState(), { type: "select", nodeId: "six" }).state;
    const out = act(start, { type: "set-value", value: "" });

    expect(out.state.tree.nodes["six"].value).toBeUndefined();
    expect(out.state.history).toHaveLength(1);
    expect(text(out)).toContain("Value cleared");
    // Undo restores it, so a deliberate clear is still reversible.
    expect(latex(reduce(out.state, { type: "undo" }).state)).toBe("x^{2}-x\\frac{5}{1}+6=0");
  });

  it("still allows clearing an exponent, which is not a required slot", () => {
    // Scope decision, recorded here so it is visible rather than accidental:
    // only fraction operands carry a positional requirement today
    // (OPERAND_SLOTS in src/ui/describe.ts), so the refusal covers those two.
    const start = reduce(createAppState(), { type: "select", nodeId: "sup2" }).state;
    const out = act(start, { type: "set-value", value: "" });

    expect(out.state.tree.nodes["sup2"].value).toBeUndefined();
    expect(latex(out.state)).toBe("x^{}-x\\frac{5}{1}+6=0");
    expect(text(out)).toContain("Value cleared");
  });
});
