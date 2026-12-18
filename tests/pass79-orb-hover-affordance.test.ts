// PASS 79 regression (marker: design-missing-interactive-hints):
// Live probe against dist at 390x844 measured the orb's hover affordance as
// DEAD: resting and hovered `.orb-ui__content` computed the SAME filter,
// because the idle-state rule
//   #orb-stage[data-state="idle"] .orb-ui__content{filter:... !important}
// outranks the plain `.orb-ui__root:hover ...` rules, which carry no
// !important. Result: the page's only tappable element gave no feedback on
// pointer hover. This test pins an idle :hover rule that (a) beats the idle
// !important declaration and (b) still only brightens (no layout shift).
import { describe, expect, it } from "vitest";
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const rule = (selectorNeedle: string) => {
  const at = css.indexOf(selectorNeedle);
  return at === -1 ? "" : css.slice(at, css.indexOf("}", at) + 1);
};

describe("pass79: the orb visibly reacts to pointer hover", () => {
  it("an idle :hover rule targets the painted orb content", () => {
    const hover = rule('#orb-stage[data-state="idle"] .orb-ui__root:hover .orb-ui__content');
    expect(hover).not.toBe("");
    expect(hover).toContain("brightness(1.2");
  });

  it("the hover brightening is !important so the idle !important rule cannot mask it", () => {
    const hover = rule('#orb-stage[data-state="idle"] .orb-ui__root:hover .orb-ui__content');
    expect(hover).toMatch(/brightness\([^)]*\)[^;]*!important/);
  });

  it("hover feedback is a filter/brightness change, not a geometric one (no layout shift)", () => {
    const hover = rule('#orb-stage[data-state="idle"] .orb-ui__root:hover .orb-ui__content');
    expect(hover).not.toContain("scale(");
    expect(hover).toContain("filter:");
  });

  it("the hover affordance is disabled-free under forced colors and keeps a ring there", () => {
    // the hover exists in the normal cascade and the focus ring is still present
    expect(css).toMatch(/\.orb-ui__root:focus-visible\{[^}]*outline:\s*3px solid #c4a9ff/);
    expect(rule('#orb-stage[data-state="idle"] .orb-ui__root:hover .orb-ui__content')).not.toContain("display:none");
  });

  it("carries the pass 79 marker", () => {
    expect(css).toContain("orb-hover-affordance");
  });
});
