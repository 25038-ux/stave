// Pass 41 (marker: visual-contrast-plus) — the resting stage text must be
// unmistakably high-contrast on near-black.
//
// Measured by the vision design critic (critic.json 02:40Z):
//   design-low-contrast-text  "Body text fails WCAG contrast on near-black"
//   design-orb-low-contrast   "Wordmark and state line fail contrast on near-black"
//   design-wordmark-contrast  "Wordmark accent dot may be too small to perceive"
// Before this pass the CSS painted `#state-line{color:#d9d5ec}` and
// `#editor.workspace .compose #state-line{color:#cfc9e6}` (≈13.6:1 / 12.4:1 on
// #050507 — passing AA but dim in the vision read), `.brand h1{color:#EDEDF2}`,
// and a tiny `.wordmark-dot{color:#B0793F}` (3.9:1 and too small to perceive).
//
// The contract after this pass:
//   * #state-line and its compose override paint #f7f5ff at weight 600, 1rem
//     (>= 16:1 on #050507)
//   * .brand h1 paints #ffffff (>= 7:1)
//   * .wordmark-dot paints #f0b970 with a >= 12px / 1.15em glyph box
//   * small/helper text on the resting + workspace stage (#status,
//     .assistant-label, #speech-info, #topic-line, muted helper text) is at
//     least 4.5:1 against the near-black stage
//   * high-contrast mode and reduced-motion rules keep winning
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** Every rule block (including @media-nested ones), in source order. */
function ruleBlocks(source: string): Array<{ selector: string; body: string }> {
  const blocks: Array<{ selector: string; body: string }> = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    blocks.push({ selector: match[1].replace(/\s+/g, " ").trim(), body: match[2] });
  }
  return blocks;
}

/** Last declaration of `prop` for any night-theme rule containing `needle`. */
function lastDecl(needle: string, prop: string): string | null {
  const source = stripComments(css);
  let found: string | null = null;
  const pattern = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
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

/** The `color` inside a `font:` shorthand, e.g. `font: 500 1rem/1.4 sans` -> null. */
function lastColor(needle: string): string | null {
  const direct = lastDecl(needle, "color");
  if (direct) return direct;
  const shorthand = lastDecl(needle, "font") ?? "";
  return shorthand.match(/#[0-9a-fA-F]{3,8}/)?.[0] ?? null;
}

function luminance(hex: string): number {
  const value = hex.replace("#", "");
  const channels = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255);
  const linear = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const STAGE_BACKGROUNDS = ["#050508", "#050507", "#060609"];

describe("pass 41 — visual-contrast-plus on the resting stage", () => {
  it("paints #state-line at >= 16:1 with weight 600 and 1rem size", () => {
    const colour = lastColor("#state-line");
    expect(colour?.toLowerCase()).toBe("#f7f5ff");
    for (const bg of STAGE_BACKGROUNDS) {
      expect(contrast(colour!, bg), `#state-line ${colour} on ${bg}`).toBeGreaterThanOrEqual(16);
    }
    const font = lastDecl("#state-line", "font") ?? "";
    expect(font).toMatch(/\b600\b/);
    expect(font).toMatch(/\b1rem\b/);
  });

  it("paints the workspace compose state line at >= 16:1 with weight 600", () => {
    const colour = lastColor("#editor.workspace .compose #state-line");
    expect(colour?.toLowerCase()).toBe("#f7f5ff");
    for (const bg of STAGE_BACKGROUNDS) {
      expect(contrast(colour!, bg)).toBeGreaterThanOrEqual(16);
    }
    const font = lastDecl("#editor.workspace .compose #state-line", "font") ?? "";
    expect(font).toMatch(/\b600\b/);
    expect(font).toMatch(/\b1rem\b/);
  });

  it("paints the wordmark pure white at >= 7:1", () => {
    const colour = lastColor(".brand h1");
    expect(colour?.toLowerCase()).toBe("#ffffff");
    for (const bg of STAGE_BACKGROUNDS) {
      expect(contrast(colour!, bg)).toBeGreaterThanOrEqual(7);
    }
  });

  it("makes the wordmark accent dot perceptible: #f0b970, >= 12px / 1.15em", () => {
    const colour = lastColor(".wordmark-dot");
    expect(colour?.toLowerCase()).toBe("#f0b970");
    for (const bg of STAGE_BACKGROUNDS) {
      expect(contrast(colour!, bg), `dot ${colour} on ${bg}`).toBeGreaterThanOrEqual(7);
    }
    const size = lastDecl(".wordmark-dot", "font-size") ?? "";
    expect(size).toMatch(/1\.15em|1[2-9]px|2\dpx/);
    const minSize = lastDecl(".wordmark-dot", "min-width") ?? "";
    expect(minSize).toMatch(/1[2-9]px|2\dpx/);
  });

  it("keeps small helper text at or above 4.5:1 on the near-black stage", () => {
    const small: Array<[string, string]> = [
      ["#status", "#status"],
      [".assistant-label", ".assistant-label"],
      ["#speech-info", "#speech-info"],
      ["#topic-line", "#topic-line"],
      [".tagline", ".tagline"],
      ["#voice-note", "#voice-note"],
    ];
    for (const [label, selector] of small) {
      const colour = lastColor(selector);
      if (!colour) continue;
      expect(colour, `${label} must be a plain hex colour`).toMatch(/^#[0-9a-fA-F]{6}$/);
      for (const bg of STAGE_BACKGROUNDS) {
        expect(contrast(colour!, bg), `${label} ${colour} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("keeps the high-contrast and reduced-motion rules intact", () => {
    const source = stripComments(css);
    expect(source).toMatch(/html\[data-contrast="high"\] #editor\.workspace \.compose #state-line \{ color: #ffffff; \}/);
    expect(source).toMatch(/html\[data-contrast="high"\] \.wordmark-dot \{ color: #ffe45c; \}/);
    expect(source).toMatch(/prefers-reduced-motion/);
  });

  it("carries the visual-contrast-plus marker in the owning stylesheet", () => {
    expect(css).toContain("visual-contrast-plus");
  });
});
