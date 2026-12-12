import { describe, expect, it } from "vitest";
import { createTree, findNode } from "../src/core/tree";
import { toAltText } from "../src/core/export";
import { createAppState, reduce, type AppState } from "../src/ui/app";
import { helpRows } from "../src/ui/describe";
import { quickSymbolSlot, shortcutForEvent } from "../src/ui/keys";
import { symbolAtSlot, symbolsFor } from "../src/ui/lexicon";

/**
 * Pass 32 discoverability gap: plus, equals and the fraction bar had a letter
 * shortcut nowhere and were reachable only with the mouse. Digits now address
 * the palette by printed position. These tests cover the key map, the shared
 * slot lookup, the help table and the reducer insert; real browser focus,
 * live-region delivery and screen-reader output stay NOTRUN.
 */

function blank(): AppState {
  return createAppState({ tree: createTree({ id: "doc", kind: "Row", pack: "algebra" }) });
}

function press(state: AppState, digits: string): AppState {
  let next = state;
  for (const key of digits) {
    const slot = quickSymbolSlot(key);
    expect(slot, `digit ${key} should map to a slot`).not.toBeNull();
    const symbol = symbolAtSlot(next.pack, slot as number);
    expect(symbol).not.toBeNull();
    next = reduce(next, {
      type: "insert",
      kind: symbol!.kind,
      value: symbol!.token,
      pack: next.pack,
    }).state;
  }
  return next;
}

describe("digit palette shortcut", () => {
  it("routes 1-9 and 0 to the palette and leaves other keys alone", () => {
    for (const key of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"]) {
      expect(shortcutForEvent({ key }), key).toBe("quick-symbol");
    }
    expect(quickSymbolSlot("0")).toBe(10);
    expect(quickSymbolSlot("4")).toBe(4);
    // Shifted digits, letters and named commands are unchanged.
    expect(shortcutForEvent({ key: "!" })).toBeNull();
    expect(quickSymbolSlot("a")).toBeNull();
    expect(quickSymbolSlot("10")).toBeNull();
    expect(shortcutForEvent({ key: "u" })).toBe("undo");
  });

  it("keeps typed digits in text fields and never steals browser chords", () => {
    const inTextField = {
      key: "4",
      target: { tagName: "INPUT", getAttribute: () => "text" } as unknown as EventTarget,
    };
    expect(shortcutForEvent(inTextField)).toBeNull();
    expect(shortcutForEvent({ key: "4", ctrlKey: true })).toBeNull();
    expect(shortcutForEvent({ key: "4", metaKey: true })).toBeNull();
    // A relation slider is not text entry, so the palette stays reachable.
    const onSlider = {
      key: "4",
      target: { tagName: "INPUT", getAttribute: () => "range" } as unknown as EventTarget,
    };
    expect(shortcutForEvent(onSlider)).toBe("quick-symbol");
  });

  it("walks exactly the palette order the hint promises and stops at the end", () => {
    for (const pack of ["algebra", "chem", "mech"] as const) {
      const symbols = symbolsFor(pack);
      for (let slot = 1; slot <= 10; slot += 1) {
        expect(symbolAtSlot(pack, slot), `${pack} slot ${slot}`).toEqual(symbols[slot - 1]);
      }
      expect(symbolAtSlot(pack, symbols.length + 1)).toBeNull();
      expect(symbolAtSlot(pack, 0)).toBeNull();
      expect(symbolAtSlot(pack, -1)).toBeNull();
    }
  });

  it("documents the digit row in the help table", () => {
    const rows = helpRows().filter((row) => row.keys.includes("1-9"));
    expect(rows).toHaveLength(1);
    expect(rows[0].action.toLowerCase()).toContain("palette");
  });

  it("authors x + 2 with digits only, then undoes the last insert", () => {
    // Algebra palette order: 1 x, 2 two, 3 minus, 4 plus, 5 equals.
    const authored = press(blank(), "142");
    const root = findNode(authored.tree, authored.tree.root);
    const values = (root?.children ?? []).map((id) => findNode(authored.tree, id)?.value);
    expect(values).toEqual(["x", "+", "2"]);
    expect(toAltText(authored.tree)).toMatch(/plus/i);

    const undone = reduce(authored, { type: "undo" }).state;
    const afterRoot = findNode(undone.tree, undone.tree.root);
    expect((afterRoot?.children ?? []).map((id) => findNode(undone.tree, id)?.value)).toEqual([
      "x",
      "+",
    ]);
  });

  it("reaches equals and the fraction bar, which no letter shortcut covers", () => {
    const equals = symbolAtSlot("algebra", 5);
    const fraction = symbolAtSlot("algebra", 6);
    expect(equals?.token).toBe("=");
    expect(fraction?.token).toBe("/");
    const withEquals = press(blank(), "5");
    // Alt text starts a sentence, so "Equals." is the expected capitalisation.
    expect(toAltText(withEquals.tree)).toMatch(/equals/i);
  });
});
