// PASS 17 (testlab: hercules-step-5 verify)
// Measured on the live build: activating the orb moved the state line away from
// "Your turn." and set data-state, but the painted crystal did NOT visibly
// change. Root cause: the crystal inside #orb-stage is the orb-ui island, not
// #orb, so the `#orb-stage[data-state="listening"] #orb` / `::after` rules never
// matched it; the only active affordance was filter:brightness(1.12) on hover.
// The screenshot judge scored "the orb shows it is active" at 5%.
// This test pins the `orb-active-state` layer in the owning stylesheet: every
// non-idle state must brighten the painted orb-ui surface and draw a ring.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const clean = css.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\s+/g, " ");

/** Merged declaration bodies of every rule whose selector list contains `needle`. */
function ruleBody(needle: string): string {
  const out: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean)) !== null) {
    if (m[1].includes(needle)) out.push(m[2]);
  }
  if (out.length === 0) throw new Error(`rule not found: ${needle}`);
  return out.join(" ");
}

const ACTIVE = ["listening", "thinking", "speaking"] as const;

describe("pass 17: the orb shows it is active (orb-active-state layer)", () => {
  it("carries the orb-active-state marker comment in the stylesheet", () => {
    expect(css).toContain("orb-active-state");
  });

  it("brightens and glows the painted orb-ui surface in every active state", () => {
    for (const state of ACTIVE) {
      const body = ruleBody(`#orb-stage[data-state="${state}"] .orb-ui__surface`);
      expect(body, `${state}: no orb-ui surface rule`).toMatch(/filter:\s*brightness\(1\.[2-9]\d*\)/);
      expect(body, `${state}: no glow`).toMatch(/box-shadow:\s*0 0 \d+px/);
    }
  });

  it("draws an active ring on the stage in every active state and none at idle", () => {
    for (const state of ACTIVE) {
      const body = ruleBody(`#orb-stage[data-state="${state}"]::after`);
      expect(body).toMatch(/content:\s*""/);
      // pass 22 (orb-active-visual): the ring was measured at computed opacity
      // 0.18 / transform matrix(0.94) (it inherited the level-driven rule) and
      // was invisible in the screenshot, so the thinner `1px/2px` border contract
      // became a full 4px ring pinned opaque and unscaled.
      expect(body).toMatch(/border:\s*4px solid (#(?:d7c4ff|85ddff)|rgba\(\s*(?:196,\s*169,\s*255|133,\s*221,\s*255))/);
      expect(body).toMatch(/opacity:\s*1(?![.\d])/);
      expect(body).toMatch(/transform:\s*none/);
    }
    // idle must not inherit the ring: the only ::after rule matching idle is
    // the resting one (no content), so no idle-active ambiguity.
    // PASS 39 (orb-rest-glow): the resting orb now owns an ::after halo ring,
    // so the "no content on idle" assumption is superseded — idle's ring must
    // be the STATIC purple halo (opacity 1, transform none), never the
    // level-driven active ring shape.
    const idleAfter = clean.match(/#orb-stage\[data-state="idle"\]::after\{[^{}]*\}/g) ?? [];
    expect(idleAfter.length).toBeGreaterThan(0);
    for (const body of idleAfter) {
      expect(body).not.toMatch(/opacity:\s*calc\(/);
      expect(body).not.toMatch(/transform:\s*scale\(/);
    }
  });

  it("keeps the active highlight static so reduced motion sees the same picture", () => {
    const active = ruleBody(`#orb-stage[data-state="listening"] .orb-ui__surface`);
    expect(active).not.toMatch(/animation:/);
    expect(active).not.toMatch(/transition:\s*all/);
  });
});
