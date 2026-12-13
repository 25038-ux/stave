import type { NodeKind } from "../core/types";
import { echoValue } from "../core/labels";

/**
 * Pass 185 (feature discovery, F104-1/F102-1/F102-2 reviewed and rejected or
 * deferred): the Insert node select is the only route to a structural part, and
 * it sits after the whole equation in the tab order. Measured on the built
 * instrument in Chromium at 1280x900: 18 Tab presses from #expression to
 * #kind-select and 19 to #insert-button, with no single key reaching either.
 * The X picker solved exactly this for lexicon symbols in pass 182; parts had
 * no equivalent, so authoring "wrap this term in a fraction" meant walking the
 * whole editor panel.
 *
 * This module is the data and search behind the same combobox in "part" mode.
 * The label words mirror `INSERTABLE_KINDS` in view.ts (a test pins that they
 * cannot drift). Each row also carries extra search words a reader is likely to
 * type for the structure ("power", "radical", "brackets") because the visible
 * label alone would make "exponent" and "parenthesis" miss.
 *
 * Search rules are the picker's existing ones: every whitespace-separated term
 * must appear, case-insensitively, and an empty query returns every part in the
 * select's order so the list matches the inspector. Nothing here ranks by match
 * quality; a stable order is what makes the list predictable to arrow through.
 */

export type InsertPart = {
  kind: NodeKind;
  label: string;
  /** Extra words a reader may type; not shown in the row. */
  terms: string;
};

/** Every kind the Insert node select offers, with the words it should answer to. */
export const INSERT_PARTS: readonly InsertPart[] = [
  { kind: "Term", label: "Term", terms: "value number variable leaf token" },
  { kind: "Op", label: "Operator", terms: "plus minus times divide symbol operation" },
  { kind: "Group", label: "Group", terms: "parentheses brackets grouping" },
  { kind: "Frac", label: "Fraction", terms: "numerator denominator over divide quotient" },
  { kind: "Sup", label: "Superscript", terms: "power exponent index squared" },
  { kind: "Sub", label: "Subscript", terms: "index base label" },
  { kind: "Root", label: "Root", terms: "radical square cube surd" },
  { kind: "Func", label: "Function", terms: "sine cosine tangent log call" },
  { kind: "Delim", label: "Delimiter", terms: "bracket parenthesis absolute value" },
  { kind: "Unit", label: "Unit", terms: "kilogram metre second measurement" },
  { kind: "Vector", label: "Vector", terms: "arrow direction component" },
  { kind: "Greek", label: "Greek letter", terms: "alpha beta theta symbol" },
  { kind: "Charge", label: "Charge", terms: "ion plus minus superscript" },
  { kind: "Arrow", label: "Arrow", terms: "reaction yields produces" },
  { kind: "State", label: "State", terms: "aqueous gas liquid solid phase" },
  { kind: "Row", label: "Row", terms: "line next equation document" },
];

/** The matches, in select order, for one query. */
export function searchParts(query: string): InsertPart[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [...INSERT_PARTS];
  return INSERT_PARTS.filter((part) => {
    const text = `${part.label} ${part.terms}`.toLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

/** What one option's accessible name and visible row say. */
export function partOptionLabel(part: InsertPart): string {
  return `${part.label}, structural part`;
}

/**
 * The line under the query field in part mode. A polite live region, so it is
 * spoken once typing settles; the query is echoed through `echoValue` for the
 * same reason as the symbol picker — a pasted query must not become an
 * unbounded announcement (pass 184).
 */
export function partSearchSummary(query: string, matched: number, total: number): string {
  const echoed = echoValue(query);
  if (echoed.length === 0) {
    return `${total} parts can be inserted. Type part of a name such as fraction or root, then press Enter.`;
  }
  if (matched === 0) {
    return `No part matches "${echoed}". Change the query to see every part again.`;
  }
  return `${matched} part${matched === 1 ? "" : "s"} match "${echoed}". Enter inserts the highlighted one.`;
}
