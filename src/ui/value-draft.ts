/**
 * Pass 22: leaving the value field must not leave a phantom draft behind.
 *
 * Measured before this module existed (headless Chromium against `dist/`):
 * focus `#value-input`, type `9`, press Enter (commit), then press `u` hoping
 * for undo. `u` is a normal character in a text field, so the field read `9u`
 * while the document still held `9`. Pressing Escape then returned to the
 * equation but did not reset the field, so the visible field and the equation
 * disagreed: the field said `9u`, the rendered tree said `9`. Re-entering the
 * field and pressing Enter committed `9u` — a value the author never chose.
 *
 * The policy keeps one invariant: once focus has left the value field, the
 * field shows exactly what the document holds. Text that was never committed is
 * thrown away, and the throw-away is announced, because a keyboard user who
 * cannot see the field has no other way to learn that their typing was dropped.
 *
 * DOM-free so the behaviour is unit tested exactly; `main.ts` only moves strings
 * and focus.
 */

export type ValueFieldLeaving = {
  /** Text the field must show once the author has left it. */
  field: string;
  /** True when typed text that was never committed was discarded. */
  discarded: boolean;
  /** Spoken line describing the discard, or null when nothing was lost. */
  message: string | null;
};

/**
 * Decides what the value field shows after the author leaves it.
 *
 * `committed` is the value the document currently holds for that node (values
 * are trimmed on the way in, so stray whitespace is not treated as an edit).
 * `label` is the author-facing node name from `nodeLabel`, e.g. `row 9`, so the
 * announcement matches the structural speech instead of a raw node id.
 */
export function leaveValueField(
  draft: string,
  committed: string | undefined,
  label: string,
): ValueFieldLeaving {
  const held = committed ?? "";
  const typed = draft ?? "";
  if (typed.trim() === held.trim()) {
    // Same document value, possibly with stray whitespace: resync silently.
    return { field: held, discarded: false, message: null };
  }
  const kept = held.trim() ? `${label} is still ${held.trim()}` : `${label} still has no value`;
  return {
    field: held,
    discarded: true,
    message: `Uncommitted value discarded. ${kept}.`,
  };
}

/**
 * Undo guidance for an edit that has just been committed.
 *
 * Single-letter shortcuts are deliberately paused while a text field has focus
 * (typing `u` has to stay possible), so `U` only undoes once focus is back on
 * the equation. Promising "press U" without that condition named a key that
 * types a character instead — the same defect the discard policy fixes.
 *
 * Pass 67: the condition was named but the route was not. After a commit focus
 * stays in the value field, where an arrow key moves the text caret instead of
 * the structural cursor, and every letter is a character. The demo script told
 * the presenter to press `→` straight from that field, so the move did nothing
 * and the next edit landed on the numerator again (measured in Chromium against
 * `dist/`: the scripted 7/2 became 2/1). Escape is the documented way back —
 * `leaveValueField` resyncs the field and `main.ts` focuses the equation — so
 * the confirmation names it instead of leaving the reader to guess.
 */
export function undoGuidance(): string {
  return "Press Escape to return to the equation, then U to undo.";
}
