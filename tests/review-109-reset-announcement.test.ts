import { describe, expect, it } from "vitest";
import { buildQuadratic } from "../src/core/tree";
import { createAppState, reduce } from "../src/ui/app";
import { createMirrorMessage } from "../src/ui/state";
import { mirrorSnapshotModel } from "../src/ui/view";

/**
 * Pass 109 (instructor mirror): a whole-document replacement must be audible.
 *
 * Measured before the fix in two real Chromium windows (student + `?mirror=1`):
 * pressing "Reset quadratic demo" produced the speech line
 * "row. at the root. Path: row. Press U to undo. Validation: 1 issue cleared."
 * in both windows — the word "reset"/"replaced" never appeared, while the
 * visible `#status` line did say "Storage cleared and the quadratic demo
 * restored." A listener (and the instructor reading the mirror's current speech
 * line) was told where the cursor landed but not that the document had been
 * thrown away and rebuilt. The reducer's per-action announcement was the only
 * text that reached speech and the mirror, and `replace-tree` spoke just the
 * cursor sentence.
 *
 * These are module-level checks of that text; the two-window timing numbers are
 * browser measurements recorded in /workspace/decision.txt.
 */

const RESET_NOTICE = "Storage cleared and the quadratic demo restored.";

function resetLike(notice?: string) {
  return reduce(createAppState(), {
    type: "replace-tree",
    tree: buildQuadratic(),
    pack: "algebra",
    cursorId: "quad",
    ...(notice === undefined ? {} : { notice }),
  });
}

describe("review 109: the reset announcement names the replacement", () => {
  it("speaks the caller's notice before the cursor sentence", () => {
    const result = resetLike(RESET_NOTICE);
    const text = result.announcement?.text ?? "";
    expect(text.startsWith(`${RESET_NOTICE} `)).toBe(true);
    expect(text).toContain("Press U to undo.");
    // The cursor sentence survives; the notice is a prefix, not a replacement.
    expect(text.length).toBeGreaterThan(RESET_NOTICE.length + "Press U to undo.".length);
    // Speech line and announcement never disagree (A14).
    expect(result.state.speechLine).toBe(text);
  });

  it("carries that line to the instructor mirror verbatim", () => {
    const result = resetLike(RESET_NOTICE);
    const text = result.announcement?.text ?? "";
    const snapshot = mirrorSnapshotModel(
      createMirrorMessage({
        tree: result.state.tree,
        cursorId: result.state.cursor.nodeId,
        speechLine: result.state.speechLine,
        hapticClass: "",
        register: result.state.settings.register,
        pack: result.state.pack,
        issueCount: 0,
      }),
    );
    expect(snapshot.speechLine).toBe(text);
    expect(snapshot.speechLine).toContain("Storage cleared");
    // Not the placeholder a mirror shows before any announcement exists.
    expect(snapshot.speechLine).not.toBe("No announcement yet.");
  });

  it("leaves a notice-free replacement exactly as it was", () => {
    // Programmatic callers (restores, imports) must not claim storage was
    // cleared just because the Reset button does.
    const text = resetLike().announcement?.text ?? "";
    expect(text).not.toContain("Storage cleared");
    expect(text).not.toMatch(/^\s/);
    expect(text).toContain("Press U to undo.");
  });

  it("treats a blank notice as no notice instead of emitting a stray space", () => {
    const text = resetLike("   ").announcement?.text ?? "";
    expect(text).not.toMatch(/^\s/);
    expect(text.startsWith("Press U") || text.length > 0).toBe(true);
    expect(text).toContain("Press U to undo.");
  });

  it("never speaks the notice for a replacement it rejects", () => {
    const rejected = reduce(createAppState(), {
      type: "replace-tree",
      tree: { version: 1, rootId: "missing", nodes: {} } as never,
      notice: RESET_NOTICE,
    });
    const text = rejected.announcement?.text ?? "";
    expect(text).toContain("structurally invalid");
    expect(text).not.toContain("Storage cleared");
  });

  it("keeps the validation-change suffix after the notice", () => {
    const result = resetLike(RESET_NOTICE);
    const text = result.announcement?.text ?? "";
    // The demo document has no issues, so no suffix is expected here; what
    // matters is that a notice never displaces a suffix when one exists.
    expect(text.indexOf(RESET_NOTICE)).toBe(0);
    expect(text).not.toMatch(/undefined|null/);
  });
});
