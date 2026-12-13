import { exportSubtree, exportTree } from "../core/export";
import type { ExportBundle, ExportOptions } from "../core/export";
import type { StaveTree } from "../core/types";

/** Which root the handoff text is taken from. */
export type ExportScope = "document" | "part";

export type ScopedExport = {
  bundle: ExportBundle;
  /** The scope actually used; `document` when a part could not be resolved. */
  usedScope: ExportScope;
};

/**
 * Pick the export root: the whole document, or the node under the cursor.
 *
 * A part export uses the same serialisers and pack options as the document, so
 * the two can never disagree about the maths. A cursor id that is no longer in
 * the tree (only reachable from stale state) falls back to the document rather
 * than exporting an empty string that silently means nothing.
 */
export function exportForScope(
  tree: StaveTree,
  scope: ExportScope,
  cursorId: string,
  options: ExportOptions = {},
): ScopedExport {
  if (scope === "part") {
    const part = exportSubtree(tree, cursorId, options);
    if (part) return { bundle: part, usedScope: "part" };
  }
  return { bundle: exportTree(tree, options), usedScope: "document" };
}

/** Status prefix so a read-only textarea never leaves the scope ambiguous. */
export function scopePrefix(scope: ExportScope): string {
  return scope === "part" ? "Focused part. " : "";
}
