// Pass 243 — design: the plot box and the SVG drawing space disagreed about
// its shape, so the marks inside were drawn by two different scales.
//
// Measured in headless Chromium against the built dist/ before this fix, using
// the SVG's own getScreenCTM (one viewBox unit in CSS px, per axis) and a
// rendered marker's bounding box:
//   1280px  box 409x304  scaleX 0.679  scaleY 0.888  marker 5.43x7.11 CSS px
//    768px  box 663x240  scaleX 1.101  scaleY 0.700  marker 8.81x5.60 CSS px
//    390px  box 320x218  scaleX 0.530  scaleY 0.636  marker 4.24x5.09 CSS px
//    320px  box 254x192  scaleX 0.420  scaleY 0.559  marker 3.36x4.47 CSS px
// The viewBox was 600x340 while a `height: clamp(...)` sized the box
// independently of its fluid width, and preserveAspectRatio="none" filled that
// box anyway. Every named point and the probe dot therefore rendered as an
// ellipse whose orientation flipped between breakpoints, one x unit was worth a
// different distance than one y unit, and the drawn slope disagreed with the
// exact root/vertex numbers printed next to it.
//
// After the fix (viewBox 4:3, width-driven box) the same probe reports
// distort 0.0%, scaleX == scaleY on all four widths, and square markers
// (5.43x5.42 / 5.66x5.65 / 4.24x4.23 / 3.36x3.35).
//
// These assertions keep the four places that must agree in agreement: the
// viewBox in index.html, the CSS box ratio, the absence of an independent
// height, and the drawing-space defaults in the model builders.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const viewSource = readFileSync(new URL("../src/ui/view.ts", import.meta.url), "utf8");
const piecewiseSource = readFileSync(new URL("../src/ui/piecewise.ts", import.meta.url), "utf8");

/** Every `#graph { ... }` block, at any nesting/indentation. */
function graphRules(): string[] {
  return [...css.matchAll(/(?:^|\s)#graph\s*\{([^}]*)\}/g)].map((match) => match[1] ?? "");
}

function viewBox(): { width: number; height: number } {
  const match = html.match(/id="graph"[\s\S]{0,300}?viewBox="0 0 (\d+) (\d+)"/);
  if (!match) throw new Error("index.html must declare #graph with a viewBox");
  return { width: Number(match[1]), height: Number(match[2]) };
}

function defaultSize(source: string, file: string): { width: number; height: number } {
  const match = source.match(/size: Size = \{ width: (\d+), height: (\d+), padding: \d+ \}/);
  if (!match) throw new Error(`${file} must declare a default Size`);
  return { width: Number(match[1]), height: Number(match[2]) };
}

describe("pass 243 — plot box keeps the viewBox shape", () => {
  it("declares a 4:3 viewBox", () => {
    const box = viewBox();
    expect(box.width / box.height).toBeCloseTo(4 / 3, 5);
  });

  it("sizes the element by its width, not by an independent height", () => {
    const rules = graphRules();
    expect(rules.length).toBeGreaterThan(0);

    // Any fixed `height` on #graph would let the box drift from the viewBox
    // shape again, because preserveAspectRatio="none" then stretches the
    // contents. `height: auto` is the only value that defers to the ratio.
    const offenders = rules
      .map((body) => body.match(/(?:^|[;{\s])height\s*:\s*([^;}]+)/))
      .filter((match): match is RegExpMatchArray => Boolean(match))
      .filter((match) => (match[1] ?? "").trim() !== "auto")
      .map((match) => match[0].trim());
    expect(offenders, "#graph must not set height; let aspect-ratio derive it").toEqual([]);

    const ratio = rules
      .map((body) => body.match(/aspect-ratio\s*:\s*([\d.]+)\s*\/\s*([\d.]+)/))
      .find(Boolean);
    expect(ratio, "#graph must declare an aspect-ratio").toBeTruthy();
    const declared = Number(ratio?.[1]) / Number(ratio?.[2]);
    const box = viewBox();
    expect(declared).toBeCloseTo(box.width / box.height, 4);
  });

  it("draws in the viewBox's own coordinate space", () => {
    const box = viewBox();
    for (const [source, file] of [
      [viewSource, "src/ui/view.ts"],
      [piecewiseSource, "src/ui/piecewise.ts"],
    ] as const) {
      const size = defaultSize(source, file);
      expect(size.width, `${file} default width`).toBe(box.width);
      expect(size.height, `${file} default height`).toBe(box.height);
    }
  });

  it("keeps a bounded plot height so a wide column cannot sprawl", () => {
    const rules = graphRules();
    const cap = rules
      .map((body) => body.match(/max-inline-size\s*:\s*([\d.]+)rem/))
      .find(Boolean);
    expect(cap, "#graph must cap its inline size").toBeTruthy();
    // 20rem x 4/3, the previous maximum plot height.
    expect(Number(cap?.[1]) * (3 / 4)).toBeCloseTo(20, 1);
  });
});
