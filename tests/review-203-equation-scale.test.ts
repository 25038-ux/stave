// Vitest stubs CSS imports, so the stylesheet is read from disk (as review-26 does).
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import { exportTree } from "../src/core/export";
import type { StorageLike } from "../src/ui/state";
import {
  DEFAULT_SETTINGS,
  EQUATION_SCALE,
  SETTINGS_KEY,
  clampEquationScale,
  equationScaleLabel,
  readSettings,
  saveState,
  validateSettings,
} from "../src/ui/state";
import { createAppState, reduce } from "../src/ui/app";

/**
 * Review 203 — equation size (public hypothesis F104-2).
 *
 * Before this pass the one thing a low-vision author could enlarge was the
 * whole page: browser zoom scaled the controls, the readouts and the graph at
 * the same time, and the sheet's own font-size was a fixed
 * `clamp(2.05rem, 4.5vw, 3.55rem)`. The feature under test is a reading
 * preference, not a document edit: one bounded multiplier on the equation
 * sheet only, persisted beside the other reading settings, spoken as its own
 * value, and invisible to the tree, the speech and every export.
 */

function memoryStorage(): StorageLike & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
}

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

describe("review-203: equation size is bounded, labelled and persisted", () => {
  it("keeps the multiplier inside the range the control offers", () => {
    expect(EQUATION_SCALE).toEqual({ min: 1, max: 2, step: 0.1, default: 1 });
    expect(clampEquationScale(1.4)).toBe(1.4);
    // Below the designed layout would shrink the equation, so 1 is the floor.
    expect(clampEquationScale(0.4)).toBe(1);
    expect(clampEquationScale(-3)).toBe(1);
    expect(clampEquationScale(9)).toBe(2);
    // Junk cannot reach a CSS length.
    expect(clampEquationScale(Number.NaN)).toBe(1);
    expect(clampEquationScale(Number.POSITIVE_INFINITY)).toBe(1);
    expect(clampEquationScale("1.6")).toBe(1);
    expect(clampEquationScale(undefined)).toBe(1);
    // One decimal, because that is what the slider steps and what is spoken.
    expect(clampEquationScale(1.44)).toBe(1.4);
    expect(clampEquationScale(1.96)).toBe(2);
  });

  it("labels the designed size as normal and larger sizes as a multiplier", () => {
    expect(equationScaleLabel(1)).toBe("normal");
    expect(equationScaleLabel(1.5)).toBe("1.5 times");
    expect(equationScaleLabel(2)).toBe("2.0 times");
  });

  it("defaults a settings payload written before this field existed", () => {
    const legacy = validateSettings({
      announcementMode: "screen-reader",
      register: "verbose",
      speechSpeed: 1.3,
      haptics: false,
      reducedMotion: true,
    });
    expect(legacy.equationScale).toBe(1);
    expect(legacy.register).toBe("verbose");
    expect(validateSettings({ equationScale: 1.7 }).equationScale).toBe(1.7);
    expect(validateSettings({ equationScale: "big" }).equationScale).toBe(1);
    expect(validateSettings({ equationScale: 8 }).equationScale).toBe(2);
    expect(DEFAULT_SETTINGS.equationScale).toBe(1);
  });

  it("returns the chosen size after a reload", () => {
    const store = memoryStorage();
    expect(saveState(store, { settings: { ...DEFAULT_SETTINGS, equationScale: 1.7 } })).toBe(true);
    expect(readSettings(store).equationScale).toBe(1.7);
    const stored = JSON.parse(store.values.get(SETTINGS_KEY) ?? "{}") as { equationScale?: number };
    expect(stored.equationScale).toBe(1.7);
    // A cleared store comes back at the designed size, not at zero.
    expect(readSettings(memoryStorage()).equationScale).toBe(1);
  });
});

describe("review-203: the setting changes presentation only", () => {
  it("announces the new size alone and leaves the document untouched", () => {
    const state = createAppState();
    const result = reduce(state, { type: "settings", patch: { equationScale: 1.6 } });
    expect(result.state.settings.equationScale).toBe(1.6);
    expect(result.announcement?.text).toBe("Equation size 1.6 times.");
    expect(result.state.speechLine).toBe(result.announcement?.text);
    expect(result.state.tree).toBe(state.tree);
    expect(result.state.cursor).toEqual(state.cursor);
    expect(result.state.history).toHaveLength(state.history.length);

    const normal = reduce(state, { type: "settings", patch: { equationScale: 1 } });
    expect(normal.announcement?.text).toBe("Equation size normal.");
  });

  it("clamps a hand-sent multiplier through the reducer", () => {
    const state = createAppState();
    const huge = reduce(state, { type: "settings", patch: { equationScale: 40 } });
    expect(huge.state.settings.equationScale).toBe(EQUATION_SCALE.max);
    const tiny = reduce(state, { type: "settings", patch: { equationScale: 0 } });
    expect(tiny.state.settings.equationScale).toBe(EQUATION_SCALE.min);
    expect(tiny.state.tree).toBe(state.tree);
  });

  it("does not leak into MathML, LaTeX or the alt text", () => {
    const state = createAppState();
    const small = exportTree(state.tree);
    const large = reduce(state, { type: "settings", patch: { equationScale: 2 } }).state;
    const enlarged = exportTree(large.tree);
    expect(enlarged.mathml).toBe(small.mathml);
    expect(enlarged.latex).toBe(small.latex);
    expect(enlarged.altText).toBe(small.altText);
  });
});

describe("review-203: the control and the stylesheet agree", () => {
  const input = /<input[^>]*id="equation-scale"[^>]*>/.exec(html)?.[0] ?? "";

  it("draws the sheet at the multiplied designed size", () => {
    expect(css).toMatch(/--equation-scale:\s*1;/);
    // Both .math-surface rules carry the multiplier; the studio rule at the end
    // of the sheet is the one that wins, and the earlier one must not ignore it.
    const surfaces = css.match(/font-size:\s*calc\(clamp\([^)]*\)\s*\*\s*var\(--equation-scale\)\);/g);
    expect(surfaces).not.toBeNull();
    expect(surfaces).toHaveLength(2);
  });

  it("offers a labelled slider over the same range", () => {
    expect(input).toContain('type="range"');
    expect(input).toContain(`min="${EQUATION_SCALE.min}"`);
    expect(input).toContain(`max="${EQUATION_SCALE.max}"`);
    expect(input).toContain(`step="${EQUATION_SCALE.step}"`);
    expect(input).toContain('aria-describedby="equation-scale-hint"');
    // The range needs an accessible name of its own; the legend is not one.
    expect(html).toContain('<label class="visually-hidden" for="equation-scale">Equation size</label>');
    expect(html).toContain('<output id="equation-scale-value" for="equation-scale">normal</output>');
    // The description the input points at must exist, or ORCA names nothing.
    expect(html).toContain('id="equation-scale-hint"');
    // One element per id: a second #equation-scale would take the first one's
    // label and the listener would bind to the wrong node.
    expect(html.match(/id="equation-scale"/g)).toHaveLength(1);
    expect(html.match(/id="equation-scale-value"/g)).toHaveLength(1);
  });
});
