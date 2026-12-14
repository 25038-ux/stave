import { describe, expect, it } from "vitest";
import { appliedEchoText } from "../src/ui/voice";

/**
 * review-216: the voice note's applied echo carried an instruction ("U to undo")
 * that went false the moment history moved, and stayed on screen.
 *
 * Measured in Chromium against the built `dist/` before this rule existed,
 * keyboard only, viewport 1440x900, 0 console/page errors:
 *   after apply   note "Applied x² − 4 = 0   ·   U to undo"
 *                 expression "x2-4=0", status "Quadratic entered. Press U to undo."
 *   after `U`     note "Applied x² − 4 = 0   ·   U to undo"   (unchanged)
 *                 expression "x2-x51+6=0" (the demo document)
 *                 status "Undone: … No earlier edit is left to undo. Press Y to redo."
 *   after apply `x² − 9 = 0`, then `N`, then `U`:
 *                 note still "Applied x² − 9 = 0   ·   U to undo" while `U` had
 *                 already run out and the screen showed the replaced document.
 * So the note contradicted both the equation and the status line, and told the
 * user about a key that no longer did the thing it named.
 *
 * The rule pinned here: the echo may offer `U` only while the applied document
 * is still the one on screen and an edit is left to undo; once it is gone it
 * must say so and point at the key that is actually available.
 *
 * Limits: this covers wording and the state→text mapping only. The DOM wiring
 * (main.ts calling VoiceControl.sync on every transition, and sync refusing to
 * overwrite a preview the user typed) was checked in Chromium, not here; a real
 * screen reader speaking the new sentence is NOTRUN.
 */

describe("review-216 applied voice echo", () => {
  it("offers U only while the applied document is on screen and undoable", () => {
    expect(appliedEchoText("x² − 4 = 0", { inStep: true, canUndo: true, canRedo: false }))
      .toBe("Applied x² − 4 = 0   ·   U to undo");
  });

  it("drops the instruction when no edit is left to undo", () => {
    const text = appliedEchoText("x² − 4 = 0", { inStep: true, canUndo: false, canRedo: true });
    expect(text).toBe("Applied x² − 4 = 0");
    expect(text).not.toMatch(/U to undo/);
  });

  it("after an undo says the apply was taken back and names redo", () => {
    const text = appliedEchoText("x² − 4 = 0", { inStep: false, canUndo: false, canRedo: true });
    expect(text).toBe("Applied x² − 4 = 0   ·   taken back   ·   Y to redo");
    expect(text).not.toMatch(/U to undo/);
  });

  it("after a later edit that cleared the redo branch offers neither key", () => {
    const text = appliedEchoText("x² − 9 = 0", { inStep: false, canUndo: true, canRedo: false });
    expect(text).toBe("Applied x² − 9 = 0   ·   replaced since");
    expect(text).not.toMatch(/U to undo|Y to redo/);
  });

  it("keeps the applied display verbatim so the note never rewrites the equation", () => {
    const display = "2x² + 3x − 5 = 0";
    for (const state of [
      { inStep: true, canUndo: true, canRedo: false },
      { inStep: true, canUndo: false, canRedo: false },
      { inStep: false, canUndo: true, canRedo: true },
      { inStep: false, canUndo: false, canRedo: false },
    ]) {
      expect(appliedEchoText(display, state).startsWith(`Applied ${display}`)).toBe(true);
    }
  });
});
