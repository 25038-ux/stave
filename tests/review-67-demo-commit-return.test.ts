// Pass 67 (demo and release readiness): the three-minute script's value-edit
// beat was not executable as written.
//
// Measured in headless Chromium against `dist/` before this change: from the
// root, N ×3 selects the numerator, **Commit value** sets it to 7, and focus
// then stays in `#value-input`. The script's next instruction was "press → to
// reach the denominator", but `shortcutForEvent` deliberately returns null for
// every arrow while a text field holds focus, so the arrow only moved the text
// caret. The presenter's next commit therefore typed 2 into the *numerator*
// (2/1), and the graph showed `y = x² - 2x + 6` while the narration promised
// "negative 3.5". Pressing Escape first returns focus to the equation, keeps the
// committed 7, and → then reaches the sibling denominator: 7/2, `x² - 3.5x + 6`,
// LaTeX `\frac{7}{2}` — the delivered beat.
//
// These tests pin the route from both ends: the key router (why the arrow needs
// the field left first), the spoken confirmation (which now names Escape), and
// the script row itself (so the docs cannot drift back to a bare arrow).
// The shared tsconfig lists only vitest globals in "types", so node:fs is
// untyped here (same pattern as tests/review-43-demo-path.test.ts).
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import { buildGraphModel } from "../src/ui/view";
import { createAppState, reduce, type AppState } from "../src/ui/app";
import { shortcutForEvent } from "../src/ui/keys";
import { readQuadraticFromTree } from "../src/ui/graph";
import { undoGuidance } from "../src/ui/value-draft";

function key(overrides: Partial<KeyboardEvent> & { key: string }): KeyboardEvent {
  return {
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    target: null,
    ...overrides,
  } as KeyboardEvent;
}

/** The demo state just after "change Selected node value to 7 and commit". */
function afterNumeratorCommit(): AppState {
  let state = createAppState();
  for (let i = 0; i < 3; i += 1) {
    state = reduce(state, { type: "scan-operand", direction: "next" }).state;
  }
  const committed = reduce(state, { type: "set-value", value: "7" });
  expect(committed.state.cursor.nodeId).toBe("num");
  return committed.state;
}

/** The speech line the first commit of the beat actually produces. */
function numeratorCommitAnnouncement(): string {
  let state = createAppState();
  for (let i = 0; i < 3; i += 1) {
    state = reduce(state, { type: "scan-operand", direction: "next" }).state;
  }
  return reduce(state, { type: "set-value", value: "7" }).announcement?.text ?? "";
}

describe("review-67 demo commit: the arrow needs the value field left first", () => {
  it("does not route ArrowRight as a structural move while the value field has focus", () => {
    // The exact field the demo uses is a text input (#value-input).
    const valueField = { tagName: "INPUT", type: "text", isContentEditable: false } as unknown as EventTarget;
    expect(shortcutForEvent(key({ key: "ArrowRight", target: valueField }))).toBeNull();
    expect(shortcutForEvent(key({ key: "ArrowDown", target: valueField }))).toBeNull();
    // Escape is the only key that gets out, and it is what the script names.
    expect(shortcutForEvent(key({ key: "Escape", target: valueField }))).toBe("escape");
    // On the equation surface the same arrow is the structural move.
    expect(shortcutForEvent(key({ key: "ArrowRight" }))).toBe("right");
  });

  it("tells the author how to leave the field, not just what U does", () => {
    const text = numeratorCommitAnnouncement();
    expect(text).toContain("Value set to 7");
    expect(text).toContain(undoGuidance());
    expect(text).toContain("Escape");
    expect(text).toContain("equation");
    // The old line named U alone, which is a literal character in the field.
    expect(text).not.toMatch(/^Press U to undo\.?$/);
  });

  it("keeps re-committing a no-op, so the beat needs the field left to move on", () => {
    // Committing 7 twice says nothing changed: a presenter who never leaves the
    // field gets this line instead of the denominator edit they intended.
    const again = reduce(afterNumeratorCommit(), { type: "set-value", value: "7" });
    expect(again.announcement?.text ?? "").toContain("Nothing was changed");
    expect(again.state.tree).toEqual(afterNumeratorCommit().tree);
  });

  it("reaches the sibling denominator once focus is back on the equation", () => {
    // Escape in the field is swallowed by main.ts (blur + refocus), so no
    // structural move is dispatched and the cursor is still on the numerator.
    // The committed 7 survives; only then does → mean the sibling node.
    let state = afterNumeratorCommit();
    expect(state.cursor.nodeId).toBe("num");
    expect(state.tree.nodes[state.cursor.nodeId].value).toBe("7");
    state = reduce(state, { type: "move", command: "right" }).state;
    expect(state.cursor.nodeId).toBe("den");

    state = reduce(state, { type: "set-value", value: "2" }).state;
    expect(readQuadraticFromTree(state.tree)).toEqual({ a: 1, b: -3.5, c: 6 });
    expect(buildGraphModel(state.tree).expression).toBe("y = x² - 3.5x + 6");
  });

  it("would have produced the wrong beat without leaving the field", () => {
    // Regression guard for the measured failure: a second commit on the still
    // selected numerator gives 2/1, not the narrated 7/2.
    let state = afterNumeratorCommit();
    state = reduce(state, { type: "set-value", value: "2" }).state;
    expect(buildGraphModel(state.tree).expression).toBe("y = x² - 2x + 6");
    expect(buildGraphModel(state.tree).expression).not.toContain("3.5");
  });
});

describe("review-67 demo docs: the script names the return route", () => {
  const demo = readFileSync(new URL("../docs/DEMO.md", import.meta.url), "utf8");
  const row = (demo.split("\n") as string[]).find((line: string) => line.startsWith("| 1:13 |")) ?? "";

  it("names Escape before the arrow that reaches the denominator", () => {
    expect(row).toBeTruthy();
    const escape = row.search(/Escape/);
    const arrow = row.search(/→|ArrowRight/);
    expect(escape).toBeGreaterThan(-1);
    expect(arrow).toBeGreaterThan(-1);
    // Order matters: the arrow only moves the cursor after the field is left.
    expect(escape).toBeLessThan(arrow);
  });

  it("still narrates the promised 3.5 coefficient and the fraction edit", () => {
    expect(row).toContain("3.5");
    expect(row).toMatch(/seven over two|7.*2/);
  });

  it("keeps the visible hint next to the value field describing the same route", () => {
    const hint = /<p id="value-hint"[\s\S]*?<\/p>/.exec(html)?.[0] ?? "";
    expect(hint).toContain("Escape");
    expect(hint.toLowerCase()).toContain("equation");
  });
});
