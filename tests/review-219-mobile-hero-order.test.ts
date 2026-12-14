// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/**
 * Pass 219 visual hierarchy, measured in built dist/ in headless Chromium
 * 160.0.8195.19 at 320x640 (Playwright 1.66.0).
 *
 * Before: #earth (the decorative, aria-hidden atlas canvas) was the first
 * in-flow child at the narrow breakpoint. Its 184 px band pushed the equation
 * hero to y=436; the voice form began at y=591, so the primary audio control
 * only just reached the first 640 px viewport. After: only visual order
 * changes, with the equation first (hero y=255), the reading footer second
 * (y=543) and the same atlas third (y=620). The voice form now ends at y=482,
 * inside the first viewport, and document scrollWidth still equals the 320 px
 * viewport. No markup, focus target, accessible name or handler moved.
 *
 * npm test has no layout engine, so this file pins the CSS ordering contract
 * that produced that measurement; the browser screenshot and reads stay the
 * evidence for the geometry itself.
 */

/** Body of a top-level media query, read with brace matching. */
function mediaBlock(header: string): string {
  const start = css.indexOf(header);
  expect(start, `missing media query ${header}`).toBeGreaterThanOrEqual(0);
  const open = css.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  throw new Error(`unterminated media query ${header}`);
}

/** Declarations for one exact selector inside a block. */
function declarations(block: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, "m").exec(block);
  expect(match, `${selector} must be declared in this block`).not.toBeNull();
  return match?.[1] ?? "";
}

describe("narrow screens meet the equation before the decorative atlas", () => {
  const narrow = mediaBlock("@media(max-width:52rem)");

  it("stacks the sheet so visual order can follow reading priority", () => {
    const sheet = declarations(narrow, ".equation-sheet");
    expect(sheet).toMatch(/display:\s*flex/);
    expect(sheet).toMatch(/flex-direction:\s*column/);
  });

  it("orders compose, reading footer, then the aria-hidden canvas", () => {
    expect(declarations(narrow, ".compose")).toMatch(/order:\s*1\b/);
    expect(declarations(narrow, ".equation-footer")).toMatch(/order:\s*2\b/);
    const earth = declarations(narrow, "#earth");
    expect(earth).toMatch(/order:\s*3\b/);
    // The art is moved, not removed: it must still render at full width.
    expect(earth).toMatch(/display:\s*block/);
    expect(earth).not.toMatch(/display:\s*none/);
    expect(earth).toMatch(/width:\s*100%/);
  });

  it("leaves the wide-screen absolute backdrop untouched", () => {
    const wide = /#earth\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(wide).toMatch(/position:\s*absolute/);
    expect(wide).not.toMatch(/order:/);
  });

  it("keeps the canvas out of the reading and focus order", () => {
    const canvas = /<canvas id="earth"[^>]*>/.exec(html)?.[0] ?? "";
    expect(canvas).toContain('aria-hidden="true"');
    expect(canvas).not.toContain("tabindex");
    // It remains a direct child of the sheet, so the visual `order` is the
    // only thing that moves. If it were moved in the DOM, the measured hero
    // position in this comment would no longer describe the document.
    const earthAt = html.indexOf('id="earth"');
    const composeAt = html.indexOf('<div class="compose">');
    const footerAt = html.indexOf('<div class="equation-footer">');
    expect(earthAt).toBeGreaterThanOrEqual(0);
    expect(earthAt).toBeLessThan(composeAt);
    expect(composeAt).toBeLessThan(footerAt);
  });
});
