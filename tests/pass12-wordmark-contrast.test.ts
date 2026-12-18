// Pass 12 — the resting-stage wordmark and state line must clear WCAG AA
// contrast against the near-black stage.
//
// Test lab finding (design-low-contrast-text, desktop-1280x800): "White/grey
// text on #0a0a0a is under 4.5:1". The two text elements the cold-start stage
// paints over the near-black canvas are the `stave.` wordmark (`.brand h1`,
// with its `.wordmark-dot` period) and the one human `#state-line`.
//
// This test resolves the *effective* colour of both elements the way the
// cascade does on the night student surface — the last matching declaration
// wins, including `!important` — and measures it against the darkest and
// lightest near-black stage backgrounds. It fails on any token that drops
// below WCAG 2.1 SC 1.4.3's 4.5:1 for body text, so a future edit that dims
// the wordmark or the state line cannot silently regress readability.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/** Strip CSS comments so prose (which quotes hex codes) never matches a rule. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** Every top-level (non-@media) rule block, in source order. */
function ruleBlocks(source: string): Array<{ selector: string; body: string }> {
  const blocks: Array<{ selector: string; body: string }> = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    blocks.push({ selector: match[1].replace(/\s+/g, " ").trim(), body: match[2] });
  }
  return blocks;
}

/** The last `color:` declaration for any selector containing `needle`. */
function lastColor(needle: string): string | null {
  const source = stripComments(css);
  let found: string | null = null;
  const selectorPattern = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  for (const block of ruleBlocks(source)) {
    // Only night-theme rules (or unscoped rules) apply to the student surface;
    // a `html[data-contrast="high"]` override is checked separately by the
    // dedicated high-contrast tests and always paints pure white.
    if (block.selector.includes('data-contrast="high"')) continue;
    if (!selectorPattern.test(block.selector)) continue;
    const decls = block.body.split(";");
    for (const decl of decls) {
      const [, prop, value] = decl.match(/^\s*([\w-]+)\s*:\s*(.+?)\s*(!important)?\s*$/) ?? [];
      if (prop && prop.toLowerCase() === "color" && value) found = value.trim();
    }
  }
  return found;
}

/** sRGB relative luminance of a hex colour. */
function luminance(hex: string): number {
  const value = hex.replace("#", "");
  const channels = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255);
  const linear = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

/** WCAG 2.1 contrast ratio between two hex colours. */
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The near-black stage backgrounds the stage text sits on. */
const STAGE_BACKGROUNDS = ["#050508", "#0a0a0a", "#060609"];

const WORDMARK = ".brand h1";
const WORDMARK_DOT = ".wordmark-dot";
const STATE_LINE = "#state-line";

describe("pass 12 — wordmark and state line contrast on near-black", () => {
  const cases: Array<[string, string]> = [
    ["wordmark (.brand h1)", WORDMARK],
    ["wordmark dot (.wordmark-dot)", WORDMARK_DOT],
    ["resting state line (#state-line)", STATE_LINE],
  ];

  for (const [label, selector] of cases) {
    it(`${label} paints a colour at or above 4.5:1 on near-black`, () => {
      const colour = lastColor(selector);
      expect(colour, `a color declaration for ${selector}`).not.toBeNull();
      expect(colour!, "must be a plain hex colour so the ratio is measurable").toMatch(/^#[0-9a-fA-F]{6}$/);
      for (const bg of STAGE_BACKGROUNDS) {
        expect(
          contrast(colour!, bg),
          `${label} ${colour} on ${bg}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    });
  }

  it("keeps the wordmark at or above the #e5e5e5 floor named by the finding", () => {
    const colour = lastColor(WORDMARK);
    expect(luminance(colour!)).toBeGreaterThanOrEqual(luminance("#e5e5e5"));
  });
});
