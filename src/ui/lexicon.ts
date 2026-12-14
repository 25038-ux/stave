import type { NodeKind, PackId } from "../core/types";
import { ELEMENT_ENTRIES } from "../core/elements";

/**
 * UI palette mirrored from src/packs/*.json. Stream A owns those files; the UI
 * keeps its own compact copy because the shared tsconfig does not enable JSON
 * module imports and no core loader export exists. Tokens, kinds and speech
 * labels are copied verbatim from the pack data, not invented here.
 */

export type PaletteSymbol = { token: string; speech: string; kind: NodeKind };

export type Palette = { id: PackId; label: string; symbols: PaletteSymbol[] };

export const PALETTES: Record<PackId, Palette> = {
  algebra: {
    id: "algebra",
    label: "Algebra",
    symbols: [
      { token: "x", speech: "x", kind: "Term" },
      { token: "2", speech: "two", kind: "Term" },
      { token: "-", speech: "minus", kind: "Op" },
      { token: "+", speech: "plus", kind: "Op" },
      { token: "=", speech: "equals", kind: "Op" },
      { token: "/", speech: "fraction", kind: "Frac" },
      { token: "^", speech: "exponent", kind: "Sup" },
      { token: "_", speech: "subscript", kind: "Sub" },
      { token: "(", speech: "open paren", kind: "Group" },
      { token: ")", speech: "close paren", kind: "Delim" },
      { token: "sqrt", speech: "square root", kind: "Root" },
      { token: "f", speech: "function f", kind: "Func" },
      { token: "alpha", speech: "alpha", kind: "Greek" },
      { token: "deg", speech: "degrees", kind: "Unit" },
      { token: "5", speech: "five", kind: "Term" },
      { token: "6", speech: "six", kind: "Term" },
      { token: "0", speech: "zero", kind: "Term" },
    ],
  },
  chem: {
    id: "chem",
    label: "Chemistry",
    symbols: [
      { token: "H", speech: "hydrogen", kind: "Term" },
      { token: "O", speech: "oxygen", kind: "Term" },
      { token: "C", speech: "carbon", kind: "Term" },
      { token: "2", speech: "two", kind: "Sub" },
      { token: "+", speech: "plus", kind: "Op" },
      { token: "->", speech: "yields", kind: "Arrow" },
      { token: "(", speech: "open paren", kind: "Group" },
      { token: ")", speech: "close paren", kind: "Delim" },
      { token: "+1", speech: "plus one charge", kind: "Charge" },
      { token: "-1", speech: "minus one charge", kind: "Charge" },
      { token: "(aq)", speech: "aqueous", kind: "State" },
      { token: "mol", speech: "moles", kind: "Unit" },
      { token: "/", speech: "per", kind: "Frac" },
      { token: "delta", speech: "delta", kind: "Greek" },
      { token: "Na", speech: "sodium", kind: "Term" },
      { token: "Cl", speech: "chlorine", kind: "Term" },
      { token: "OH", speech: "hydroxide", kind: "Term" },
      { token: "s", speech: "solid", kind: "State" },
    ],
  },
  mech: {
    id: "mech",
    label: "Mechanics",
    symbols: [
      { token: "m", speech: "mass", kind: "Term" },
      { token: "F", speech: "force", kind: "Vector" },
      { token: "a", speech: "acceleration", kind: "Term" },
      { token: "v", speech: "velocity", kind: "Vector" },
      { token: "kg", speech: "kilograms", kind: "Unit" },
      { token: "m/s", speech: "metres per second", kind: "Unit" },
      { token: "m/s^2", speech: "metres per second squared", kind: "Unit" },
      { token: "N", speech: "newtons", kind: "Unit" },
      { token: "=", speech: "equals", kind: "Op" },
      { token: "-", speech: "minus", kind: "Op" },
      { token: "^", speech: "exponent", kind: "Sup" },
      { token: "(", speech: "open paren", kind: "Group" },
      { token: ")", speech: "close paren", kind: "Delim" },
      { token: "theta", speech: "theta", kind: "Greek" },
      { token: "s", speech: "seconds", kind: "Unit" },
      { token: "J", speech: "joules", kind: "Unit" },
      { token: "9.81", speech: "nine point eight one", kind: "Term" },
    ],
  },
};

export const PALETTE_ORDER: PackId[] = ["algebra", "chem", "mech"];

export function symbolsFor(pack: PackId): PaletteSymbol[] {
  return PALETTES[pack].symbols;
}

/**
 * Symbols the chemistry picker can search and export can name.
 *
 * F137-1: the pinned chemistry palette stays at 18 entries so the digit slots,
 * the Tab run and the printed count do not change. The picker and the spoken
 * export name use this wider list, which adds the remaining element symbols
 * with their names. Pinned entries win, so H, O, C, Na and Cl keep the exact
 * speech labels the pack already declares; OH is not an element and stays
 * palette-only. Other packs are unchanged.
 */
export function searchableSymbolsFor(pack: PackId): PaletteSymbol[] {
  const pinned = symbolsFor(pack);
  if (pack !== "chem") return pinned;
  const seen = new Set(pinned.map((symbol) => symbol.token));
  const elements = ELEMENT_ENTRIES.filter((entry) => !seen.has(entry.symbol)).map(
    (entry): PaletteSymbol => ({
      token: entry.symbol,
      speech: entry.name,
      kind: "Term",
    }),
  );
  return [...pinned, ...elements];
}

/**
 * Palette entry at a 1-based keyboard slot (digits 1-9, then 0 for the tenth),
 * or null past the end. The digit shortcut, the palette hint and the tests all
 * read this one function so the printed order and the keyed order cannot drift.
 */
export function symbolAtSlot(pack: PackId, slot: number): PaletteSymbol | null {
  if (!Number.isInteger(slot) || slot < 1) return null;
  return PALETTES[pack]?.symbols[slot - 1] ?? null;
}

/**
 * The digit key that addresses a palette slot, or null when the slot has none.
 * `index` is zero-based, matching `symbols` order; the tenth slot is `0`.
 * Kept here beside `symbolAtSlot` so the printed badge, the spoken button name
 * and the key handler cannot drift apart: `quickSymbolSlot` maps these same
 * keys back to the one-based slot.
 */
export function paletteShortcut(index: number): string | null {
  if (!Number.isInteger(index) || index < 0 || index > 9) return null;
  return index === 9 ? "0" : String(index + 1);
}
