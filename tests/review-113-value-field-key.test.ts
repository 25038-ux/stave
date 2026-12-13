/**
 * Pass 113: F moves focus into the value field for the selected part.
 *
 * Measured before this change in headless Chromium against the built `dist/`:
 * the value editor is the only surface that can change a value, and it sits
 * after the whole expression in the tab order. Driving the shipped demo from
 * the root, Tab moved through all 13 document positions and only the 13th press
 * landed on `#value-input`; from the fraction numerator the demo's 1:13 beat
 * edits, it took 6 further presses, and Shift+Tab from the root never reached
 * the field at all (30 presses, still inside the surface). A keyboard author
 * therefore paid a walk to the end of the document for every value edit.
 *
 * The static assertions below pin the key route, the spoken prompt and the
 * wiring. The browser measurement is recorded in `decision.txt`; no screen
 * reader is involved, so this is not claimed as assistive-technology evidence.
 */
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import mainSource from "../src/main.ts?raw";
import { buildQuadratic } from "../src/core/tree";
import { focusNode } from "../src/core/cursor";
import { shortcutForEvent, isTextEntryTarget } from "../src/ui/keys";
import { helpRows, valueEditorPrompt } from "../src/ui/describe";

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

describe("review-113: F is a one-key route to the value field", () => {
  it("routes f and F to edit-value, upper and lower case", () => {
    expect(shortcutForEvent(key({ key: "f" }))).toBe("edit-value");
    expect(shortcutForEvent(key({ key: "F" }))).toBe("edit-value");
    expect(shortcutForEvent(key({ key: "F", shiftKey: true }))).toBe("edit-value");
  });

  it("stays out of text fields so a typed f is still a value", () => {
    const input = { tagName: "INPUT", isContentEditable: false } as unknown as EventTarget;
    expect(isTextEntryTarget(input)).toBe(true);
    expect(shortcutForEvent(key({ key: "f", target: input }))).toBeNull();
  });

  it("leaves Ctrl+F and Cmd+F to the browser", () => {
    expect(shortcutForEvent(key({ key: "f", ctrlKey: true }))).toBeNull();
    expect(shortcutForEvent(key({ key: "f", metaKey: true }))).toBeNull();
  });

  it("names the part, its current value and both exit keys", () => {
    const tree = buildQuadratic();
    const line = valueEditorPrompt(tree, focusNode(tree, "num"));
    // The demo numerator is a term 5 inside the fraction: the prompt uses the
    // positional label the speech channel and the alt-text export share.
    expect(line).toMatch(/^numerator term 5\./);
    expect(line).toContain("Current value 5.");
    expect(line).toContain("Enter to commit");
    expect(line).toContain("Escape");
  });

  it("says plainly when the selected part holds no value", () => {
    const tree = buildQuadratic();
    const line = valueEditorPrompt(tree, focusNode(tree, "frac"));
    expect(line).toMatch(/^fraction\./);
    expect(line).toContain("This part has no value yet.");
    expect(line).not.toContain("Current value");
  });

  it("still answers when the cursor names a node that is gone", () => {
    const tree = buildQuadratic();
    const cursor = { ...focusNode(tree, "num"), nodeId: "missing" };
    expect(valueEditorPrompt(tree, cursor)).toBe("Value editor. No part is selected.");
  });

  it("documents the key in the help table", () => {
    const row = helpRows().find((entry) => entry.keys === "F");
    expect(row, "keyboard help must list F").toBeTruthy();
    expect(row?.action).toContain("Selected node value field");
    expect(row?.action).toContain("Escape");
  });

  it("advertises the key on the surface and in the field hint", () => {
    expect(html).toContain('<span class="key-legend-item"><kbd>F</kbd> edit value</span>');
    expect(html).toMatch(/F on the equation moves focus here/);
  });

  it("wires the handler to focus and preselect the field, one line for eyes and ears", () => {
    const start = mainSource.indexOf('case "edit-value"');
    expect(start, "main.ts must handle edit-value").toBeGreaterThan(-1);
    const rest = mainSource.slice(start + 1);
    const body = rest.slice(0, rest.indexOf('      case "'));
    expect(body).toContain("valueInput.focus({ preventScroll: true })");
    expect(body).toContain("valueInput.select()");
    expect(body).toContain("valueEditorPrompt(state.tree, state.cursor)");
    // Status line and speech line must carry the same sentence, so the mirror
    // and the visible readout cannot disagree about which part is being edited.
    expect(body).toContain("status.textContent = prompt");
    expect(body).toContain("announce(prompt)");
  });
});
