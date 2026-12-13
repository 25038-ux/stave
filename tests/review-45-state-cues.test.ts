/// <reference types="vite/client" />
// Vitest stubs CSS/TS imports, so the stylesheet and markup are read from disk.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import mainSource from "../src/main.ts?raw";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

/**
 * Pass 45 state-cue contract.
 *
 * Measured in the built app (headless Chromium, 1280x900) before this pass:
 * a disabled Undo computed to colour `rgba(242, 244, 248, 0.72)`, border
 * `rgba(242, 244, 248, 0.12)` and `cursor: pointer` — identical to the enabled
 * "Reset quadratic demo" quiet button. `#piecewise-button[aria-pressed="true"]`
 * was likewise pixel-identical to its idle state. Screen-reader users were told
 * the state; sighted keyboard users were not.
 *
 * These tests pin the CSS/markup contract only. They are not a browser or
 * contrast audit, and they make no accessibility-conformance claim: the cue is
 * required to *reinforce* the state, never to carry it alone.
 */

/** Declarations of the rule whose selector list contains `selector` exactly. */
function block(selector: string): string {
  // Comments sit between rules, so strip them before splitting on braces.
  const sheet = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const rule of sheet.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const selectors = rule[1].split(",").map((part: string) => part.trim());
    if (selectors.includes(selector)) return rule[2];
  }
  return "";
}

describe("pass 45: disabled controls read as inert", () => {
  const disabled = block(".button:disabled");

  it("dims the label, the hairline and the cursor", () => {
    expect(disabled).toContain("color: var(--ink-faint)");
    expect(disabled).toContain("border-color: rgba(242, 244, 248, 0.08)");
    expect(disabled).toContain("cursor: not-allowed");
    expect(disabled).toContain("background: transparent");
  });

  it("does not restore the hover hairline on a dead control", () => {
    expect(block(".button:disabled:hover")).toContain(
      "border-color: rgba(242, 244, 248, 0.08)",
    );
  });

  it("targets the two controls the app actually disables", () => {
    // Undo and Redo are the only buttons main.ts toggles `disabled` on.
    const toggled = mainSource.match(/\.disabled = /g) ?? [];
    expect(toggled).toHaveLength(3); // undo, redo, and the remove-button guard
    expect(html).toMatch(/<button id="undo-button"[^>]*disabled>/);
    expect(html).toMatch(/<button id="redo-button"[^>]*disabled>/);
  });
});

describe("pass 45: pressed and expanded controls show their state", () => {
  it("tints both attribute states with the structure colour", () => {
    for (const selector of ['.button[aria-pressed="true"]', '.button[aria-expanded="true"]']) {
      const rule = block(selector);
      expect(rule).toContain("rgba(34, 224, 200, 0.12)");
      expect(rule).toContain("border-color: rgba(34, 224, 200, 0.55)");
      expect(rule).toContain("color: var(--ink)");
    }
  });

  it("wins over the hover tint by source order", () => {
    // Same specificity as `.button-accent:hover`; the later block is the one
    // that applies, so a moved rule would silently lose the cue.
    expect(css.indexOf(".button-accent:hover")).toBeLessThan(
      css.indexOf('.button[aria-pressed="true"]'),
    );
    expect(css.indexOf(".button-quiet {")).toBeLessThan(css.indexOf(".button:disabled"));
  });

  it("keeps the quiet variant legible when pressed", () => {
    expect(block('.button-quiet[aria-pressed="true"]')).toContain(
      "background: rgba(34, 224, 200, 0.12)",
    );
  });

  it("is backed by a label change, so colour is never the only cue", () => {
    expect(html).toMatch(/aria-pressed="false"/);
    expect(html).toMatch(/aria-expanded="false"/);
    expect(mainSource).toContain('"Back to quadratic graph"');
    expect(mainSource).toContain('"Hide preview"');
    expect(mainSource).toContain('"Show preview"');
  });
});

describe("pass 45: prose keeps a readable measure", () => {
  it("caps hints at 70ch, inside the 45-75ch comfort range", () => {
    const hint = block(".hint");
    const cap = hint.match(/max-width:\s*(\d+)ch/);
    expect(cap).not.toBeNull();
    const ch = Number(cap?.[1]);
    expect(ch).toBeGreaterThanOrEqual(45);
    expect(ch).toBeLessThanOrEqual(75);
  });

  it("caps the footer prose without shrinking the narrow layout", () => {
    // 46rem measured 88 characters at the default body size; the min() keeps
    // small screens on their existing single-column width.
    expect(block(".site-footer p")).toContain("max-width: min(46rem, 70ch)");
  });
});
