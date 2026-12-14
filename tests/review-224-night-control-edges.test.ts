// Vitest stubs CSS imports to an empty string even with `?raw`, so the
// stylesheet is read from disk (same approach as review-51 and review-203).
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/**
 * Pass 224 (feature discovery) — hypothesis F128-1 "high-contrast palette".
 *
 * The reviewed packet only carries metadata, so no user study is claimed here.
 * What a browser did report on the built sheet, on the Night palette:
 *
 *   - `.workspace .button` / `.sidebar .button` / `.palette button` rested on a
 *     #1b1b29 fill inside a #0e0e16 panel, but every one of them was outlined in
 *     the hardcoded #55536a: 2.29:1 against its own fill, 2.59:1 against the
 *     panel.
 *   - The icon-only `#quick-stop` (label carried by a glyph, so the outline is
 *     the only thing that says "button") sat at 2.51:1 on its #12121a fill.
 *   - The pressed subject chip was signalled by a #363047 tint alone: 1.5:1
 *     against the #111019 tray.
 *
 * All three are WCAG 2.1 SC 1.4.11 boundaries and all three were under 3:1.
 * A contrast toggle would have been the wrong shape of fix (it would only help
 * people who find the setting); the palette itself now clears the bar. These
 * tests recompute the ratios from the raw stylesheet so a later darkening of
 * the Night palette cannot quietly undo the change.
 */

type Rgba = { r: number; g: number; b: number; a: number };

function rgba(literal: string): Rgba {
  const parts = literal
    .match(/rgba?\(([^)]+)\)/)![1]
    .split(/[,/\s]+/)
    .filter(Boolean)
    .map(Number);
  return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
}

const hex = (value: string): Rgba => ({
  r: parseInt(value.slice(1, 3), 16),
  g: parseInt(value.slice(3, 5), 16),
  b: parseInt(value.slice(5, 7), 16),
  a: 1,
});

function luminance({ r, g, b }: Rgba): number {
  const channel = (value: number) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Night sheet fills, read straight from the rules under test. */
const BUTTON_FILL = "#1b1b29";
const PANEL_FILL = "#0e0e16";
const QUICK_FILL = "#12121a";
const HOVER_FILL = "#38314e";
const CHIP_FILL = "#363047";
const TRAY_FILL = "#111019";

/** Reads the declaration block of a rule that starts with `selector`. */
function block(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`(?:^|\\n)${escaped}\\s*[,{]`));
  expect(match, `missing CSS rule ${selector}`).toBeTruthy();
  const open = css.indexOf("{", match!.index!);
  return css.slice(open + 1, css.indexOf("}", open));
}

/** A custom property's literal value, wherever the sheet first defines it. */
function token(name: string): string {
  const match = css.match(new RegExp(`${name}\\s*:\\s*(#[0-9a-fA-F]{6})`));
  expect(match, `missing token ${name}`).toBeTruthy();
  return match![1];
}

const edge = hex(token("--edge-night"));
const edgeHover = hex(token("--edge-night-hover"));
const buttonRule = block(".workspace .button,.sidebar .button,.workspace .palette button");
const hoverRule = block(
  ".workspace .button:hover,.sidebar .button:hover,.workspace .palette button:hover",
);
const quickRule = block(".quick-row button");
const chipRule = block("#subjects button[aria-pressed=true]");

describe("review-224: Night control boundaries clear 3:1", () => {
  it("outlines a resting button above 3:1 against its fill and the panel", () => {
    expect(buttonRule).toContain("border-color:var(--edge-night,#55536a)");
    expect(buttonRule).toContain(`background:${BUTTON_FILL}`);
    expect(contrast(edge, hex(BUTTON_FILL))).toBeGreaterThanOrEqual(3);
    expect(contrast(edge, hex(PANEL_FILL))).toBeGreaterThanOrEqual(3);
    // The measured values this pass: 3.76:1 on the fill, 4.25:1 on the panel.
    expect(contrast(edge, hex(BUTTON_FILL))).toBeCloseTo(3.76, 1);
  });

  it("keeps the boundary when the hover fill lifts under it", () => {
    expect(hoverRule).toContain(`background:${HOVER_FILL}`);
    expect(hoverRule).toContain("border-color:var(--edge-night-hover,#55536a)");
    expect(contrast(edgeHover, hex(HOVER_FILL))).toBeGreaterThanOrEqual(3);
    // The hovered edge is a step brighter than the resting one, so the lift in
    // fill colour cannot swallow the outline.
    expect(luminance(edgeHover)).toBeGreaterThan(luminance(edge));
    expect(contrast(edgeHover, hex(PANEL_FILL))).toBeGreaterThanOrEqual(3);
  });

  it("gives the icon-only stop button a visible outline", () => {
    expect(quickRule).toContain("var(--edge-night,#3a384b)");
    expect(contrast(edge, hex(QUICK_FILL))).toBeGreaterThanOrEqual(3);
  });

  it("signals the pressed subject chip with an edge, not a tint alone", () => {
    const ring = chipRule.match(/box-shadow:inset 0 0 0 1px (#[0-9a-fA-F]{6})/);
    expect(ring, "pressed chip lost its inset ring").toBeTruthy();
    const colour = hex(ring![1]);
    expect(contrast(colour, hex(CHIP_FILL))).toBeGreaterThanOrEqual(3);
    expect(contrast(colour, hex(TRAY_FILL))).toBeGreaterThanOrEqual(3);
    // A ring must not resize the chip or shift its neighbours.
    expect(chipRule).not.toMatch(/(?:^|;)border:/);
  });

  it("leaves the instructor mirror and the label ink untouched", () => {
    // The var() fallbacks are the exact literals the mirror used before, so a
    // reader surface that never gets --edge-night still paints as it did.
    expect(buttonRule).toContain("#55536a");
    expect(quickRule).toContain("#3a384b");
    expect(contrast(hex("#e7e5f6"), hex(BUTTON_FILL))).toBeGreaterThanOrEqual(4.5);
  });
});
