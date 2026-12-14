import type { PaletteSymbol } from "./lexicon";
import { echoValue } from "../core/labels";

/**
 * Pass 182, feature F103-1: the lexicon palette is a flat run of buttons, so a
 * symbol past the tenth slot could only be reached by Tab-walking the whole
 * editor panel. Measured on the built instrument in the chemistry pack,
 * focusing the equation and pressing Tab until the sodium button took focus
 * cost 34 presses; hydroxide is the last of 18 buttons, so it costs more. The
 * digit shortcuts stop at the tenth symbol by design, and Find (K) searches the
 * document, not the lexicon.
 *
 * This module is the search behind a symbol picker: every whitespace-separated
 * term must appear in the symbol's glyph or its spoken name, case-insensitively,
 * so "sod" finds sodium and "hyd" finds hydrogen and hydroxide. Results keep
 * palette order, because that order is what the digit hints print and what the
 * reader has learned. The one exception is a query that exactly matches a
 * glyph: that symbol is hoisted to the first row, because Enter inserts the
 * highlighted row and a query like "Fe" must not silently insert "F" (the
 * first substring match in atomic order).
 *
 * A query of only spaces is no query at all, so the full lexicon comes back
 * (the same rule as the help filter), and an empty result is reported as such
 * rather than silently inserting a different symbol.
 */

/** The picker shows at most this many rows; 18 is the whole largest lexicon. */
export const SYMBOL_RESULT_LIMIT = 20;

/** The fields a reader can type against. Ids and kinds are not exposed. */
function haystack(symbol: PaletteSymbol): string {
  return `${symbol.token} ${symbol.speech}`.toLowerCase();
}

/** Matches one query against the current pack, in palette order. */
export function searchSymbols(
  symbols: readonly PaletteSymbol[],
  query: string,
): PaletteSymbol[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [...symbols];
  const matches = symbols.filter((symbol) => {
    const text = haystack(symbol);
    return terms.every((term) => text.includes(term));
  });
  const exact = query.trim().toLowerCase();
  const exactRows = matches.filter((symbol) => symbol.token.toLowerCase() === exact);
  if (exactRows.length === 0) return matches;
  return [...exactRows, ...matches.filter((symbol) => !exactRows.includes(symbol))];
}

/** Rows the picker actually renders for one query. */
export function visibleSymbols(
  symbols: readonly PaletteSymbol[],
  query: string,
): PaletteSymbol[] {
  return searchSymbols(symbols, query).slice(0, SYMBOL_RESULT_LIMIT);
}

/** What one option's accessible name and visible row say. */
export function symbolOptionLabel(symbol: PaletteSymbol): string {
  return `${symbol.token}, ${symbol.speech}, ${symbol.kind}`;
}

/**
 * The line under the query field. It is a polite live region, so the count is
 * spoken once typing settles, and it names the query back so a screen-reader
 * user can confirm what was searched.
 *
 * Pass 184 (adversarial review): the query is pasted text, and this line is
 * announced in full by a polite live region, so a long paste used to be spoken
 * verbatim — measured in Chromium, 514 characters for 30 repeats of
 * "sodiumhydroxide" and 623 for "sodium " x 80, i.e. most of a minute of speech
 * for a query that matched nothing. Find and the help filter already cap the
 * echo at 40 characters plus a character count, so the picker uses the same
 * `echoValue` and can no longer turn a paste into an unbounded announcement.
 */
export function symbolSearchSummary(query: string, matched: number, total: number): string {
  const echoed = echoValue(query);
  if (echoed.length === 0) {
    return `${total} symbols in this lexicon. Type part of a name or glyph, then press Enter.`;
  }
  if (matched === 0) {
    return `No symbol matches "${echoed}". Change the query to see the lexicon again.`;
  }
  const shown = Math.min(matched, SYMBOL_RESULT_LIMIT);
  if (shown < matched) {
    return `${shown} of ${matched} matching symbols shown for "${echoed}". Keep typing to narrow it.`;
  }
  return `${matched} symbol${matched === 1 ? "" : "s"} match "${echoed}". Enter inserts the highlighted one.`;
}
