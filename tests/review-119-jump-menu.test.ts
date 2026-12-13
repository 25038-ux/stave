/**
 * Pass 119: J opens a panel list, and its printed number is the destination.
 *
 * Measured before this change in headless Chromium against the built `dist/`:
 * from `#expression`, reaching the graph's Play button took 38 Tab presses, and
 * `J` did nothing (focus stayed on the insert button). The list lives in a
 * modal dialog that also owns digits while it is open, because digits are
 * already the palette inserter on the equation surface.
 *
 * These are static wiring checks; the 38 → 2 key measurement is a browser
 * observation recorded in decision.txt, not screen-reader evidence.
 */
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import mainSource from "../src/main.ts?raw";
import { shortcutForEvent } from "../src/ui/keys";
import { helpRows } from "../src/ui/describe";

function key(overrides: Partial<KeyboardEvent> & { key: string }): KeyboardEvent {
  return {
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    target: null,
    ...overrides,
  } as KeyboardEvent;
}

const PANELS = [
  ["1", "Equation surface", "expression"],
  ["2", "Graph and playback", "graph-panel"],
  ["3", "Export", "export-panel"],
  ["4", "Exact coordinates", "coordinate-table"],
  ["5", "Reading and feedback", "settings-panel"],
  ["6", "Instructor mirror", "mirror-section"],
] as const;

describe("review-119: panel quick-jump", () => {
  it("binds j and J without a command modifier", () => {
    expect(shortcutForEvent(key({ key: "j" }))).toBe("jump-panel");
    expect(shortcutForEvent(key({ key: "J", shiftKey: true }))).toBe("jump-panel");
    expect(shortcutForEvent(key({ key: "j", ctrlKey: true }))).toBeNull();
    expect(shortcutForEvent(key({ key: "j", metaKey: true }))).toBeNull();
  });

  it("prints one numbered button per destination, in jump order", () => {
    const dialog = html.slice(html.indexOf('id="jump-dialog"'), html.indexOf('id="help-dialog"'));
    for (const [slot, label, id] of PANELS) {
      expect(dialog).toContain(`data-jump="${slot}"`);
      expect(dialog).toContain(label);
      // Each panel destination exists and is programmatically focusable; the
      // equation surface is focused through its own cursor wiring.
      if (id !== "expression") {
        expect(html).toMatch(
          new RegExp(`id="${id}"[^>]*tabindex="-1"|tabindex="-1"[^>]*id="${id}"`),
        );
      }
    }
    const listed = dialog.match(/class="[^"]*jump-item/g) ?? [];
    expect(listed).toHaveLength(PANELS.length);
  });

  it("routes every printed number to its panel and closes the dialog", () => {
    for (const [slot, , id] of PANELS) {
      expect(mainSource).toContain(`{ slot: ${slot}, id: "${id}"`);
    }
    expect(mainSource).toContain("function jumpToPanel(slot: number): void");
    expect(mainSource).toContain("jumpToPanel(Number(item.dataset.jump))");
  });

  it("does not let digits or arrows leak to the surface while the list is open", () => {
    const gate = mainSource.slice(
      mainSource.indexOf("if (jumpDialog.open) {"),
      mainSource.indexOf("if (helpDialog.open) {"),
    );
    expect(gate).toContain("quickSymbolSlot(event.key)");
    expect(gate).toContain("closeJump()");
    // Everything else in the open dialog is swallowed before routing.
    expect(gate).toContain("return;");
    expect(gate).not.toContain("handleShortcut");
  });

  it("restores focus on Escape and Close, but not when a panel was chosen", () => {
    expect(mainSource).toContain("jumpFocus.remember(focusOrigin())");
    expect(mainSource).toContain('jumpDialog.addEventListener("close", () => {');
    expect(mainSource).toContain("if (jumpReturnFocus) returnJumpFocus();");
    expect(mainSource).toContain("jumpReturnFocus = false;");
  });

  it("documents J in the keyboard help", () => {
    const row = helpRows().find((entry) => entry.keys === "J");
    expect(row?.action).toContain("2 graph and playback");
    expect(row?.action).toContain("38 Tab presses");
  });
});
