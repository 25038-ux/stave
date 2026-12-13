/**
 * Pass 182 (feature discovery, hypothesis F103-1 reviewed): the palette is a
 * flat run of buttons whose digit shortcuts stop at the tenth symbol, so in the
 * chemistry lexicon the last eight symbols were reachable only by Tab-walking
 * the editor panel. Measured on the built instrument in Chromium: 34 Tab
 * presses from #expression to the sodium button, and hydroxide is the last of
 * 18. Find (K) searches the document, Outline (O) lists its parts, so nothing
 * searched the lexicon itself.
 *
 * These tests pin the search contract (glyph and spoken name, every term must
 * match, palette order kept, honest counts), the combobox wiring in index.html
 * and main.ts, and the X routing in the key handler. They are unit and
 * source/boot-stub evidence only: no screen-reader or human performance data is
 * claimed here, and the "under 5 seconds" wording of the hypothesis is NOT
 * measured.
 */
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import mainSource from "../src/main.ts?raw";
import type { PackId } from "../src/core/types";
import { helpRows } from "../src/ui/describe";
import { isTextEntryTarget, shortcutForEvent } from "../src/ui/keys";
import { symbolsFor } from "../src/ui/lexicon";
import {
  SYMBOL_RESULT_LIMIT,
  searchSymbols,
  symbolSearchSummary,
  visibleSymbols,
} from "../src/ui/symbol-search";

const PACKS: PackId[] = ["algebra", "chem", "mech"];
const chem = symbolsFor("chem");
const key = (k: string, extra: Record<string, unknown> = {}) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...extra,
});

describe("review-182: the lexicon search finds symbols by name or glyph", () => {
  it("finds a symbol the digit row cannot reach", () => {
    // Slots 11+ have no digit; these were Tab-only before this pass.
    expect(searchSymbols(chem, "sod").map((s) => s.token)).toEqual(["Na"]);
    expect(searchSymbols(chem, "hyd").map((s) => s.speech)).toEqual([
      "hydrogen",
      "hydroxide",
    ]);
    expect(searchSymbols(chem, "aq").map((s) => s.token)).toEqual(["(aq)"]);
  });

  it("matches the glyph as well as the spoken word, ignoring case", () => {
    expect(searchSymbols(chem, "NA").map((s) => s.token)).toEqual(["Na"]);
    expect(searchSymbols(chem, "na").map((s) => s.token)).toEqual(["Na"]);
    expect(searchSymbols(chem, "->").map((s) => s.token)).toEqual(["->"]);
  });

  it("requires every typed term to match, so extra words narrow rather than widen", () => {
    expect(searchSymbols(chem, "sodium").map((s) => s.token)).toEqual(["Na"]);
    expect(searchSymbols(chem, "sodium oxide")).toEqual([]);
    expect(searchSymbols(chem, "  sod  ").map((s) => s.token)).toEqual(["Na"]);
  });

  it("returns the whole lexicon for an empty or whitespace-only query", () => {
    expect(searchSymbols(chem, "")).toEqual(chem);
    expect(searchSymbols(chem, "   ")).toEqual(chem);
    // A copy, so a caller cannot reorder the shared palette.
    const copy = searchSymbols(chem, "");
    copy.reverse();
    expect(symbolsFor("chem")[0]).toEqual(chem[0]);
  });

  it("keeps palette order rather than re-ranking by match position", () => {
    for (const pack of PACKS) {
      const symbols = symbolsFor(pack);
      const matched = searchSymbols(symbols, "");
      expect(matched.map((s) => s.token)).toEqual(symbols.map((s) => s.token));
      const positions = matched.map((s) => symbols.indexOf(s));
      expect(positions).toEqual([...positions].sort((a, b) => a - b));
    }
  });

  it("reports no match as no match instead of a near miss", () => {
    expect(searchSymbols(chem, "zzz")).toEqual([]);
    expect(searchSymbols(chem, "sodiumm")).toEqual([]);
  });

  it("caps rendered rows without hiding the real match count", () => {
    const many = Array.from({ length: SYMBOL_RESULT_LIMIT + 5 }, (_, i) => ({
      token: `t${i}`,
      speech: `symbol ${i}`,
      kind: "Term" as const,
    }));
    const query = symbolSearchSummary("symbol", many.length, many.length);
    expect(visibleSymbols(many, "symbol")).toHaveLength(SYMBOL_RESULT_LIMIT);
    expect(visibleSymbols(many, "symbol")[0]).toBe(many[0]);
    expect(query).toContain(`${SYMBOL_RESULT_LIMIT} of ${many.length}`);
  });

  it("spells out the count, the query and the empty state for a live region", () => {
    expect(symbolSearchSummary("", 0, chem.length)).toBe(
      `${chem.length} symbols in this lexicon. Type part of a name or glyph, then press Enter.`,
    );
    expect(symbolSearchSummary("sod", 1, chem.length)).toBe(
      '1 symbol match "sod". Enter inserts the highlighted one.',
    );
    expect(symbolSearchSummary("ox", 2, chem.length)).toContain('2 symbols match "ox"');
    expect(symbolSearchSummary("zzz", 0, chem.length)).toBe(
      'No symbol matches "zzz". Change the query to see the lexicon again.',
    );
  });
});

