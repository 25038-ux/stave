// Pass 511 — the Voice model placeholder hints must stay readable.
//
// Pass 309 shipped the Settings > Voice model placeholder (#voice-api-key,
// disabled + masked + empty, optional model name, "Not connected" status) and
// pass 507 made the fieldset a keyboard stop. Both fields are `disabled`, and
// the dark-theme cue for that is `opacity: 0.55` on the input.
//
// Measured in Chromium (390x844, default dark theme) before this pass:
//   #voice-api-key  placeholder rgb(117,117,117) at opacity 0.55 over the
//                   field fill rgb(9,10,12)  => effective rgb(69,69,71) = 2.06:1
//   #voice-model-id placeholder rgb(117,117,117) at opacity 0.55 over the
//                   field fill rgb(21,21,31)  => effective rgb(74,74,78) = 2.05:1
// Both are below the 4.5:1 body-text floor: the "No API key in the browser"
// and "Optional model name" hints were effectively unreadable. No ::placeholder
// rule existed for these fields (only #voice-text had one).
//
// After the scoped rule the placeholder computes to rgb(220,220,235) at
// opacity 1, so with the element's 0.55 dimming it lands at 4.88:1 (key) and
// 4.81:1 (model name) in the default theme, and 4.88:1 / 4.81:1 in the
// high-contrast theme. The disabled state is still carried by the dimming, the
// not-allowed cursor and the "Not connected" status words.
//
// This pass adds CSS only: no value, no storage, no network, no secret path,
// and the fields stay disabled and empty.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/** The scoped placeholder rule for the Voice model fields. */
function placeholderRule(): string {
  const match = css.match(/\.voice-model-field input::placeholder\s*\{[^}]*\}/);
  expect(match, "a .voice-model-field input::placeholder rule").not.toBeNull();
  return match![0];
}

/** sRGB relative luminance of a hex colour, for the contrast arithmetic. */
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

/** Composite a hex foreground over a hex background at the given alpha. */
function over(fg: string, bg: string, alpha: number): string {
  const parse = (hex: string) => [0, 2, 4].map((i) => parseInt(hex.replace("#", "").slice(i, i + 2), 16));
  const [f, b] = [parse(fg), parse(bg)];
  const mixed = f.map((c, i) => Math.round(c * alpha + b[i] * (1 - alpha)));
  return `#${mixed.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

describe("pass 511: the Voice model placeholder hints stay readable", () => {
  it("scopes a placeholder colour rule to the Voice model fields only", () => {
    const rule = placeholderRule();
    expect(rule).toMatch(/color:\s*#[0-9a-fA-F]{6}/);
    expect(rule).toMatch(/opacity:\s*1\b/);
    // Scoped: the rule must not leak onto every input in the app.
    expect(css).not.toMatch(/(^|\n)\s*input::placeholder\s*\{/);
  });

  it("clears 4.5:1 after the disabled 0.55 dimming on both field fills", () => {
    const rule = placeholderRule();
    const colour = rule.match(/color:\s*(#[0-9a-fA-F]{6})/)![1];
    // Field fills measured in Chromium: the key field composites to rgb(9,10,12)
    // and the model-name field is rgb(21,21,31).
    const keyFill = "#090a0c";
    const modelFill = "#15151f";
    expect(contrast(over(colour, keyFill, 0.55), keyFill)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(over(colour, modelFill, 0.55), modelFill)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the disabled cue: the 0.55 dimming and not-allowed cursor are untouched", () => {
    expect(css).toMatch(/\.voice-model-field input:disabled\s*\{[^}]*opacity:\s*0\.55/);
    expect(css).toMatch(/\.voice-model-field input:disabled\s*\{[^}]*cursor:\s*not-allowed/);
  });

  it("adds no value, storage or secret path: fields stay disabled and empty", () => {
    const keyAt = html.indexOf('id="voice-api-key"');
    expect(keyAt).toBeGreaterThan(-1);
    const keyTag = html.slice(html.lastIndexOf("<", keyAt), html.indexOf(">", keyAt) + 1);
    expect(keyTag).toMatch(/\bdisabled\b/);
    expect(keyTag).toMatch(/type="password"/);
    expect(keyTag).not.toMatch(/\bvalue\s*=/);
    expect(keyTag).toMatch(/placeholder="No API key in the browser"/);
    const midAt = html.indexOf('id="voice-model-id"');
    const midTag = html.slice(html.lastIndexOf("<", midAt), html.indexOf(">", midAt) + 1);
    expect(midTag).toMatch(/\bdisabled\b/);
    expect(midTag).not.toMatch(/\bvalue\s*=/);
    expect(midTag).toMatch(/placeholder="Optional model name"/);
    // The status still says Not connected — no fake success.
    expect(html).toContain("Not connected — no voice model is configured.");
  });

  it("does not touch the local typed and browser voice modes", () => {
    expect(html).toContain('id="voice-form"');
    expect(html).toContain('id="speak-equation"');
    expect(html).toContain('id="voice-text"');
  });
});
