import type { PackId, StaveTree } from "../core/types";
import type { Settings } from "./state";

/**
 * Local undo history for destructive authoring edits (feature discovery, Pass 20).
 *
 * STAVE's structural edits were one-way: "Remove selected" and its subtree, a
 * value commit and "Reset" all replaced the document with no way back, and the
 * only recovery was Reset, which discards the whole document. For a keyboard
 * user who cannot see the result of a keystroke, that is the difference between
 * a slip and lost work.
 *
 * This module is the bookkeeping only: an immutable, bounded stack of document
 * snapshots. It is DOM-free and has no timers so the reducer can call it
 * deterministically and the ordering can be unit tested exactly. History is
 * in-memory: it is deliberately not persisted, because a snapshot from a
 * previous session could restore a document the user has since replaced.
 */

export type EditSnapshot = {
  /** Whole document before the edit. Trees are immutable, so this is a cheap share. */
  tree: StaveTree;
  /** Cursor position before the edit, so undo returns the author to their place. */
  cursorId: string;
  /**
   * Cursor position the edit left behind (Pass 151). Redo used to reuse the
   * cursor that was current when U was pressed, which is only the post-edit
   * cursor for a single undo: after two undos the second future entry carried
   * the cursor restored by the first, so redoing "changed term 5 to 7" put the
   * cursor on term 6 and the next value commit edited the wrong node. Optional
   * because older/hand-built snapshots predate the field.
   */
  afterCursorId?: string;
  /** Past-tense, author-facing phrase, e.g. "removed term 5". */
  label: string;
  /**
   * Lexicon in force before the edit. Only whole-document replacements (the
   * Reset button) need it: restoring their tree under a different lexicon
   * would show the old document in the new notation.
   */
  pack?: PackId;
  /** Reading preferences before a whole-document replacement, restored with it. */
  settings?: Settings;
};

/** Older edits are dropped rather than growing without bound. */
export const HISTORY_LIMIT = 20;

/** Adds one snapshot and keeps at most `limit` entries, newest last. */
export function pushEdit(
  stack: readonly EditSnapshot[],
  entry: EditSnapshot,
  limit: number = HISTORY_LIMIT,
): EditSnapshot[] {
  if (limit <= 0) return [];
  const next = [...stack, entry];
  return next.length > limit ? next.slice(next.length - limit) : next;
}

/** Removes and returns the newest snapshot; `entry` is null when there is none. */
export function takeEdit(stack: readonly EditSnapshot[]): {
  entry: EditSnapshot | null;
  rest: EditSnapshot[];
} {
  if (stack.length === 0) return { entry: null, rest: [] };
  return { entry: stack[stack.length - 1], rest: stack.slice(0, -1) };
}

/** How many edits could still be undone. */
export function undoDepth(stack: readonly EditSnapshot[]): number {
  return stack.length;
}
