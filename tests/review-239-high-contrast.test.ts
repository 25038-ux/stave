// Vitest stubs CSS imports, so the stylesheet is read from disk (review-26).
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import type { StorageLike } from "../src/ui/state";
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  readSettings,
  saveState,
  validateSettings,
} from "../src/ui/state";
import { createAppState, reduce } from "../src/ui/app";

/**
 * Review 239 — high contrast reading mode (public hypothesis F128-1).
 *
 * The hypothesis asked for a high-contrast symbol palette. A palette alone
 * leaves the expression, the plot, the keys and the control edges at the same
 * dim values, so this pass implements the reading preference the palette was
 * standing in for: one persisted `highContrast` boolean, published as
 * `data-contrast` on <html>, repainting the sheet, palette, plot and edges in
 * black/white/yellow. Presentation only: never in the tree, speech or exports.
 */

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const mainSource = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const appSource = readFileSync(new URL("../src/ui/app.ts", import.meta.url), "utf8");

function memoryStorage(): StorageLike & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
}

/** WCAG 2.1 relative luminance and contrast, applied to the declared literals. */
function luminance(hex: string): number {
  const clean = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
  const channel = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}
function contrast(foreground: string, background: string): number {
  const [a, b] = [luminance(foreground), luminance(background)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

// The literals the high-contrast block declares, read out of the stylesheet so
// the test fails if the block is edited back to a low-contrast value.
function literal(declaration: string): string {
  const match = new RegExp(`${declaration}\\s*;?`).exec(css);
  const value = match ? /#([0-9a-f]{6})/i.exec(match[0]) : null;
  if (!value) throw new Error(`missing colour for ${declaration}`);
  return `#${value[1]}`;
}

describe("review-239: high contrast is a validated, persisted preference", () => {
  it("defaults to off and survives a payload written before the field existed", () => {
    expect(DEFAULT_SETTINGS.highContrast).toBe(false);
    const legacy = validateSettings({
      announcementMode: "screen-reader",
      register: "verbose",
      speechSpeed: 1.3,
    });
    expect(legacy.highContrast).toBe(false);
    // Anything that is not a boolean falls back to the documented default,
    // including the string "on" a hand-written store might carry.
    expect(validateSettings({ highContrast: "on" }).highContrast).toBe(false);
    expect(validateSettings({ highContrast: 1 }).highContrast).toBe(false);
    expect(validateSettings({ highContrast: true }).highContrast).toBe(true);
    expect(validateSettings({ highContrast: false }).highContrast).toBe(false);
  });

  it("returns the chosen mode after a reload", () => {
    const store = memoryStorage();
    expect(saveState(store, { settings: { ...DEFAULT_SETTINGS, highContrast: true } })).toBe(true);
    expect(readSettings(store).highContrast).toBe(true);
    const stored = JSON.parse(store.values.get(SETTINGS_KEY) ?? "{}") as {
      highContrast?: boolean;
    };
    expect(stored.highContrast).toBe(true);
    expect(readSettings(memoryStorage()).highContrast).toBe(false);
  });

  it("announces the new mode alone and leaves the document untouched", () => {
    const state = createAppState();
    const on = reduce(state, { type: "settings", patch: { highContrast: true } });
    expect(on.state.settings.highContrast).toBe(true);
    expect(on.announcement?.text).toBe("High contrast on.");
    expect(on.state.speechLine).toBe(on.announcement?.text);
    expect(on.state.tree).toBe(state.tree);
    expect(on.state.cursor).toEqual(state.cursor);
    expect(on.state.history).toHaveLength(state.history.length);
    const off = reduce(on.state, { type: "settings", patch: { highContrast: false } });
    expect(off.announcement?.text).toBe("High contrast off.");
    // A patch of junk cannot switch the mode on.
    const junk = reduce(state, {
      type: "settings",
      patch: { highContrast: "yes" as unknown as boolean },
    });
    expect(junk.state.settings.highContrast).toBe(false);
  });
});

describe("review-239: the control and the stylesheet are wired end to end", () => {
  it("offers a native checkbox inside the reading settings panel", () => {
    expect(html).toMatch(/<input\s+id="contrast-toggle"\s+type="checkbox"\s*\/>/);
    expect(html).toMatch(/<label\s+for="contrast-toggle">High contrast reading mode<\/label>/);
    // The checkbox lives in the settings panel, not in a hidden fixture.
    const panel = /<section[^>]+id="settings-panel"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
    expect(panel).toContain("contrast-toggle");
  });

  it("publishes data-contrast from the setting and listens for the checkbox", () => {
    expect(mainSource).toContain("publishHighContrast");
    expect(mainSource).toMatch(
      /setAttribute\("data-contrast",\s*value\s*\?\s*"high"\s*:\s*"standard"\)/,
    );
    expect(mainSource).toContain('el<HTMLInputElement>("contrast-toggle").checked');
    expect(mainSource).toContain('"contrast-toggle").addEventListener("change"');
    expect(mainSource).toContain("patch: { highContrast:");
    // The patch is validated through the one reducer path.
    expect(appSource).toContain("patch.highContrast !== undefined");
  });

  it("keys one override block off the published attribute, after the Night sheet", () => {
    const blockAt = css.indexOf('html[data-contrast="high"] {');
    const nightSheetAt = css.indexOf('html:not([data-mirror]) body {background:#050508');
    expect(blockAt).toBeGreaterThan(-1);
    expect(nightSheetAt).toBeGreaterThan(-1);
    // Later in the file, so the block wins against the equal-specificity
    // Night Sky rules without !important.
    expect(blockAt).toBeGreaterThan(nightSheetAt);
    // The designed view is untouched when the attribute is absent.
    expect(css).not.toMatch(/^html\s*\{[^}]*--ink:\s*#fff/m);
  });

  it("declares colours that clear AA text and non-text contrast on black", () => {
    const background = literal("--canvas: #000000");
    expect(background.toLowerCase()).toBe("#000000");
    for (const [declaration, minimum] of [
      ["--ink: #ffffff", 7],
      ["--accent: #ffe45c", 7],
      ["--structure: #7ff0e0", 7],
      ["--ink-faint: #e8e8e8", 7],
      ["--hairline: #ffffff", 3],
    ] as const) {
      const ratio = contrast(literal(declaration), background);
      expect(ratio, declaration).toBeGreaterThanOrEqual(minimum);
    }
  });
});

describe("review-239: selection ink stays readable when the accent is the background", () => {
  // Found by a browser sweep of all 255 visible text leaves: the yellow
  // selected node kept the Night sheet's light token ink, giving 1.27:1.
  const selector = 'html[data-contrast="high"] #expression .m-node[data-selected="true"] *';
  const at = css.indexOf(selector);

  it("forces dark ink on every descendant of the selected node", () => {
    expect(at).toBeGreaterThan(-1);
    expect(css.slice(at, at + 320)).toContain("color: #000000");
    expect(contrast("#000000", literal("--accent: #ffe45c"))).toBeGreaterThanOrEqual(7);
  });

  it("explains why the override is needed: the Night token ink fails on the accent", () => {
    for (const ink of ["#c3bcdc", "#e7ddff"]) {
      expect(contrast(ink, literal("--accent: #ffe45c"))).toBeLessThan(4.5);
    }
  });
});
