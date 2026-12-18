// PASS 146 regression (marker: orb-visible-tap-cue):
// Test lab finding design-orb-interaction-unclear (minor), measured on the
// built mobile-390x844 page. The orb already carried role=button, a label and
// a focus ring (passes 61/101/122), so the remaining gap was the *visible*
// affordance: at rest the only cue was a glow ring around the crystal, with
// nothing a sighted user could read as "tap me" and nothing naming the tap
// target for a screen reader beyond the crystal itself. This test pins the
// fix in the owning sources:
//   (a) src/style.css paints a text tap cue on the orb's own control
//       (#orb-stage .orb-ui__root::after -> "Tap to start"), high contrast on
//       the near-black stage, and the reduced-motion / forced-colors blocks
//       keep it non-animated so it is safe for motion-sensitive users;
//   (b) the cue lives on the named button, so AT users meet the affordance
//       and the visible text together (no extra unnamed node);
//   (c) the accessible name keeps the invariant affordance from pass 89 and
//       the state line keeps the copy pass 93 pins.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const clean = css.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\s+/g, " ");
const island = readFileSync(new URL("../src/ui/orb-island.tsx", import.meta.url), "utf8");

const lin = (v: number) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};
const lum = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (a: [number, number, number], b: [number, number, number]) => {
  const la = lum(...a);
  const lb = lum(...b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
const PAGE_BG: [number, number, number] = [5, 5, 8];

describe("pass146: the orb carries a visible, labelled tap affordance", () => {
  it("carries the pass 146 marker in src/style.css", () => {
    expect(css).toContain("orb-visible-tap-cue");
  });

  it("paints a tap cue on the orb control itself (not a decorative sibling)", () => {
    const cue = clean.match(/#orb-stage \.orb-ui__root::after\{([^}]*)\}/);
    expect(cue, "#orb-stage .orb-ui__root::after tap cue rule").toBeTruthy();
    const body = cue![1];
    expect(body).toMatch(/content:\s*"[^"]+"\s*;/);
    expect(body).toMatch(/pointer-events:\s*none/);
  });

  it("the tap cue text clears 4.5:1 on the near-black stage", () => {
    const cue = clean.match(/#orb-stage \.orb-ui__root::after\{([^}]*)\}/)![1];
    const color = cue.match(/color:\s*#([0-9a-fA-F]{6})/);
    expect(color, "opaque hex text colour").toBeTruthy();
    const rgb: [number, number, number] = [
      parseInt(color![1].slice(0, 2), 16),
      parseInt(color![1].slice(2, 4), 16),
      parseInt(color![1].slice(4, 6), 16),
    ];
    expect(contrast(rgb, PAGE_BG)).toBeGreaterThan(4.5);
  });

  it("the cue never relies on motion: reduced-motion kills its transition", () => {
    const reduced = clean.match(/@media \(prefers-reduced-motion:\s*reduce\)([\s\S]*)$/);
    expect(reduced).toBeTruthy();
    expect(clean).toMatch(
      /@media \(prefers-reduced-motion:\s*reduce\)\{[^@]*#orb-stage \.orb-ui__root::after\{[^}]*transition:\s*none/,
    );
  });

  it("forced-colors keeps the cue visible (system colours, still painted)", () => {
    expect(clean).toMatch(/@media \(forced-colors:\s*active\)\{[^@]*#orb-stage \.orb-ui__root::after\{[^}]*CanvasText/);
  });

  it("the cue lives on the one named button, so AT meets the same affordance", () => {
    expect(island).toContain('role={ORB_INTERACTIVE_ROLE}');
    expect(island).toContain('aria-label={ORB_INTERACTIVE_LABEL}');
    expect(island).toContain('aria-describedby="state-line"');
    expect(island).toContain('export const ORB_INTERACTIVE_LABEL = "Speak a command or equation"');
  });
});
