// PASS 101 regression (marker: orb-focus-ring-visible / a11y-focus-ring-visible):
// Test lab finding design-missing-interactive-orb-accessibility (minor).
//
// Reproduced against the live build (Chromium, mobile-390x844, real Tab key):
// the orb-ui <button class="orb-ui__root orb-ui__control"> DOES carry
// role="button" + aria-label="Speak a command or equation", and the ring on the
// root itself paints (outline 3px solid #c4a9ff @ 8px). BUT the painted
// `.orb-ui__surface` inside it computed `box-shadow: 0 0 0 0 rgba(0,0,0,0)`
// and `filter: brightness(1)` while :focus-visible -- i.e. the focus halo the
// pass-86 rules promise on the surface was NOT painted. Root cause: orb-ui
// writes an inline `box-shadow: 0 0 0 0 …` on the surface, and the pass-86
// halo rules were written as `.orb-ui__root:focus-visible .orb-ui__surface`
// (a descendant): the surface is a child of the root so plain-reset inline
// style plus orb-ui's own `:focus-visible` rule wins the box-shadow, and the
// separate `filter` declaration (not !important) lost to the inline filter.
//
// Fix pinned here: one !important focus-visible rule scoped to the orb root
// that paints BOTH an outline ring on the control and a halo + brightness on
// the painted surface. Button role + accessible name stay asserted too.
import { describe, expect, it } from "vitest";
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const islandSrc = readFileSync(new URL("../src/ui/orb-island.tsx", import.meta.url), "utf8");

const ruleBody = (selectorNeedle: string) => {
  const at = css.indexOf(selectorNeedle);
  return at === -1 ? "" : css.slice(at, css.indexOf("}", at) + 1);
};

describe("pass101: the keyboard-focused orb control shows a visible focus ring + halo", () => {
  it("carries the pass 101 marker in the stylesheet", () => {
    expect(css).toContain("orb-focus-ring-visible");
  });

  it("paints a ring on the focused orb control with !important", () => {
    // the !important restatement that wins over orb-ui's inline styles
    const at = css.indexOf("#orb-stage .orb-ui__root:focus-visible{outline:3px solid #c4a9ff !important");
    expect(at).toBeGreaterThan(-1);
    const ring = css.slice(at, css.indexOf("}", at) + 1);
    expect(ring).toMatch(/outline:\s*3px solid #c4a9ff !important/);
    expect(ring).toMatch(/outline-offset:\s*8px !important/);
    // and the baseline rule still exists for browsers without !important support edges
    expect(ruleBody("#orb-stage .orb-ui__root:focus-visible{outline")).toMatch(/3px solid #c4a9ff/);
  });

  it("paints the focus halo + brightness on the painted surface with !important", () => {
    const at = css.indexOf("#orb-stage .orb-ui__root:focus-visible .orb-ui__surface{");
    expect(at).toBeGreaterThan(-1);
    const slice = css.slice(at, css.indexOf("}", at) + 1);
    expect(slice).toMatch(/box-shadow:\s*0 0 0 6px rgba\(196,169,255/);
    expect(slice).toMatch(/filter:\s*brightness\(/);
    // both declarations must outrank orb-ui's inline surface style
    expect(slice.match(/!important/g)?.length).toBe(2);
  });

  // PASS 101b: the halo must be painted on .orb-ui__content too, because
  // orb-ui writes inline `box-shadow: none` on .orb-ui__surface and an inline
  // rAF filter/transform on .orb-ui__content, so the surface halo matched but
  // computed to rgba(0,0,0,0)/brightness(1) on the live build.
  it("paints the focus halo on .orb-ui__content with !important", () => {
    const at = css.indexOf("#orb-stage .orb-ui__root:focus-visible .orb-ui__content{box-shadow:");
    expect(at).toBeGreaterThan(-1);
    const rule = css.slice(at, css.indexOf("}", at) + 1);
    expect(rule).toMatch(/box-shadow:[^;}]*!important/);
    expect(rule).toMatch(/filter:\s*brightness\(1\.\d+\)\s*!important/);
  });

  it("keeps the orb control's button role, accessible name and tab stop", () => {
    expect(islandSrc).toContain('ORB_INTERACTIVE_ROLE = "button"');
    expect(islandSrc).toMatch(/role=\{ORB_INTERACTIVE_ROLE\}/);
    expect(islandSrc).toMatch(/aria-label=\{ORB_INTERACTIVE_LABEL\}/);
    expect(islandSrc).toMatch(/tabIndex=\{0\}/);
    expect(islandSrc).not.toContain('ORB_INTERACTIVE_LABEL = "Talk to STAVE"');
  });
});
