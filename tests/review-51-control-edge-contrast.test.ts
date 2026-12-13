// Vitest 4 stubs CSS imports to an empty string even with `?raw`, so the
// stylesheet is read from disk. The shared tsconfig lists only vitest globals
// in "types", so node:fs is untyped here.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/**
 * Pass 51: control edges carried the same 12% ink as section dividers, which
 * measures 1.3:1 against the panel fill and 2.0:1 on the palette chips. A
 * border is often the only thing that says "this is a field / a button / a
 * key", so WCAG 2.1 SC 1.4.11 (non-text contrast) asks for 3:1. These tests
 * recompute the ratios from the raw stylesheet so a later darkening of the
 * palette cannot quietly undo the fix.
 */

type Rgba = { r: number; g: number; b: number; a: number };

const CANVAS: Rgba = { r: 8, g: 9, b: 11, a: 1 };

function rgba(literal: string): Rgba {
  const parts = literal
    .match(/rgba?\(([^)]+)\)/)![1]
    .split(/[,/\s]+/)
    .filter(Boolean)
    .map(Number);
  return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
}

/** Composites `top` over an opaque `base`, the way the browser paints alpha. */
function over(top: Rgba, base: Rgba): Rgba {
  return {
    r: top.r * top.a + base.r * (1 - top.a),
    g: top.g * top.a + base.g * (1 - top.a),
    b: top.b * top.a + base.b * (1 - top.a),
    a: 1,
  };
}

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

const hex = (value: string): Rgba => rgba(
  `rgba(${parseInt(value.slice(1, 3), 16)},${parseInt(value.slice(3, 5), 16)},${parseInt(value.slice(5, 7), 16)},1)`,
);

/** Reads a custom property's fallback value out of `:root`. */
function token(name: string): Rgba {
  const match = css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6}|rgba?\\([^)]*\\))`));
  expect(match, `missing token ${name}`).toBeTruthy();
  const value = match![1];
  return value.startsWith("#") ? hex(value) : rgba(value);
}

/** Matches the rule that *starts* with this selector, so `.field-row input[...]`
 *  is not mistaken for the shared field rule. */
function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`(?:^|\\n)${escaped}\\s*[,{]`));
  expect(match, `missing CSS rule ${selector}`).toBeTruthy();
  const open = css.indexOf("{", match!.index!);
  const close = css.indexOf("}", open);
  return css.slice(open + 1, close);
}

/** The panel fill as painted: --panel over the canvas. */
const panelFill = over(token("--panel"), token("--canvas"));
const raisedFill = over(token("--panel-raised"), panelFill);

describe("control edges clear the 3:1 non-text contrast bar", () => {
  // Borders are translucent, so every comparison is against the painted blend.
  const divider = over(token("--hairline"), panelFill);
  const edge = over(token("--edge-control"), panelFill);

  it("keeps dividers quiet but gives controls their own edge token", () => {
    expect(contrast(divider, panelFill)).toBeLessThan(2);
    expect(contrast(edge, panelFill)).toBeGreaterThanOrEqual(3);
  });

  it("draws the text fields, buttons and key caps with that edge", () => {
    for (const selector of ['input[type="text"]', ".button", "kbd"]) {
      expect(rule(selector), `${selector} lost the accessible edge`).toContain(
        "border: 1px solid var(--edge-control)",
      );
    }
  });

  it("stays above 3:1 inside a field fill and on a raised key cap", () => {
    const fieldFill = over(rgba("rgba(8, 9, 11, 0.7)"), panelFill);
    for (const surface of [fieldFill, raisedFill]) {
      expect(contrast(over(token("--edge-control"), surface), surface)).toBeGreaterThanOrEqual(3);
    }
  });

  it("lifts the palette chips, which carried the weakest outline", () => {
    const border = rule(".palette button").match(/border:\s*1px solid ([^;]+);/)![1];
    expect(contrast(over(rgba(border), panelFill), panelFill)).toBeGreaterThanOrEqual(3);
  });

  it("keeps the graph axes legible as content, not as chrome", () => {
    const stroke = rule("#graph .axis").match(/stroke:\s*([^;]+);/)![1];
    const graphFill = over(rgba("rgba(8, 9, 11, 0.55)"), panelFill);
    const axis = contrast(over(rgba(stroke), graphFill), graphFill);
    expect(axis).toBeGreaterThanOrEqual(3);
    // Grid lines stay subordinate to the axes they support.
    const grid = rule("#graph .grid").match(/stroke:\s*([^;]+);/)![1];
    expect(contrast(over(rgba(grid), graphFill), graphFill)).toBeLessThan(axis);
  });
});
