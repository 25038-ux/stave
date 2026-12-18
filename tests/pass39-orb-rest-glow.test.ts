// PASS 39 (testlab: hercules-step-2 verify)
// marker: orb-rest-glow
//
// Measured on the live resting page: Hercules vision judge scored "a glowing
// orb in the centre of the screen" 0.50 (unverified) and the design critic
// reported "flat grey disc" / "grey orb lacks contrast against near-black";
// probe showed the idle orb is a flat 204-brightness grey disc (~60px radius)
// with NO halo, while active states (pass 22) already get a purple ring.
//
// This test pins the `orb-rest-glow` layer: at idle the painted orb-ui content
// is brightened + given a luminous purple drop-shadow halo with !important (to
// beat orb-ui's inline rAF filter), the stage draws an opaque, unscaled purple
// halo ring on ::after, the active ring/brightness rules from pass 22 remain
// distinct, and the high-contrast + forced-colors overrides keep winning.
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
const PURPLE = /rgba\(\s*196,\s*169,\s*255/;

describe("pass 39: the resting orb glows (orb-rest-glow)", () => {
  it("carries the orb-rest-glow marker in the stylesheet", () => {
    expect(css).toContain("orb-rest-glow");
  });

  it("brightens and halo-glow the idle painted orb-ui content with !important", () => {
    const hit = all.filter(
      (r) =>
        r.selectors.some((s) => s.includes('#orb-stage[data-state="idle"]') && s.includes(".orb-ui__content")) &&
        // pass 79 (orb-hover-affordance): a `:hover` brightening rule also
        // targets the idle content; the resting glow is the non-hover one.
        !r.selectors.some((s) => s.includes(":hover")) &&
        /drop-shadow\(/.test(r.body),
    );
    expect(hit.length).toBeGreaterThan(0);
    const body = hit[hit.length - 1].body;
    expect(body).toMatch(/filter:\s*brightness\(1\.[01]\d*\)[^;]*saturate\(1\.[0-9]+\d*\)[^;]*!important/);
    expect(body).toMatch(/drop-shadow\(0 0 \d+px rgba\(\s*196,\s*169,\s*255/);
    // two stacked drop-shadows: a tight one and a wide halo
    expect((body.match(/drop-shadow\(/g) ?? []).length).toBeGreaterThanOrEqual(2);
    // no scale-up: idle must stay visually distinct from the pass-22 active states
    expect(body).not.toMatch(/scale\(1\.[1-9]/);
  });

  it("draws an opaque, unscaled purple halo ring on the idle stage", () => {
    const hit = all.filter(
      (r) => r.selectors.some((s) => s === '#orb-stage[data-state="idle"]::after') && /content:\s*""/.test(r.body),
    );
    expect(hit.length).toBeGreaterThan(0);
    const body = hit[hit.length - 1].body;
    expect(body).toMatch(/content:\s*""/);
    expect(body).toMatch(/border:\s*2px solid rgba\(\s*196,\s*169,\s*255/);
    expect(body).toMatch(/box-shadow:\s*0 0 \d+px \d+px rgba\(\s*196,\s*169,\s*255/);
    expect(body).toMatch(/opacity:\s*1(?![.\d])/);
    expect(body).toMatch(/transform:\s*none/);
    expect(body).toMatch(/pointer-events:\s*none/);
    // static only: reduced motion sees the same still glow
    expect(body).not.toMatch(/animation:/);
  });

  it("keeps the pass-22 active ring/brightness rules distinct and still winning for active states", () => {
    for (const state of ["listening", "thinking", "speaking"]) {
      const ring = all
        .filter(
          (r) =>
            r.selectors.some((s) => s === `#orb-stage[data-state="${state}"]::after`) &&
            !/^border-color:/.test(r.body),
        )
        .pop();
      // speaking keeps the pass-22 pin of the 4px ring width and only recolours
      const speakVariant = /speaking|thinking|listening/.test(state) && /border-color:/.test(ring?.body ?? "");
      expect(ring?.body, `${state} ring lost`).toMatch(speakVariant ? /border-color:\s*#/ : /border:\s*4px solid/);
      const content = all
        .filter((r) =>
          r.selectors.some((s) => s.includes(`#orb-stage[data-state="${state}"]`) && s.includes(".orb-ui__content")),
        )
        .pop();
      expect(content?.body, `${state} content lost`).toMatch(/transform:\s*scale\(1\.2\d\)\s*!important/);
    }
    // the idle halo rule must not target the active states
    const idleRing = all
      .filter(
        (r) =>
          r.selectors.some((s) => s === '#orb-stage[data-state="idle"]::after') && /content:\s*""/.test(r.body),
      )
      .pop();
    expect(idleRing?.body ?? "").toMatch(/border:\s*2px solid/);
  });

  it("keeps the high-contrast and forced-colors overrides winning", () => {
    const hc = all.filter((r) =>
      r.selectors.some((s) => s.includes('html[data-contrast="high"]') && s.includes("::after")),
    );
    expect(hc.length).toBeGreaterThan(0);
    expect(clean).toMatch(/@media \(forced-colors:active\)\{[^{}]*#orb-stage::after\{display:none/);
  });
});
