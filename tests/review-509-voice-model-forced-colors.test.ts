// Pass 509 — Voice model fields must stay legible in forced-colors mode.
//
// Pass 309 shipped the Settings > Voice model placeholder (#voice-api-key,
// disabled + masked + empty, optional model name, "Not connected" status) and
// pass 507 made the fieldset a keyboard stop. Both fields are `disabled`, and
// the dark-theme cue for that is `opacity: 0.55` on the input.
//
// Measured in Chromium (390x844, forcedColors: active) before this pass:
//   #voice-api-key  color rgb(96,0,0)  opacity 0.55  on a white Canvas
//   => effective rgb(168,115,115) on white = 3.91:1, below the 4.5:1
//   body-text floor (the system palette had already replaced the authored
//   colour, so the authored dimming was the only thing left lowering it).
// After the scoped rule: opacity 1, color GrayText, background Canvas,
// 1px GrayText border => rgb(96,0,0) on white = 14.02:1, and the disabled
// state is carried by the system GrayText colour plus the "Not connected"
// words rather than by transparency alone.
//
// This pass adds CSS only: no value, no storage, no network, no secret path,
// and the fields stay disabled and empty.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/** The forced-colors block that carries the Voice model legibility rule. */
function voiceForcedColorsBlock(): string {
  // Find the @media (forced-colors: active) block that actually contains the
  // Voice model disabled-field rule (an earlier dark-theme rule and an
  // earlier comment both mention the selector, so scan the media queries).
  const media = "@media (forced-colors: active)";
  let from = 0;
  for (;;) {
    const start = css.indexOf(media, from);
    expect(start, "a forced-colors block with the Voice model rule").toBeGreaterThan(-1);
    // The block ends at the matching closing brace of the @media rule.
    let depth = 0;
    let end = -1;
    for (let i = css.indexOf("{", start); i < css.length; i += 1) {
      if (css[i] === "{") depth += 1;
      else if (css[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          end = i + 1;
          break;
        }
      }
    }
    expect(end, "unterminated forced-colors block").toBeGreaterThan(-1);
    const block = css.slice(start, end);
    if (block.includes(".voice-model-field input:disabled")) return block;
    from = end;
  }
}

describe("pass 509: Voice model fields stay legible in forced-colors", () => {
  it("resets the disabled-field opacity to 1 inside a forced-colors block", () => {
    const block = voiceForcedColorsBlock();
    expect(block).toContain("@media (forced-colors: active)");
    expect(block).toMatch(/\.voice-model-field input:disabled\s*\{[^}]*opacity:\s*1\b/);
  });

  it("hands the disabled state to the system palette instead of transparency", () => {
    const block = voiceForcedColorsBlock();
    expect(block).toMatch(/\.voice-model-field input:disabled\s*\{[^}]*color:\s*GrayText/);
    expect(block).toMatch(/\.voice-model-field input:disabled\s*\{[^}]*background:\s*Canvas/);
    expect(block).toMatch(/\.voice-model-field input:disabled\s*\{[^}]*border:\s*1px solid GrayText/);
  });

  it("keeps the label and status notice in the system text colour", () => {
    const block = voiceForcedColorsBlock();
    expect(block).toMatch(/\.voice-model-field label[\s\S]*?color:\s*CanvasText/);
    expect(block).toMatch(/\.voice-model-field \.hint[\s\S]*?color:\s*CanvasText/);
  });

  it("leaves the dark-theme disabled styling in place outside forced colors", () => {
    // The authored 0.55 dimming is still the non-forced-colors cue.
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
    const midAt = html.indexOf('id="voice-model-id"');
    const midTag = html.slice(html.lastIndexOf("<", midAt), html.indexOf(">", midAt) + 1);
    expect(midTag).toMatch(/\bdisabled\b/);
    expect(midTag).not.toMatch(/\bvalue\s*=/);
    // The status still says Not connected — no fake success.
    expect(html).toContain("Not connected — no voice model is configured.");
  });

  it("does not touch the local typed and browser voice modes", () => {
    expect(html).toContain('id="voice-form"');
    expect(html).toContain('id="speak-equation"');
    expect(html).toContain('id="voice-text"');
  });
});
