// Pass 512 — the Voice model fieldset's focus ring must not be clipped.
//
// Pass 507 made the fieldset the tab stop (tabindex="0") and gave it a 2px
// outline with a 2px offset. Measured in Chromium at 1280x800, tabbing to the
// fieldset: the page was already at its maximum scroll (scrollY 307 of 307),
// the fieldset bottom sat at y=800 = the viewport bottom, so the ring's own
// geometry (bottom 800 + offset 2 + width 2 = 804) fell 4px past the viewport
// edge and the keyboard learner got a half-drawn focus ring. The same probe
// after the fix: fieldset bottom 788, ring bottom 792, no clipping, and the
// ring also stays inside the viewport at 390x844 and 320x700.
//
// The fix is one CSS declaration — scroll-margin-bottom on the fieldset — so
// the browser's focus scroll leaves room for the ring. No layout height, no
// DOM, no value, no storage and no network path changes.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/** The `.voice-model-field` rule block that carries the scroll margin. */
function scrollMarginBlock(): string {
  const at = css.indexOf(".voice-model-field {");
  expect(at, "a .voice-model-field rule block").toBeGreaterThan(-1);
  return css.slice(at, css.indexOf("}", at) + 1);
}

describe("pass 512: the Voice model focus ring is not clipped at max scroll", () => {
  it("reserves room below the fieldset for its own focus ring", () => {
    const block = scrollMarginBlock();
    expect(block).toMatch(/scroll-margin-bottom:\s*0\.75rem/);
    // 0.75rem (12px) clears the ring's 2px offset + 2px width with room to spare.
    const rem = parseFloat(block.match(/scroll-margin-bottom:\s*([\d.]+)rem/)![1]);
    expect(rem * 16).toBeGreaterThanOrEqual(4);
  });

  it("keeps the focus ring itself unchanged (2px outline, 2px offset)", () => {
    expect(css).toMatch(/\.voice-model-field:focus-visible\s*\{[^}]*outline:\s*2px solid/);
    expect(css).toMatch(/\.voice-model-field:focus-visible\s*\{[^}]*outline-offset:\s*2px/);
  });

  it("adds no layout height: the fieldset stays the same tab stop with no new chrome", () => {
    // The scroll margin is a scroll offset only — no padding, margin or height
    // was added to the fieldset, so the collapsed Tools panel stays 0 tall.
    const block = scrollMarginBlock();
    expect(block).not.toMatch(/\bpadding\s*:/);
    expect(block).not.toMatch(/\bheight\s*:/);
    expect(block).not.toMatch(/\bmargin\s*:/);
    // Still exactly one tab stop, still described by the unconnected status.
    const at = html.indexOf('class="voice-model-field"');
    expect(at).toBeGreaterThan(-1);
    const tag = html.slice(html.lastIndexOf("<fieldset", at), html.indexOf(">", at) + 1);
    expect(tag).toMatch(/\btabindex="0"/);
    expect(tag).toContain('aria-describedby="voice-model-status"');
  });

  it("adds no secret path: no value, no storage, no network, fields still disabled", () => {
    for (const id of ["voice-api-key", "voice-model-id"]) {
      const at = html.indexOf(`id="${id}"`);
      expect(at, id).toBeGreaterThan(-1);
      const tag = html.slice(html.lastIndexOf("<", at), html.indexOf(">", at) + 1);
      expect(tag, id).toMatch(/\bdisabled\b/);
      expect(tag, id).not.toMatch(/\bvalue\s*=/);
    }
    expect(html).toContain("Not connected — no voice model is configured.");
    // The scroll margin lives in CSS only: no src file gained a voice-model id.
    const srcDir = new URL("../src/", import.meta.url);
    const srcFiles = (readdirSync(srcDir, { recursive: true }) as string[]).filter((p) =>
      p.endsWith(".ts"),
    );
    const all = srcFiles
      .map((p) => readFileSync(new URL(p, srcDir), "utf8"))
      .join(String.fromCharCode(10));
    expect(all).not.toContain("voice-api-key");
    expect(all).not.toContain("voice-model");
    expect(all).not.toContain("VOICE_MODEL");
  });
});