describe("review-182: every shipped pack is searchable by its own words", () => {
  it("finds every symbol of every pack by its exact spoken name", () => {
    for (const pack of PACKS) {
      for (const symbol of symbolsFor(pack)) {
        const found = searchSymbols(symbolsFor(pack), symbol.speech);
        expect(found, `${pack} ${symbol.speech}`).toContainEqual(symbol);
      }
    }
  });
});

describe("review-182: X routes to the picker without stealing typed letters", () => {
  it("maps X and x to insert-symbol and leaves chords alone", () => {
    expect(shortcutForEvent(key("x"))).toBe("insert-symbol");
    expect(shortcutForEvent(key("X", { shiftKey: true }))).toBe("insert-symbol");
    expect(shortcutForEvent(key("x", { ctrlKey: true }))).toBeNull();
    expect(shortcutForEvent(key("x", { metaKey: true }))).toBeNull();
    expect(shortcutForEvent(key("x", { altKey: true }))).toBeNull();
  });

  it("treats the query field as text entry, so a query may contain x", () => {
    expect(
      isTextEntryTarget({
        tagName: "input",
        getAttribute: (name: string) => (name === "type" ? "text" : null),
        isContentEditable: false,
      } as unknown as EventTarget),
    ).toBe(true);
  });

  it("opens on a combobox, not a Tab-walk of option buttons", () => {
    const dialog = html.slice(html.indexOf('id="symbol-dialog"'));
    expect(dialog).toContain('role="combobox"');
    expect(dialog).toContain('aria-controls="symbol-list"');
    expect(dialog).toContain('aria-autocomplete="list"');
    expect(dialog).toContain('role="listbox"');
    expect(dialog).toContain('role="status"');
    // The field must own its query: a text input, not a read-only display.
    expect(dialog).toContain('id="symbol-input" type="text"');
  });

  it("wires the dialog in main.ts: show, filter, insert, close, focus return", () => {
    expect(mainSource).toContain('el<HTMLInputElement>("symbol-input")');
    // Pass 185 renamed the internal helper to renderPickerOptions when the
    // same combobox gained a part mode; the wiring assertion is unchanged.
    expect(mainSource).toContain("renderPickerOptions");
    expect(mainSource).toContain("insertPaletteSymbol");
    expect(mainSource).toContain("createFocusReturn()");
    // Same reducer action as a palette click, so validation and the announce
    // path are shared rather than re-implemented.
    expect(mainSource).toContain(
      'apply({ type: "insert", kind: symbol.kind, value: symbol.token, pack: state.pack })',
    );
    // While the picker is open its letters are the query, so the shortcut
    // router must stand down (a digit must not insert a palette slot).
    expect(mainSource).toContain("if (symbolDialog.open) {");
  });

  it("documents X in the help panel next to the other search keys", () => {
    const row = helpRows().find((r) => r.keys === "X");
    expect(row).toBeDefined();
    expect(row?.action).toMatch(/symbol/i);
    expect(row?.action).toMatch(/Escape/);
  });
});
