import { describe, expect, it } from "vitest";
import mainSource from "../src/main.ts?raw";
import html from "../index.html?raw";
import { isTabStop, modalTabTarget } from "../src/ui/focus-return";

/**
 * Review 190 — Tab inside a modal must move between that modal's own controls.
 *
 * Measured in the shipped Chromium build before this pass, the browser's Tab
 * cycle for an open <dialog> ran body -> <dialog> -> first control after the
 * last control. From the symbol picker's query field, one Tab landed on `body`
 * (no focus ring) and the next letters were dropped because no field held
 * focus; the second Tab landed on the dialog element and only the third reached
 * Close. The help dialog measured the same two invisible stops after its filter
 * field (help-filter, body, help-dialog, help-close). With the cycle wrapped
 * over each dialog's own tab stops, the picker measured close, field, close,
 * field and the find dialog measured field, result row, close, field.
 *
 * These tests pin the decision rule and the wiring; the browser measurement is
 * recorded in decision.txt because jsdom has no tab-focus cycle of its own.
 */

describe("review-190: modal Tab cycle decision", () => {
  it("passes an interior move through to the browser", () => {
    // Three stops, focus on the middle one: the browser's own move is correct.
    expect(modalTabTarget({ count: 3, current: 1, shift: false })).toBeNull();
    expect(modalTabTarget({ count: 3, current: 1, shift: true })).toBeNull();
    // A two-stop dialog wraps from its last stop and back from its first.
    expect(modalTabTarget({ count: 2, current: 0, shift: false })).toBeNull();
    expect(modalTabTarget({ count: 2, current: 1, shift: false })).toBe(0);
    expect(modalTabTarget({ count: 2, current: 0, shift: true })).toBe(1);
  });

  it("wraps forward from the last stop and backward from the first", () => {
    expect(modalTabTarget({ count: 4, current: 3, shift: false })).toBe(0);
    expect(modalTabTarget({ count: 4, current: 0, shift: true })).toBe(3);
  });

  it("pulls focus back when it has slipped onto the body or the dialog", () => {
    // current === -1 is the measured `body`/`<dialog>` stop.
    expect(modalTabTarget({ count: 2, current: -1, shift: false })).toBe(0);
    expect(modalTabTarget({ count: 2, current: -1, shift: true })).toBe(1);
    expect(modalTabTarget({ count: 4, current: 4, shift: false })).toBe(0);
  });

  it("leaves a dialog with no tab stop to the browser", () => {
    expect(modalTabTarget({ count: 0, current: -1, shift: false })).toBeNull();
    expect(modalTabTarget({ count: 0, current: -1, shift: true })).toBeNull();
  });

  it("keeps one-stop dialogs inside themselves", () => {
    // Escape still closes, so a single stop is a cycle of one, not a trap.
    expect(modalTabTarget({ count: 1, current: 0, shift: false })).toBe(0);
    expect(modalTabTarget({ count: 1, current: 0, shift: true })).toBe(0);
  });
});

describe("review-190: which controls join the wrapped cycle", () => {
  it("accepts enabled native controls and tabbable custom ones", () => {
    expect(isTabStop({ tabIndex: 0 })).toBe(true);
    expect(isTabStop({ tabIndex: 0, disabled: false })).toBe(true);
  });

  it("refuses disabled, hidden and roving-tabindex controls", () => {
    expect(isTabStop({ tabIndex: 0, disabled: true })).toBe(false);
    expect(isTabStop({ tabIndex: 0, hidden: true })).toBe(false);
    expect(isTabStop({ tabIndex: -1 })).toBe(false);
    expect(isTabStop({ tabIndex: 0, getAttribute: () => "true" })).toBe(false);
    expect(isTabStop(null)).toBe(false);
  });

  it("keeps the picker's role=option rows out of the Tab cycle", () => {
    // They are tabindex="-1" by design: the arrow keys walk them. The wrap must
    // not turn every match into a Tab stop.
    const roleAt = mainSource.indexOf('setAttribute("role", "option")');
    const tabindexAt = mainSource.indexOf('setAttribute("tabindex", "-1")');
    expect(roleAt).toBeGreaterThan(-1);
    expect(tabindexAt).toBeGreaterThan(roleAt);
    // And the predicate agrees, so the wrap never stops on a result row.
    expect(isTabStop({ tabIndex: -1, getAttribute: (name) => (name === "tabindex" ? "-1" : null) })).toBe(false);
  });
});

describe("review-190: the wrap is installed on every dialog", () => {
  it("names the five modals the app opens", () => {
    for (const id of ["help-dialog", "jump-dialog", "find-dialog", "outline-dialog", "symbol-dialog"]) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  it("wires one wrap listener per dialog and no more", () => {
    expect(mainSource).toContain("function wrapTabInsideModal(dialog: HTMLDialogElement)");
    const install = mainSource.match(
      /for \(const dialog of \[([^\]]+)\]\) \{\s*wrapTabInsideModal\(dialog\);/,
    );
    expect(install).not.toBeNull();
    const list = install?.[1] ?? "";
    for (const name of ["helpDialog", "jumpDialog", "findDialog", "outlineDialog", "symbolDialog"]) {
      expect(list).toContain(name);
    }
    // Exactly one call site, so no dialog is wired twice and none is missed.
    expect(mainSource.match(/wrapTabInsideModal\(/g)?.length).toBe(2);
  });

  it("ignores command chords and keys other than Tab", () => {
    const handler = mainSource.slice(mainSource.indexOf("function wrapTabInsideModal"));
    expect(handler).toContain('event.key !== "Tab"');
    expect(handler).toContain("event.altKey");
    expect(handler).toContain("event.ctrlKey");
    expect(handler).toContain("event.metaKey");
    // It only acts while the dialog is open and only when a wrap is needed.
    expect(handler).toContain("if (!dialog.open) return;");
    expect(handler).toContain("if (next === null) return;");
  });
});
