// PASS 39b (testlab: hercules-step-2 verify, follow-up to orb-rest-glow)
//
// Measured in the live resting page (Chromium, reducedMotion=reduce): the idle
// crystal (r~66px, 216-brightness centre) had a purple halo only r=68..100 and
// then dropped back to near-black (rgb(8,8,13)) before the r~130px ring — i.e.
// the ::after box-shadow (blur 30px) was too tight to leave the stage, so the
// resting orb still read as a flat grey disc on a black page.
//
// This test pins the widened, OUTWARD idle halo: a static multi-layer purple
// box-shadow that bleeds well beyond the ring, with no animation (reduced
// motion sees the same still glow), plus the existing inactive/active/high
// contrast contracts untouched.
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
const idleRing = all
  .filter((r) => r.selectors.some((s) => s === '#orb-stage[data-state="idle"]::after') && /content:\s*""/.test(r.body))
  .at(-1);
// halo declarations are split across rules in the pass-39 layer; union them
const idleAfterBodies = all
  .filter((r) => r.selectors.some((s) => s === '#orb-stage[data-state="idle"]::after'))
  .map((r) => r.body)
  .join(" ");

describe("pass 39b: the resting halo bleeds outside the ring", () => {
  it("has an idle ::after halo ring rule", () => {
    expect(idleRing, "idle ::after rule missing").toBeTruthy();
    expect(idleAfterBodies, "idle ::after halo missing").toMatch(/box-shadow:/);
  });

  it("uses a wide multi-layer purple box-shadow that reaches past the ring", () => {
    const body = idleAfterBodies;
    expect(idleRing?.body ?? "").not.toMatch(/animation:/);
    const shadows = body.match(/rgba\(\s*196,\s*169,\s*255[^)]*\)/g) ?? [];
    // a tight glow plus at least one wide spread/blur bleed
    expect(shadows.length).toBeGreaterThanOrEqual(1);
    const blurOrSpread = [...body.matchAll(/0 0 (\d+)px (\d+)px|0 0 0 (\d+)px/g)].map((m) => ({
      blur: Number(m[1] ?? 0),
      spread: Number(m[2] ?? m[3] ?? 0),
    }));
    expect(blurOrSpread.some((s) => s.blur >= 60 || s.spread >= 30), "halo does not bleed outward").toBe(true);
  });

  it("keeps the idle ring, active rings and high-contrast overrides intact", () => {
    expect(idleRing?.body ?? "").toMatch(/opacity:\s*1(?![\d.])/);
    expect(idleRing?.body ?? "").toMatch(/transform:\s*none/);
    for (const state of ["listening", "thinking", "speaking"]) {
      const hit = all.filter((r) =>
        r.selectors.some((s) => s === `#orb-stage[data-state="${state}"]::after`),
      );
      expect(hit.length, `${state} ring lost`).toBeGreaterThan(0);
    }
    expect(clean).toMatch(/html\[data-contrast="high"\] #orb-stage\[data-state="idle"\]::after\{border-color:#ffffff;box-shadow:none\}/);
    expect(clean).toMatch(/@media \(forced-colors:active\)\{[^{}]*#orb-stage::after\{display:none/);
  });
});
