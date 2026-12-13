import { describe, expect, it } from "vitest";
import type { PackId } from "../src/core/types";
import { quickSymbolSlot } from "../src/ui/keys";
import { paletteShortcut, symbolAtSlot, symbolsFor } from "../src/ui/lexicon";

/**
 * Pass 131 (feature discovery): the digit row 1-9 then 0 addresses the first
 * ten palette chips, but the mapping was printed only as a position rule in
 * the hint. A keyboard user had to count chips to learn which digit inserts
 * which symbol. Each of those ten buttons now prints its digit and appends
 * ", shortcut N" to its accessible name.
 *
 * These tests pin the mapping, prove it agrees with the real key handler and
 * the real slot lookup for every shipped pack, and prove no badge or announced
 * shortcut is claimed past the tenth slot. They are unit/boot-stub evidence;
 * screen-reader output and browser layout remain NOTRUN.
 */

const PACKS: PackId[] = ["algebra", "chem", "mech"];

describe("review-131 palette digit labels", () => {
  it("maps the ten digit slots and refuses every other index", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(paletteShortcut)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "0",
    ]);
    expect(paletteShortcut(10)).toBeNull();
    expect(paletteShortcut(16)).toBeNull();
    expect(paletteShortcut(-1)).toBeNull();
    expect(paletteShortcut(1.5)).toBeNull();
  });

  it("keeps the printed digit, the key handler and the palette order in agreement", () => {
    for (const pack of PACKS) {
      const symbols = symbolsFor(pack);
      expect(symbols.length, `${pack} palette`).toBeGreaterThan(10);
      for (let index = 0; index < 10; index += 1) {
        const digit = paletteShortcut(index);
        expect(digit, `${pack} index ${index}`).not.toBeNull();
        // The key handler turns this digit back into the same slot...
        expect(quickSymbolSlot(digit as string), `${pack} key ${digit}`).toBe(index + 1);
        // ...and the slot lookup resolves to the chip this button renders.
        expect(symbolAtSlot(pack, index + 1), `${pack} slot ${index + 1}`).toEqual(
          symbols[index],
        );
      }
      // Past the tenth, Tab is the only route; no digit may claim that chip.
      expect(paletteShortcut(10), `${pack} eleventh`).toBeNull();
      expect(symbolAtSlot(pack, symbols.length), `${pack} last`).not.toBeNull();
    }
  });

  it("names the digit in the help table the same way the buttons do", async () => {
    const { helpRows } = await import("../src/ui/describe");
    const row = helpRows().find((entry) => entry.keys.includes("1-9"));
    expect(row).toBeDefined();
    expect(row?.action).toContain("print their digit");
    expect(row?.action).toContain("Tab");
  });
});
