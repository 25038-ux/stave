// PASS 86 regression (marker: orb-surface-focus-halo):
// Test lab finding design-orb-not-explicitly-interactive (major).
// Reproduced against the live build at mobile-390x844 (probe over the built
// page): with the orb-ui control focused the painted `.orb-ui__surface`
// computed `box-shadow: none` at rest, on hover and on keyboard focus -- orb-ui
// writes an inline filter/box-shadow on the surface, so the plain
// `.orb-ui__root:focus-visible .orb-ui__surface` rule never won and the orb's
// only cue was a brightness change. This test pins the fix: the surface keeps a
// visible halo for hover, keyboard focus and the pressed state, and the control
// still carries button semantics with an accessible name.
import { describe, expect, it } from "vitest";
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const islandSrc = readFileSync(new URL("../src/ui/orb-island.tsx", import.meta.url), "utf8");
const rule = (selectorNeedle: string) => {
  const at = css.indexOf(selectorNeedle);
  return at === -1 ? "" : css.slice(at, css.indexOf("}", at) + 1);
};

describe("pass86: the focused/hovered orb paints a visible halo on the painted surface", () => {
  it("carries the pass 86 marker", () => {
    expect(css).toContain("orb-surface-focus-halo");
  });

  it("keyboard focus paints an !important halo on the painted surface", () => {
    const focus = rule(".orb-ui__root:focus-visible .orb-ui__surface{box-shadow");
    expect(focus).toContain("box-shadow:");
    expect(focus).toMatch(/rgba\(196,169,255/);
    expect(focus).toContain("!important");
  });

  it("hover and :active also paint a visible halo on the painted surface", () => {
    const hover = rule(".orb-ui__root:hover .orb-ui__surface{box-shadow");
    const active = rule(".orb-ui__root:active .orb-ui__surface{box-shadow");
    expect(hover).toMatch(/box-shadow:0 0 0 6px rgba\(196,169,255/);
    expect(hover).toContain("!important");
    expect(active).toMatch(/box-shadow:0 0 0 4px rgba\(196,169,255/);
    expect(active).toContain("!important");
  });

  it("the orb keeps its button role and spoken, action-first name", () => {
    expect(islandSrc).toContain("ORB_INTERACTIVE_ROLE = \"button\"");
    expect(islandSrc).toMatch(/role=\{ORB_INTERACTIVE_ROLE\}/);
    expect(islandSrc).toMatch(/aria-label=\{ORB_INTERACTIVE_LABEL\}/);
    expect(islandSrc).toMatch(/tabIndex=\{0\}/);
    expect(islandSrc).not.toMatch(/ORB_INTERACTIVE_LABEL = "Talk to STAVE"/);
  });
});
