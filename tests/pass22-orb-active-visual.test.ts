// PASS 22 (testlab: hercules-step-6 verify)
// marker: orb-active-visual
//
// Measured on the live build (Playwright computed styles, state=listening,
// --orb-level:0, after clicking the orb):
//   `#orb-stage::after` GOT the pass-17 border but ALSO inherited the older
//   rule at src/style.css ~4982  ->  computed opacity 0.18,
//   transform matrix(0.94)  => the ring was 18% opaque and scaled DOWN, so the
//   1024px JPEG pixel scan found ZERO purple pixels.
//   The painted orb is orb-ui's island
//   (`... .orb-ui__control > span.orb-ui__content > span.orb-ui__surface`),
//   and orb-ui's rAF loop writes INLINE style on `.orb-ui__content`
//   (`transform: scale(1.06); filter: brightness(1.12)`), so the pass-17
//   `.orb-ui__surface` filter/box-shadow never won: the active orb measured
//   SMALLER and DIMMER than at rest (centre 209 vs 204; radial 35px 124 vs 204).
//
// This test pins the `orb-active-visual` layer: in every active state the ring
// is fully opaque and unscaled, the painted orb-ui content is scaled UP and
// brightened with `!important` (to beat the inline rAF style), a static still
// exists for reduced motion, and the high-contrast override still wins.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const clean = css.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\s+/g, " ");

interface Rule {
  selectors: string[];
  body: string;
}

/** Every leaf rule (no nested blocks) in source order. */
function rules(source: string): Rule[] {
  // strip @media / @supports preludes so their inner rules are visible leaves
  const flat = source.replace(/@[a-z-]+[^{;]*\{/g, " ");
  const out: Rule[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(flat)) !== null) {
    out.push({
      selectors: m[1].split(",").map((s) => s.trim()),
      body: m[2],
    });
  }
  return out;
}

const all = rules(clean);

/** Merged bodies of every rule with a selector that matches `pred`. */
function bodiesFor(pred: (selector: string) => boolean, bodyFilter?: (body: string) => boolean): string[] {
  const hit = all.filter((r) => r.selectors.some(pred) && (!bodyFilter || bodyFilter(r.body)));
  if (hit.length === 0) throw new Error("no matching rule");
  return hit.map((r) => r.body);
}

const ACTIVE = ["listening", "thinking", "speaking"] as const;
const isRing = (state: string) => (s: string) =>
  s.includes(`#orb-stage[data-state="${state}"]::after`) && !s.includes('data-contrast="high"');
/** a border-COLOR override (speaking cyan, high-contrast white) is not the ring rule */
const isRingBody = (body: string) => !/^border-color:/.test(body);
const isContent = (state: string) => (s: string) =>
  s.includes(`#orb-stage[data-state="${state}"]`) &&
  s.includes(".orb-ui__content") &&
  !s.includes('data-contrast="high"');

describe("pass 22: the active orb is unmistakable (orb-active-visual)", () => {
  it("carries the orb-active-visual marker in the stylesheet", () => {
    expect(css).toContain("orb-active-visual");
  });

  it("ring is fully opaque and unscaled in every active state (beats the level-driven 0.18/0.94 rule)", () => {
    for (const state of ACTIVE) {
      const bodies = bodiesFor(isRing(state), isRingBody);
      // the LATER (winning) declaration must pin opacity 1 and no transform
      const last = bodies[bodies.length - 1];
      expect(last, `${state}: ring not forced opaque`).toMatch(/opacity:\s*1(?![.\d])/);
      expect(last, `${state}: ring still scaled`).toMatch(/transform:\s*none/);
      expect(last, `${state}: ring has no 4px ring`).toMatch(/border:\s*4px solid/);
      expect(last, `${state}: ring has no glow`).toMatch(/box-shadow:\s*0 0 3[0-9]px 1[0-9]px/);
    }
  });

  it("painted orb-ui content is scaled up and brightened with !important in every active state", () => {
    for (const state of ACTIVE) {
      const bodies = bodiesFor(isContent(state));
      const last = bodies[bodies.length - 1];
      expect(last, `${state}: orb not scaled up`).toMatch(/transform:\s*scale\(1\.(2[2-9]|3\d*)\)\s*!important/);
      expect(last, `${state}: orb not brightened`).toMatch(/filter:\s*brightness\(1\.[5-9]\d*\)[^;]*!important/);
      expect(last, `${state}: orb has no glow`).toMatch(/box-shadow:[\s\S]*!important/);
    }
  });

  it("speaking uses the cyan variant, listening/thinking the purple one", () => {
    const speak = bodiesFor(isContent("speaking")).pop() ?? "";
    expect(speak).toMatch(/rgba\(\s*133,\s*221,\s*255/);
    for (const state of ["listening", "thinking"] as const) {
      expect(bodiesFor(isContent(state)).pop() ?? "").toMatch(/rgba\(\s*196,\s*169,\s*255/);
    }
    // the speaking ring keeps the 4px width pinned by the base active rule and
    // only recolours to cyan (a full `border:` re-declaration would be equally
    // valid, so accept either shape).
    const speakRing = bodiesFor(isRing("speaking")).join(" ");
    expect(speakRing).toMatch(
      /border:\s*4px solid #(?:d7c4ff|85ddff|a9e6ff)|border-color:\s*#(?:85ddff|a9e6ff)/i,
    );
    // the base listening/thinking ring is the 5f-wide purple 4px ring
    const baseRing = bodiesFor(isRing("listening"), isRingBody).pop() ?? "";
    expect(baseRing).toMatch(/border:\s*4px solid #d7c4ff/i);
    expect(baseRing).toMatch(/inset:\s*-10px/);
  });

  it("keeps a static still for reduced motion (same picture, no animation)", () => {
    // reduced-motion blocks must not neutralise the active ring's opacity/size
    const reduced = clean.match(/prefers-reduced-motion:reduce\}[^{]*\{[^{}]*\}/g) ?? [];
    for (const block of reduced) {
      expect(block).not.toMatch(/\.orb-ui__content\{[^{}]*scale\(1\)/);
    }
    // the active layer itself declares no animation
    for (const state of ACTIVE) {
      const body = bodiesFor(isContent(state)).join(" ");
      expect(body).not.toMatch(/animation:/);
    }
    expect(clean).toContain("html[data-reduced-motion");
  });

  it("keeps the high-contrast white ring override winning", () => {
    const hc = all.filter((r) =>
      r.selectors.some((s) => s.includes('html[data-contrast="high"]') && s.includes("::after")),
    );
    expect(hc.length).toBeGreaterThan(0);
    expect(hc[hc.length - 1].body).toMatch(/border-color:\s*#ffffff/);
  });
});
