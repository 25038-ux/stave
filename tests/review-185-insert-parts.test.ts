/**
 * Pass 185 (feature discovery). Reviewed hypotheses F104-1 (high-contrast
 * toggle), F102-1 (vibration on insert) and F102-2 (operation haptics):
 *
 * - F104-1 deferred: the workspace is already ink-on-bone (measured in
 *   Chromium: #expression rgb(16,31,44) on rgb(250,248,236), about 15:1) and
 *   axe reports no findings, so a toggle would be visual churn without a
 *   measured deficit. A full contrast table is the follow-up, not a claim.
 * - F102-1 is already shipped: src/core/haptic.ts fires a class per structural
 *   move, with the #haptic-chip visual fallback and #haptic-support text.
 * - F102-2 cannot be verified here (headless Chromium reports
 *   navigator.maxTouchPoints 0 and no vibration hardware), so claiming that a
 *   pattern is perceptible would be invented evidence.
 *
 * The gap measured instead: the Insert node select is the only route to a
 * structural part and sits after the whole equation in the tab order — 18 Tab
 * presses from #expression to #kind-select, 19 to #insert-button, and no key
 * reached either. This pass extends the existing X picker (pass 182) with a
 * part mode opened by Shift+I: same combobox, same Enter path, same reducer
 * action as the Insert button, so history, validation and the announcement are
 * shared. These tests pin the search contract, the mode wiring and the key
 * routing. Browser behaviour was exercised separately; no screen-reader or
 * human timing data is claimed here.
 */
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import mainSource from "../src/main.ts?raw";
import { INSERTABLE_KINDS } from "../src/ui/view";
import { helpRows } from "../src/ui/describe";
import { isTextEntryTarget, shortcutForEvent } from "../src/ui/keys";
import {
  INSERT_PARTS,
  partOptionLabel,
  partSearchSummary,
  searchParts,
} from "../src/ui/insert-search";

const key = (k: string, extra: Record<string, unknown> = {}) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...extra,
});

describe("review-185: the part list matches the Insert node select", () => {
  it("offers every insertable kind, in the select's order, with the same label", () => {
    expect(INSERT_PARTS.map((p) => p.kind)).toEqual(INSERTABLE_KINDS.map((k) => k.value));
    expect(INSERT_PARTS.map((p) => p.label)).toEqual(INSERTABLE_KINDS.map((k) => k.label));
  });

  it("returns every part for an empty or whitespace-only query, as a copy", () => {
    expect(searchParts("")).toEqual(INSERT_PARTS);
    expect(searchParts("   ")).toEqual(INSERT_PARTS);
    const copy = searchParts("");
    copy.reverse();
    expect(INSERT_PARTS[0].kind).toBe("Term");
  });

  it("finds a part by its visible name, ignoring case and padding", () => {
    expect(searchParts("frac").map((p) => p.kind)).toEqual(["Frac"]);
    expect(searchParts("FRACTION").map((p) => p.kind)).toEqual(["Frac"]);
    expect(searchParts("  root  ").map((p) => p.kind)).toEqual(["Root"]);
    expect(searchParts("greek").map((p) => p.kind)).toEqual(["Greek"]);
  });

  it("answers the words a reader types for a structure, not just its label", () => {
    expect(searchParts("power").map((p) => p.kind)).toEqual(["Sup"]);
    expect(searchParts("radical").map((p) => p.kind)).toEqual(["Root"]);
    expect(searchParts("parentheses").map((p) => p.kind)).toContain("Group");
    expect(searchParts("numerator").map((p) => p.kind)).toContain("Frac");
    expect(searchParts("reaction").map((p) => p.kind)).toContain("Arrow");
  });

  it("requires every term to match, so a longer query narrows rather than widens", () => {
    expect(searchParts("fraction denominator").map((p) => p.kind)).toEqual(["Frac"]);
    expect(searchParts("fraction power")).toEqual([]);
    expect(searchParts("zzz")).toEqual([]);
  });

  it("keeps select order when several parts match, rather than re-ranking", () => {
    const matched = searchParts("value");
    expect(matched.map((p) => p.kind)).toEqual(["Term", "Delim"]);
  });
});

