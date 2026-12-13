/**
 * Pass 184 (independent adversarial review): the symbol picker (pass 182) names
 * the query back inside a polite live region, but it echoed the raw trimmed
 * text. Measured in headless Chromium against the built bundle: pasting
 * "sodium ".repeat(80) into #symbol-input put 623 characters into
 * #symbol-status (role="status"), and 30 repeats of "sodiumhydroxide" put 514
 * characters there. Every other live region in the app bounds the same echo
 * through `echoValue` (40 characters plus a character count), so the picker now
 * does too.
 *
 * These are unit tests over the summary function only. No screen-reader or
 * human timing data is claimed: the assertion is about the length of the string
 * that a live region would announce.
 */
import { describe, expect, it } from "vitest";
import { symbolsFor } from "../src/ui/lexicon";
import { searchSymbols, symbolSearchSummary } from "../src/ui/symbol-search";
import { VALUE_ECHO_LIMIT } from "../src/core/labels";

const chem = symbolsFor("chem");

/** The quoted query the summary hands to the live region. */
function echoedQuery(summary: string): string {
  const match = summary.match(/"([^"]*)"/);
  if (!match) throw new Error(`summary has no quoted query: ${summary}`);
  return match[1];
}

describe("review-184: a pasted query cannot become an unbounded announcement", () => {
  it("caps the echoed query like Find and the help filter do", () => {
    for (const query of ["sodium ".repeat(80), "sodiumhydroxide".repeat(30)]) {
      const summary = symbolSearchSummary(query, 0, chem.length);
      const echoed = echoedQuery(summary);
      expect(summary.length).toBeLessThan(160);
      expect(echoed.startsWith("sodium")).toBe(true);
      expect(echoed).toContain(`${query.trim().length} characters`);
      // The echoed head is the echoValue cap, not the whole paste.
      expect(echoed.length).toBeLessThan(VALUE_ECHO_LIMIT + 40);
    }
  });

  it("still speaks a short query and its honest count unchanged", () => {
    expect(symbolSearchSummary("sod", 1, chem.length)).toBe(
      '1 symbol match "sod". Enter inserts the highlighted one.',
    );
    expect(symbolSearchSummary("zzz", 0, chem.length)).toBe(
      'No symbol matches "zzz". Change the query to see the lexicon again.',
    );
  });

  it("treats a whitespace-only paste as no query at all", () => {
    expect(symbolSearchSummary(" ".repeat(500), 0, chem.length)).toBe(
      `${chem.length} symbols in this lexicon. Type part of a name or glyph, then press Enter.`,
    );
    expect(searchSymbols(chem, " ".repeat(500))).toHaveLength(chem.length);
  });

  it("bounds the echo when a long query still matches", () => {
    // Every chem symbol name contains a letter, so a long "a" run narrows to a
    // real (possibly empty) set without changing the cap under test.
    const summary = symbolSearchSummary("a".repeat(400), 1, chem.length);
    expect(echoedQuery(summary)).toContain("400 characters");
    expect(summary.length).toBeLessThan(160);
  });
});
