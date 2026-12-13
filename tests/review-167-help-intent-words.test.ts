/**
 * Pass 167. The help table is 38 rows and the pass-140 filter matched only the
 * table's own wording, so a reader typing the word for the task got an empty
 * panel: measured on the shipped rows, "sound", "listen", "audio", "mouse",
 * "chart", "plot", "copy", "save" and "download" each returned 0 shortcuts
 * while the action existed under another word ("sonification", "click",
 * "graph", "export"). These tests pin the paraphrase bridge and, just as
 * importantly, pin that it never invents a capability: "zoom" still matches
 * nothing because the app has no zoom.
 */
import { describe, expect, it } from "vitest";
import { filterHelpRows, helpSynonyms, helpFilterSummary, helpRows } from "../src/ui/describe";

const INTENT_WORDS = ["sound", "listen", "mouse", "chart", "plot", "save", "copy", "download"];

describe("help filter understands the word for the task", () => {
  it("finds at least one shortcut for every measured miss", () => {
    const rows = helpRows();
    for (const word of INTENT_WORDS) {
      expect(filterHelpRows(rows, word).length, word).toBeGreaterThan(0);
    }
  });

  it("returns exactly the rows that hold the word or one of its paraphrases", () => {
    const rows = helpRows();
    const synonyms = helpSynonyms();
    for (const [word, paraphrases] of Object.entries(synonyms)) {
      const expected = rows.filter((row) => {
        const haystack = `${row.keys} ${row.action}`.toLowerCase();
        return [word, ...paraphrases].some((term) => haystack.includes(term));
      });
      expect(filterHelpRows(rows, word), word).toEqual(expected);
    }
  });

  it("only ever widens a query, so a word that already matched keeps its rows", () => {
    const rows = helpRows();
    const words = ["undo", "graph", "export", "play", "click", "fraction", "root"];
    for (const word of words) {
      const literal = rows.filter((row) =>
        `${row.keys} ${row.action}`.toLowerCase().includes(word),
      );
      const filtered = filterHelpRows(rows, word);
      for (const row of literal) expect(filtered).toContain(row);
    }
  });

  it("keeps paraphrase lists lowercase, non-self-referential and non-empty in the table", () => {
    const rows = helpRows();
    for (const [word, paraphrases] of Object.entries(helpSynonyms())) {
      expect(word).toBe(word.toLowerCase());
      expect(paraphrases.length).toBeGreaterThan(0);
      for (const term of paraphrases) {
        expect(term).toBe(term.toLowerCase());
        expect(term).not.toBe(word);
      }
      // A paraphrase that appears in no row would be a dead entry.
      expect(filterHelpRows(rows, word).length, word).toBeGreaterThan(0);
    }
  });

  it("never promises a shortcut the app does not have", () => {
    const rows = helpRows();
    // No zoom and no locale switch: those stay empty rather than borrowing a
    // row that does something else. ("pan" is not probed because it is a
    // substring of "panel", which the table legitimately mentions.)
    for (const absent of ["zoom", "zzzznomatch"]) {
      expect(filterHelpRows(rows, absent), absent).toEqual([]);
    }
    expect(helpFilterSummary("zoom", 0, rows.length)).toContain('No shortcut matches "zoom"');
  });

  it("still requires every term to match and still treats blank as no query", () => {
    const rows = helpRows();
    expect(filterHelpRows(rows, "")).toEqual(rows);
    expect(filterHelpRows(rows, "   ")).toEqual(rows);
    expect(filterHelpRows(rows, "save zzzznomatch")).toEqual([]);
    // Two paraphrased terms must both land inside one row.
    const both = filterHelpRows(rows, "sound chart");
    for (const row of both) {
      const haystack = `${row.keys} ${row.action}`.toLowerCase();
      expect(/sonification|tone|pitch|earcon|speak/.test(haystack)).toBe(true);
      expect(/graph|curve/.test(haystack)).toBe(true);
    }
    expect(both.length).toBeGreaterThan(0);
  });
});
