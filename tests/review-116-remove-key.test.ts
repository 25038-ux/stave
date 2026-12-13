/**
 * Pass 116: Delete (and Backspace) removes the selected part from the equation
 * surface, so deletion is a key instead of a 17-Tab walk to the Remove button.
 *
 * Measured before this change in headless Chromium against the built `dist/`:
 * driving the shipped demo by keyboard only, 17 Tab presses from the start of
 * `#expression` were needed before `#remove-button` took focus, while Delete and
 * Backspace on a selected node did nothing at all (no shortcut in
 * `src/ui/keys.ts`; removal existed only through the pointer button). A keyboard
 * author therefore had to leave the equation to author it.
 *
 * The static assertions below pin the routing, the text-field exemption, the
 * surface-only guard and the shared reducer path. The browser measurement is
 * recorded in `decision.txt`; no screen reader was involved, so this is not
 * claimed as assistive-technology evidence.
 */
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import mainSource from "../src/main.ts?raw";
import { findNode } from "../src/core/tree";
import { shortcutForEvent, isTextEntryTarget } from "../src/ui/keys";
import { createAppState, reduce } from "../src/ui/app";
import { helpRows } from "../src/ui/describe";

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

describe("review-116: Delete removes the selected part", () => {
  it("routes Delete and Backspace to remove-part", () => {
    expect(shortcutForEvent(key({ key: "Delete" }))).toBe("remove-part");
    // The Mac keyboard's Delete key reports Backspace, so both must work.
    expect(shortcutForEvent(key({ key: "Backspace" }))).toBe("remove-part");
  });

  it("leaves Backspace to a text field so a value can still be corrected", () => {
    const input = { tagName: "INPUT", isContentEditable: false } as unknown as EventTarget;
    expect(isTextEntryTarget(input)).toBe(true);
    expect(shortcutForEvent(key({ key: "Backspace", target: input }))).toBeNull();
    expect(shortcutForEvent(key({ key: "Delete", target: input }))).toBeNull();
    const textarea = { tagName: "TEXTAREA", isContentEditable: false } as unknown as EventTarget;
    expect(shortcutForEvent(key({ key: "Backspace", target: textarea }))).toBeNull();
  });

  it("leaves browser and OS chords alone", () => {
    expect(shortcutForEvent(key({ key: "Delete", ctrlKey: true }))).toBeNull();
    expect(shortcutForEvent(key({ key: "Delete", metaKey: true }))).toBeNull();
    expect(shortcutForEvent(key({ key: "Backspace", altKey: true }))).toBeNull();
  });

  it("removes a nested part through the same reducer as the button", () => {
    // The demo's fraction sits inside term x: removing it must leave the rest.
    const state = createAppState({ cursorId: "frac" });
    const result = reduce(state, { type: "remove" });
    expect(findNode(result.state.tree, "frac")).toBeUndefined();
    expect(findNode(result.state.tree, "x")?.value).toBe("x");
    expect(result.announcement?.hapticClass).toBeNull();
    expect(result.state.history).toHaveLength(1);
    // The cursor follows the removal to the parent, never dangling.
    expect(result.state.cursor.nodeId).toBe("x");
  });

  it("refuses the root and a required operand without changing the document", () => {
    const root = createAppState({ cursorId: "quad" });
    const rootResult = reduce(root, { type: "remove" });
    expect(rootResult.state.tree).toBe(root.tree);
    expect(rootResult.announcement?.hapticClass).toBe("error");
    expect(rootResult.announcement?.text).toContain("The root row cannot be removed.");
    // The refusal is action-shaped: it names the recovery, not just the error.
    expect(rootResult.announcement?.text).toContain("Select a child node");

    const numerator = createAppState({ cursorId: "num" });
    const numResult = reduce(numerator, { type: "remove" });
    expect(numResult.state.tree).toBe(numerator.tree);
    expect(numResult.announcement?.text).toContain("The numerator is required in a fraction.");
  });

  it("undo restores exactly what Delete removed", () => {
    const state = createAppState({ cursorId: "frac" });
    const removed = reduce(state, { type: "remove" }).state;
    const undone = reduce(removed, { type: "undo" });
    expect(findNode(undone.state.tree, "frac")).toBeDefined();
    expect(findNode(undone.state.tree, "num")?.value).toBe("5");
    expect(undone.state.cursor.nodeId).toBe("frac");
  });

  it("guards the key to the equation surface in the keydown router", () => {
    const start = mainSource.indexOf('case "remove-part"');
    expect(start, "main.ts must handle remove-part").toBeGreaterThan(-1);
    const rest = mainSource.slice(start + 1);
    const body = rest.slice(0, rest.indexOf('      case "'));
    expect(body).toContain('apply({ type: "remove" })');

    const guard = mainSource.indexOf('if (shortcut === "remove-part" && !inExpression) return;');
    expect(guard, "the destructive key must be refused outside #expression").toBeGreaterThan(-1);
    // The guard has to sit in the same listener, after the surface test and
    // before the router is called, or preventDefault could still fire.
    expect(mainSource.indexOf('const inExpression = Boolean(target?.closest("#expression"))'))
      .toBeGreaterThan(-1);
    expect(guard).toBeLessThan(mainSource.indexOf("    handleShortcut(shortcut);"));
  });

  it("documents the key in help and on the surface", () => {
    const row = helpRows().find((entry) => entry.keys.startsWith("Delete"));
    expect(row, "keyboard help must list Delete").toBeTruthy();
    expect(row?.keys).toContain("Backspace");
    expect(row?.action).toContain("Remove the selected part");
    expect(row?.action).toContain("U undoes it");
    expect(row?.action).toContain("only while focus is on the equation surface");
    expect(html).toContain('<span class="key-legend-item"><kbd>Del</kbd> remove part</span>');
  });
});
