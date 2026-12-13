import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import { buildQuadratic } from "../src/core/tree";
import { historyPreview, pushEdit, type EditSnapshot } from "../src/ui/history";

/**
 * Pass 173 (feature discovery): name the undo/redo destination before it is
 * used.
 *
 * Every authoring edit, including the whole-document Reset, shares one snapshot
 * stack, but the label it already carried only surfaced *after* the edit was
 * taken back. On the shipped bundle `#undo-button` read "Undo (2)" with no
 * description and the pending label was gone from `#status` by the next
 * keystroke. These tests pin the wording of the preview, the plural, the empty
 * case and the fact that previewing never mutates or grows either stack.
 */

const snapshot = (label: string): EditSnapshot => ({
  tree: buildQuadratic(),
  cursorId: "quad",
  label,
});

describe("review-173 history preview: wording", () => {
  it("says plainly that there is nothing to undo yet", () => {
    const preview = historyPreview([], []);
    expect(preview.undoCount).toBe(0);
    expect(preview.redoCount).toBe(0);
    expect(preview.nextUndo).toBeNull();
    expect(preview.nextRedo).toBeNull();
    expect(preview.speech).toBe("No edits to undo yet.");
  });

  it("never implies a redo when the future stack is empty", () => {
    const preview = historyPreview([snapshot("removed term 5")], []);
    expect(preview.speech).not.toContain("redo");
    expect(preview.speech).toBe("1 edit to undo. U takes back: removed term 5.");
  });

  it("uses the singular for one edit and the plural above one", () => {
    const one = historyPreview([snapshot("removed term 5")], []);
    const two = historyPreview(
      pushEdit(pushEdit([], snapshot("removed term 5")), snapshot("changed term 6 to 7")),
      [],
    );
    expect(one.speech).toContain("1 edit to undo.");
    expect(two.speech).toContain("2 edits to undo.");
    expect(two.nextUndo).toBe("changed term 6 to 7");
  });

  it("names both destinations when a redo branch is waiting", () => {
    const preview = historyPreview(
      pushEdit([], snapshot("removed term 5")),
      [snapshot("changed term 6 to 7")],
    );
    expect(preview.undoCount).toBe(1);
    expect(preview.redoCount).toBe(1);
    expect(preview.speech).toBe(
      "1 edit to undo. U takes back: removed term 5. 1 edit to redo. Y restores: changed term 6 to 7.",
    );
  });

  it("keeps a whole-document Reset distinguishable from a one-value edit", () => {
    const preview = historyPreview(
      pushEdit([], snapshot("reset the document")),
      [],
    );
    expect(preview.speech).toContain("reset the document");
  });

  it("does not mutate or grow the stacks it previews", () => {
    const history = pushEdit([], snapshot("removed term 5"));
    const future = [snapshot("changed term 6 to 7")];
    const historyBefore = [...history];
    const futureBefore = [...future];
    historyPreview(history, future);
    expect(history).toEqual(historyBefore);
    expect(future).toEqual(futureBefore);
    expect(history).toHaveLength(1);
    expect(future).toHaveLength(1);
  });
});

describe("review-173 history preview: surface wiring", () => {
  it("points both destructive-edit buttons at one persistent hint", () => {
    expect(html).toContain('id="history-hint"');
    for (const id of ["undo-button", "redo-button"]) {
      const tag = html.slice(html.indexOf(`id="${id}"`), html.indexOf(">", html.indexOf(`id="${id}"`)) + 1);
      expect(tag).toContain('aria-describedby="history-hint"');
    }
  });

  it("does not leave the hint blank before the first edit", () => {
    const at = html.indexOf('id="history-hint"');
    const body = html.slice(at, html.indexOf("</p>", at));
    expect(body).toContain("No edits to undo yet.");
  });
});
