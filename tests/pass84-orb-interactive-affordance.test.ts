// PASS 84 regression (marker: design-missing-interactive-cues-on-orb):
// Test lab finding: "The central orb is the only actionable element but shows
// no hover/focus ring, cursor pointer, or ARIA role". Reproduced against the
// live build at mobile-390x844 (probe tools/probe-pass84.mjs):
//   - role="button", aria-label="Speak a command or equation", tabindex="0"
//   - computed cursor: pointer on #orb-stage / .orb-ui__control / .orb-ui__root
//   - :focus-visible -> outline: 3px solid rgb(196,169,255), outline-offset 8px
//   - :hover -> .orb-ui__content brightness 1.08 -> 1.28 (beats the idle
//     !important rule), plus the .orb-ui__control:hover surface rule
// This test pins the affordance: markup contract, pointer cursor, keyboard
// reachability, hover feedback, and a high-contrast visible focus ring. It
// also verifies the visible hover signal reaches the PAINTED orb element and
// not only an intermediate wrapper (one earlier probe read the wrapper filter
// and saw "brightness(1)" while the painted content was already brightening).
import { describe, expect, it } from "vitest";
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const islandSrc = readFileSync(new URL("../src/ui/orb-island.tsx", import.meta.url), "utf8");
const rule = (selectorNeedle: string) => {
  const at = css.indexOf(selectorNeedle);
  return at === -1 ? "" : css.slice(at, css.indexOf("}", at) + 1);
};

describe("pass84: the orb advertises itself as interactive", () => {
  it("carries the pass 84 marker", () => {
    expect(css).toContain("design-missing-interactive-cues-on-orb");
  });

  it("the orb is a named, keyboard-reachable control, not a bare blob", () => {
    // The island declares the button role and the spoken name exactly once.
    expect(islandSrc).toContain('export const ORB_INTERACTIVE_ROLE = "button"');
    expect(islandSrc).toContain('export const ORB_INTERACTIVE_LABEL = "Speak a command or equation"');
    expect(islandSrc).toMatch(/tabIndex=\{0\}|tabindex/);
    expect(css).toContain("#orb-stage{");
  });

  it("every orb layer that can receive the pointer shows cursor: pointer", () => {
    expect(rule("#orb-stage{")).toContain("cursor:pointer");
    expect(rule(".orb-ui__control{")).toContain("cursor:pointer");
    expect(rule(".orb-ui__root{")).toContain("cursor:pointer");
  });

  it("the idle hover affordance brightens the painted content with !important", () => {
    const hover = rule('#orb-stage[data-state="idle"] .orb-ui__root:hover .orb-ui__content');
    expect(hover).toMatch(/brightness\(1\.2[0-9]\)[^;]*!important/);
    expect(hover).toContain("filter:");
  });

  it("the surface/control hover rule adds a visible ring in addition to the brightening", () => {
    const hoverRing = rule(".orb-ui__control:hover .orb-ui__surface");
    expect(hoverRing).toContain("filter:brightness(1.12)");
    expect(hoverRing).toMatch(/box-shadow:0 0 0 6px rgba\(196,169,255,\.22\)/);
  });

  it("keyboard focus shows a high-contrast visible ring that is not clipped", () => {
    // focus-visible ring: 3px solid, hard light violet on the black page.
    expect(css).toMatch(/\.orb-ui__root:focus-visible\{[^}]*outline:\s*3px solid #c4a9ff/);
    expect(css).toMatch(/\.orb-ui__root:focus-visible\{[^}]*outline-offset:\s*8px/);
    // no ancestor may clip the ring
    expect(css).toMatch(/#orb-stage\{overflow:visible/);
    expect(css).toMatch(/\.orb-island\{overflow:visible/);
  });

  it("pressed state gives a distinct cue (switch/AT confirmation)", () => {
    expect(css).toMatch(/\.orb-ui__root:active \.orb-ui__surface\{[^}]*filter:brightness\(\.94\)/);
  });
});
