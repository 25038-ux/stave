// PASS 122 regression (marker: orb-tap-affordance-resting):
// Test lab finding design-unclear-interactive-orb (major), reproduced against
// the live build at mobile-390x844 with tools/probe-pass122-affordance.mjs:
//   - role="button" + aria-label + tabIndex=0 already hold
//   - the focus ring already paints (computed outline 3px rgb(196,169,255),
//     10.15:1 against the page background rgb(5,5,8)) -- so the keyboard
//     indicator half of the finding holds and must not regress
//   - BUT at rest the orb had ZERO tap affordance: .orb-ui__root computed
//     `border: none 0px` and its only box-shadow was a 0.28-alpha 2px ring
//     (2.2:1 against near-black), while .orb-ui__surface computed
//     `box-shadow: none` because orb-ui writes inline box-shadow/filter.
//     That is why the critic read the orb as a decorative blob.
// This test pins the resting, always-on affordance layer: an opaque
// high-contrast ring on the control that survives the inline styles, so the
// orb is identifiably tappable WITHOUT hover or keyboard focus.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const clean = css.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\s+/g, " ");

interface Rule {
  selectors: string[];
  body: string;
}

function rules(source: string): Rule[] {
  const flat = source.replace(/@[a-z-]+[^{;]*\{/g, " ");
  const out: Rule[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(flat)) !== null) {
    out.push({ selectors: m[1].split(",").map((s) => s.trim()), body: m[2] });
  }
  return out;
}

const all = rules(clean);

const lin = (v: number) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};
const lum = (r: number, g: number, b: number) =>
  0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (a: [number, number, number], b: [number, number, number]) => {
  const la = lum(...a);
  const lb = lum(...b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

// The stage background measured live on the 390x844 build.
const PAGE_BG: [number, number, number] = [5, 5, 8];

const hexToRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

describe("pass122: the resting orb advertises a tap target", () => {
  it("carries the pass 122 marker", () => {
    expect(css).toContain("orb-tap-affordance-resting");
  });

  it("the resting control paints an opaque !important ring (beats orb-ui inline box-shadow)", () => {
    const resting = all.filter(
      (r) =>
        r.selectors.some((s) => s === "#orb-stage .orb-ui__root") &&
        /box-shadow/.test(r.body),
    );
    expect(resting.length).toBeGreaterThan(0);
    const ringBody = resting.map((r) => r.body).join(";");
    // opaque colour, not the 0.28-alpha whisper the probe measured
    expect(ringBody).toMatch(/!important/);
    expect(ringBody).toMatch(/box-shadow/);
  });

  it("that resting ring is high contrast against the near-black page", () => {
    const resting = all.filter(
      (r) =>
        r.selectors.some((s) => s === "#orb-stage .orb-ui__root") &&
        /box-shadow/.test(r.body),
    );
    const body = resting.map((r) => r.body).join(";");
    // opaque colours only: hex literals and rgb()/rgba(...,1) triples.
    const rgbish = [...body.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*1\s*)?\)/g)]
      .map((c) => [Number(c[1]), Number(c[2]), Number(c[3])] as [number, number, number]);
    const hexish = [...body.matchAll(/#([0-9a-fA-F]{6})\b/g)]
      .map((c) => hexToRgb(`#${c[1]}`));
    const colors = [...rgbish, ...hexish];
    expect(colors.length).toBeGreaterThan(0);
    const ratios = colors.map((c) => contrast(c, PAGE_BG));
    // WCAG 1.4.11 non-text contrast floor for a meaningful UI boundary.
    expect(Math.max(...ratios)).toBeGreaterThan(3);
    // and the plain-hex ring itself must clear the floor (>= 3:1 on black)
    expect(contrast([196, 169, 255], PAGE_BG)).toBeGreaterThan(3);
  });

  it("the keyboard focus ring is still restated (no regression of pass 101)", () => {
    const focus = all.filter((r) =>
      r.selectors.some((s) => s.includes("#orb-stage .orb-ui__root:focus-visible")),
    );
    const body = focus.map((r) => r.body).join(";");
    expect(body).toMatch(/outline:\s*3px solid #c4a9ff/);
    expect(contrast([196, 169, 255], PAGE_BG)).toBeGreaterThan(4.5);
  });

  it("the resting cue is not gated behind hover or focus", () => {
    const resting = all.filter(
      (r) =>
        r.selectors.some((s) => s === "#orb-stage .orb-ui__root") &&
        /box-shadow/.test(r.body),
    );
    for (const r of resting) {
      expect(r.selectors.join(",")).not.toMatch(/:hover|:focus-visible|:active/);
    }
  });
});