describe("review-185: the part list speaks what it shows", () => {
  it("names the option with its label and role", () => {
    expect(partOptionLabel(searchParts("frac")[0])).toBe("Fraction, structural part");
  });

  it("states the count, the query and the empty state for the live region", () => {
    expect(partSearchSummary("", 0, INSERT_PARTS.length)).toBe(
      `${INSERT_PARTS.length} parts can be inserted. Type part of a name such as fraction or root, then press Enter.`,
    );
    expect(partSearchSummary("frac", 1, INSERT_PARTS.length)).toBe(
      '1 part match "frac". Enter inserts the highlighted one.',
    );
    expect(partSearchSummary("s", 2, INSERT_PARTS.length)).toContain('2 parts match "s"');
    expect(partSearchSummary("zzz", 0, INSERT_PARTS.length)).toBe(
      'No part matches "zzz". Change the query to see every part again.',
    );
  });

  it("caps a pasted query so the polite live region cannot announce it in full", () => {
    // Same contract as the symbol picker after pass 184: 40 characters then a
    // count, so a long paste is bounded.
    const summary = partSearchSummary("fraction ".repeat(80), 0, INSERT_PARTS.length);
    expect(summary.length).toBeLessThan(160);
    expect(summary).toContain("characters");
  });
});

describe("review-185: Shift+I routes to the part mode and I keeps its meaning", () => {
  it("maps Shift+I to insert-part and plain I to position", () => {
    expect(shortcutForEvent(key("I", { shiftKey: true }))).toBe("insert-part");
    expect(shortcutForEvent(key("I"))).toBe("position");
    expect(shortcutForEvent(key("i"))).toBe("position");
  });

  it("leaves browser chords and text fields alone", () => {
    expect(shortcutForEvent(key("I", { shiftKey: true, ctrlKey: true }))).toBeNull();
    expect(shortcutForEvent(key("I", { shiftKey: true, metaKey: true }))).toBeNull();
    expect(shortcutForEvent(key("I", { shiftKey: true, altKey: true }))).toBeNull();
    expect(
      isTextEntryTarget({
        tagName: "input",
        getAttribute: (name: string) => (name === "type" ? "text" : null),
        isContentEditable: false,
      } as unknown as EventTarget),
    ).toBe(true);
  });
});

describe("review-185: one picker, two vocabularies", () => {
  it("reuses the combobox and names its field for each mode", () => {
    const dialog = html.slice(html.indexOf('id="symbol-dialog"'));
    expect(dialog).toContain('id="symbol-field-label"');
    expect(dialog).toContain('role="combobox"');
    expect(dialog).toContain('role="listbox"');
    expect(dialog).toContain('role="status"');
  });

  it("puts the key beside the Insert controls for discoverability", () => {
    const panel = html.slice(html.indexOf('id="kind-select"') - 400, html.indexOf('id="history-hint"'));
    expect(panel).toContain('aria-describedby="insert-hint"');
    expect(panel).toContain("Shift");
    expect(panel).toContain("fraction");
  });

  it("wires the mode through the same reducer action as the Insert button", () => {
    expect(mainSource).toContain('showSymbolPicker("part")');
    expect(mainSource).toContain('showSymbolPicker("symbol")');
    expect(mainSource).toContain('apply({ type: "insert", kind: part.kind })');
    // Enter must choose by mode; a part query must never insert a symbol.
    expect(mainSource).toContain('if (pickerMode === "part")');
    expect(mainSource).toContain("activePart()");
    // The dialog's static copy is rewritten so the open list is described truthfully.
    expect(mainSource).toContain('heading: "Insert a part"');
    expect(mainSource).toContain('label: "Part name"');
    // The picker still owns its letters while open.
    expect(mainSource).toContain("if (symbolDialog.open) {");
  });

  it("documents Shift+I next to X in the help panel", () => {
    const row = helpRows().find((r) => r.keys === "Shift+I");
    expect(row).toBeDefined();
    expect(row?.action).toMatch(/part/i);
    expect(row?.action).toMatch(/Escape/);
    expect(row?.action).toMatch(/18 Tab/);
  });
});
