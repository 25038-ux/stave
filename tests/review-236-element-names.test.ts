/**
 * Pass 236 (feature discovery, F137-1 reviewed): a blind chemistry author could
 * type an element symbol but the instrument only echoed the glyph back. The
 * local, frozen table in `src/core/elements.ts` adds IUPAC English names with no
 * network, runtime model or new dependency.
 *
 * These are module-level checks of the name table, the chemistry picker, the
 * commit announcement and the alt-text export. Audible delivery through a
 * screen reader and the hypothesis's two-second / recall thresholds are NOTRUN;
 * no human data is claimed here.
 */
import { describe, expect, it } from "vitest";
import { createTree } from "../src/core/tree";
import { toAltText } from "../src/core/export";
import { createAppState, reduce } from "../src/ui/app";
import { ELEMENT_ENTRIES, ELEMENT_NAMES, elementNameFor } from "../src/core/elements";
import { searchableSymbolsFor, symbolsFor } from "../src/ui/lexicon";
import { searchSymbols, visibleSymbols } from "../src/ui/symbol-search";

const chemTree = (value: string) =>
  createTree({ id: "term", kind: "Term", pack: "chem", value });

const exportOptions = () => ({
  packs: {
    id: "chem" as const,
    symbols: searchableSymbolsFor("chem").map(({ token, speech, kind }) => ({
      token,
      speech,
      kind,
    })),
  },
});

describe("review-236: element names are complete, local and exact-case", () => {
  it("covers all 118 symbols exactly once with a non-empty name", () => {
    expect(ELEMENT_ENTRIES).toHaveLength(118);
    expect(new Set(ELEMENT_ENTRIES.map((entry) => entry.symbol)).size).toBe(118);
    expect(new Set(ELEMENT_ENTRIES.map((entry) => entry.name)).size).toBe(118);
    for (const entry of ELEMENT_ENTRIES) {
      expect(entry.symbol).toMatch(/^[A-Z][a-z]?$/);
      expect(entry.name).toMatch(/^[a-z]+$/);
      expect(ELEMENT_NAMES[entry.symbol]).toBe(entry.name);
    }
  });

  it("names Fe as iron and keeps Co distinct from the formula CO", () => {
    expect(elementNameFor("Fe")).toBe("iron");
    expect(elementNameFor("Co")).toBe("cobalt");
    expect(elementNameFor("CO")).toBeNull();
    expect(elementNameFor("fe")).toBeNull();
    expect(elementNameFor("")).toBeNull();
    expect(elementNameFor("Xx")).toBeNull();
  });
});

describe("review-236: the chemistry lexicon can find an element by name", () => {
  it("adds the remaining elements without disturbing the pinned palette", () => {
    const pinned = symbolsFor("chem");
    const searchable = searchableSymbolsFor("chem");
    // Five pinned symbols are also elements (H, O, C, Na, Cl); OH is not.
    expect(searchable).toHaveLength(pinned.length + 118 - 5);
    expect(searchable.slice(0, pinned.length)).toEqual(pinned);
    expect(searchable.find((symbol) => symbol.token === "Fe")).toEqual({
      token: "Fe",
      speech: "iron",
      kind: "Term",
    });
    expect(searchable.find((symbol) => symbol.token === "OH")?.speech).toBe("hydroxide");
  });

  it("puts an exact glyph match first, so Fe + Enter inserts Fe rather than F", () => {
    const searchable = searchableSymbolsFor("chem");
    expect(visibleSymbols(searchable, "Fe")[0]?.token).toBe("Fe");
    expect(searchSymbols(searchable, "iron").map((symbol) => symbol.token)).toContain("Fe");
    expect(searchSymbols(searchable, "sodium").map((symbol) => symbol.token)).toEqual(["Na"]);
  });

  it("leaves the algebra and mechanics lexicons unchanged", () => {
    expect(searchableSymbolsFor("algebra")).toBe(symbolsFor("algebra"));
    expect(searchableSymbolsFor("mech")).toBe(symbolsFor("mech"));
  });
});

describe("review-236: typing Fe and pressing Enter speaks iron", () => {
  it("names the element in the set-value announcement", () => {
    const tree = chemTree("C");
    const state = createAppState({ tree, cursorId: "term" });
    const result = reduce(state, { type: "set-value", value: "Fe" });
    expect(result.state.tree.nodes.term?.value).toBe("Fe");
    expect(result.announcement?.text).toContain("Value set to Fe, iron.");
  });

  it("does not name a formula, a lower-case glyph or another pack as an element", () => {
    for (const [value, pack] of [
      ["CO", "chem"],
      ["fe", "chem"],
      ["Fe", "algebra"],
    ] as const) {
      const tree = createTree({ id: "term", kind: "Term", pack, value: "C" });
      const state = createAppState({ tree, cursorId: "term" });
      const result = reduce(state, { type: "set-value", value });
      expect(result.announcement?.text).not.toContain("iron");
    }
  });

  it("uses the same name in the alt-text export", () => {
    expect(toAltText(chemTree("Fe"), exportOptions())).toBe("Iron.");
    expect(toAltText(chemTree("CO"), exportOptions())).toBe("CO.");
  });
});
