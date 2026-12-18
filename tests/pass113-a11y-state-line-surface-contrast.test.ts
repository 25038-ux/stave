// Pass 113 (marker: a11y-audit-1) — the vision design critic flagged, at
// desktop-1280x800 and mobile-390x844, that the resting `#state-line`
// ("Your turn.") text "lacks sufficient contrast against dark background".
// The CSS colours were already #f7f5ff (>=16:1 on #050507, see pass 41), so
// the barrier is not the glyph colour: it is that the state line sits over
// the translucent visual-aid pop-up layer (`.visual-stage`, which is revealed
// by :hover/:focus-visible/data-state) with no opaque surface of its own, so
// the declared foreground/background pair is not the pair actually painted.
//
// Contract asserted here:
//   * `#state-line` (and its workspace override) paints an explicit opaque
//     background so the measured contrast pair is the real one.
//   * That background stays dark (luminance <= 0.004) so #f7f5ff keeps
//     >= 16:1.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "");
}

function ruleBlocks(source: string): Array<{ selector: string; body: string }> {
  const blocks: Array<{ selector: string; body: string }> = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    blocks.push({ selector: match[1].replace(/\s+/g, " ").trim(), body: match[2] });
  }
  return blocks;
}

function lastDecl(needle: string, prop: string): string | null {
  const source = stripComments(css);
  const pattern = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  let found: string | null = null;
  for (const block of ruleBlocks(source)) {
    if (block.selector.includes('data-contrast="high"')) continue;
    if (block.selector.includes("data-mirror")) continue;
    if (!pattern.test(block.selector)) continue;
    for (const decl of block.body.split(";")) {
      const [, name, value] = decl.match(/^\s*([\w-]+)\s*:\s*(.+?)\s*(!important)?\s*$/) ?? [];
      if (name && name.toLowerCase() === prop && value) found = value.trim();
    }
  }
  return found;
}

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const SELECTORS = [
  "#state-line",
  "#editor.workspace .compose #state-line",
];

describe("pass 113 a11y-audit-1: state line declares the surface it is painted on", () => {
  for (const selector of SELECTORS) {
    it(`${selector} paints an opaque dark background`, () => {
      const bg = lastDecl(selector, "background") ?? lastDecl(selector, "background-color");
      expect(bg, `${selector} has no background declaration`).toBeTruthy();
      expect(bg!).toMatch(/^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/);
      expect(luminance(bg!)).toBeLessThanOrEqual(0.004);
      const fg = lastDecl(selector, "color");
      expect(fg).toBeTruthy();
      expect(contrast(fg!, bg!)).toBeGreaterThanOrEqual(16);
    });
  }

  it("keeps the resting state line readable when the visual pop-up is revealed", () => {
    const source = stripComments(css);
    expect(source).toMatch(/#state-line\{[^}]*background:#08070e/);
    expect(source).toMatch(/#editor\.workspace \.compose #state-line \{[^}]*background: #08070e/);
  });
});
