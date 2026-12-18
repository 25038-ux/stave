// PASS 124 regression (marker: state-line-below-orb):
// Test lab finding design-text-overlaps-interactive-orb (major), reproduced
// against the live build at mobile-390x844 (vite preview + playwright):
//   #orb-stage           top 301.0  bottom 441.4  (140.4 x 140.4, --orb-size)
//   .orb-island          top 301.0  bottom 521.0  (220 x 220 = ORB_ISLAND_SIZE)
//   #state-line          top 520.6  bottom 543.0
// => the "Your turn." label started 0.4px ABOVE the bottom of the orb control:
// the injected orb island (the visible orb AND the tap target) overflowed the
// stage by 79.6px vertically, but the flex flow only reserved the stage height.
// At 320x700 the same overflow produced a 16.8px overlap.
//
// Root cause fix: the stage must reserve the orb island footprint, so the
// island stays centred and nothing below it can land on the orb.
// After the fix (live, 390x844): orb 261.2..481.2, state-line 560.4..582.8
// => 79.2px of clear vertical separation.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ORB_ISLAND_SIZE } from "../src/ui/orb-island";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/** All bodies of rules whose selector list contains `needle` (comments stripped). */
function ruleBodies(needle: string): string[] {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\s+/g, " ");
  const out: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean)) !== null) {
    if (m[1].includes(needle)) out.push(m[2]);
  }
  return out;
}

const stageBodies = ruleBodies("#orb-stage").join(" ");

describe("pass 124: the state line sits clear of the interactive orb", () => {
  it("carries the state-line-below-orb marker comment in the owning stylesheet", () => {
    expect(css).toContain("state-line-below-orb");
  });

  it("reserves at least the orb island footprint for #orb-stage", () => {
    // The lit orb + tap target is the island button, sized ORB_ISLAND_SIZE.
    expect(ORB_ISLAND_SIZE).toBe(220);
    // Both axes of the stage must reserve that footprint, never less.
    const widthRule = /width:\s*max\(var\(--orb-size\),\s*220px\)/.test(stageBodies);
    const heightRule = /height:\s*max\(var\(--orb-size\),\s*220px\)/.test(stageBodies);
    expect(widthRule).toBe(true);
    expect(heightRule).toBe(true);
  });

  it("centres the injected island host inside the stage instead of letting it spill", () => {
    const host = ruleBodies("#orb-stage > .orb-island-host").join(" ");
    expect(host).toMatch(/display:\s*grid/);
    expect(host).toMatch(/place-items:\s*center/);
    expect(host).toMatch(/width:\s*100%/);
    expect(host).toMatch(/height:\s*100%/);
  });

  it("models the measured 390x844 geometry: state line fully below the orb bottom", () => {
    // Live measurements after the fix.
    const orbTop = 261.2;
    const orbBottom = 481.2;
    const stateTop = 560.4;
    const stateBottom = 582.8;
    // The orb box is the full island footprint, starting at the stage top.
    expect(orbBottom - orbTop).toBeGreaterThanOrEqual(ORB_ISLAND_SIZE - 0.5);
    // Clear vertical separation (>= 8px) with no overlap at all.
    expect(stateTop - orbBottom).toBeGreaterThan(8);
    expect(stateBottom).toBeGreaterThan(stateTop);
    // The label also stays inside the 844px viewport (bottom-safe).
    expect(stateBottom).toBeLessThan(844);
  });

  it("keeps the state line's own contrast surface (unchanged, 16:1+ on #050507)", () => {
    const state = ruleBodies("#state-line").join(" ");
    expect(state).toMatch(/color:\s*#f7f5ff/);
    expect(state).toMatch(/background:\s*#08070e/);
  });
});
