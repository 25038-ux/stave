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

/**
 * Pass 199: what the value field must show once a commit has been applied.
 *
 * The Escape path above kept the field honest, but the Enter path only
 * resynced after an *empty* commit (pass 127), because that was the only
 * refusal anyone had catalogued. Measured against the quadratic fixture with
 * `reduce`: select the fraction, press F, type `9`, press Enter. The fraction
 * draws its own bar and reads its content from its children, so the commit is
 * refused and the document keeps no value — yet the field still read `9`,
 * because the reset test was `!committed.trim()`. The field and the document
 * disagreed about the same part, which is the exact state pass 22 called a
 * phantom draft: the next Escape "resynced" silently and the typed 9 vanished,
 * and a later re-entry preselected a value that was never stored.
 *
 * The rule is the same one the Escape path already enforces, applied to every
 * outcome: after a commit the field shows exactly what the document holds.
 * Returns the text to write into the field, or `null` when it already agrees.
 * The refusal itself is spoken by the reducer, so the reset stays silent and
 * never speaks over the reason.
 */
export function commitValueField(typed: string, held: string | undefined): string | null {
  const typedText = typed ?? "";
  const documentValue = held ?? "";
  if (typedText === documentValue) return null;
  return documentValue;
}
