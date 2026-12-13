// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/**
 * Pass 99 visual pass: grouping and hierarchy, measured in built `dist/` in
 * headless Chromium before and after.
 *
 * Before: the graph card was figure -> 8-button "Sound and speech" group ->
 * "Named points" -> scrub. The scrub slider is the graph's own keyboard
 * control, yet it was the 11th focusable in the card: 10 Tab presses from the
 * figure, 334 px below it at 1280 px and 724 px below it at 320 px. The
 * Piecewise loader, which replaces the document, sat inside the audio group.
 * Independently, h1 computed to 28 px while the equation hero computed to
 * 25.6 px at 320 px, so the brand was the largest text on the page.
 *
 * After: scrub 116 px / 159 px below the figure and focusable #1 in the card;
 * the loader has its own labelled group; hero 32 px vs brand 24 px at 320 px
 * and 41.6 px vs 36 px at 1280 px. No behaviour, tree, speech or export
 * contract changed — the buttons keep their ids and handlers.
 */

/** Everything between the graph card's opening tag and its closing section. */
const graphCard = html.slice(
  html.indexOf('<section class="panel panel-graph"'),
  html.indexOf("</section>", html.indexOf('<section class="panel panel-graph"')),
);

/**
 * Rules are matched loosely: as in review-34, selector then first balanced
 * block. Returns "" when the selector is absent so a deletion fails loudly in
 * the assertions that read it.
 */
function rule(selector: string, source = css): string {
  const start = source.indexOf(selector);
  if (start < 0) return "";
  const open = source.indexOf("{", start);
  const close = source.indexOf("}", open);
  return source.slice(open + 1, close);
}

/** The body of the narrow-viewport media query, so overrides are read in context. */
function narrowBlock(): string {
  const start = css.indexOf("@media (max-width: 30rem)");
  expect(start, "the 30rem single-column breakpoint must exist").toBeGreaterThanOrEqual(0);
  let depth = 0;
  let i = css.indexOf("{", start);
  const from = i + 1;
  for (; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  return css.slice(from, i);
}

describe("the curve's own keyboard control sits next to the curve", () => {
  it("puts the scrub slider immediately after the graph figure", () => {
    const figureEnd = graphCard.indexOf("</figure>");
    const scrub = graphCard.indexOf('id="scrub"');
    const firstGroup = graphCard.indexOf('id="points-group-label"');
    expect(figureEnd).toBeGreaterThanOrEqual(0);
    expect(scrub).toBeGreaterThan(figureEnd);
    expect(firstGroup).toBeGreaterThan(scrub);
    // Nothing focusable may be inserted between the figure and the slider.
    const between = graphCard.slice(figureEnd + "</figure>".length, graphCard.indexOf('<div class="scrub-row">'));
    expect(between).not.toMatch(/<(button|input|select|textarea)\b/);
  });

  it("makes the scrub the first focusable control of the graph card", () => {
    // Slice at the row wrapper, not at the id attribute: the latter lands
    // inside the scrub's own <input> tag and would match itself.
    const rowStart = graphCard.indexOf('<div class="scrub-row">');
    expect(rowStart).toBeGreaterThanOrEqual(0);
    expect(graphCard.slice(0, rowStart)).not.toMatch(/<(button|input|select|textarea)\b/);
    expect(graphCard.match(/<(button|input|select|textarea)\b/g)?.length).toBeGreaterThan(10);
  });

  it("keeps the named points as the second way along the curve", () => {
    const points = graphCard.indexOf('id="points-group-label"');
    const sound = graphCard.indexOf('id="sound-group-label"');
    expect(points).toBeGreaterThanOrEqual(0);
    expect(sound).toBeGreaterThan(points);
    expect(graphCard.indexOf('id="named-prev-button"')).toBeLessThan(
      graphCard.indexOf('id="named-next-button"'),
    );
  });
});

describe("the example loader is not filed under sound", () => {
  it("gives Piecewise its own visible group after the sound actions", () => {
    const sound = graphCard.indexOf('id="sound-group-label"');
    const example = graphCard.indexOf('id="example-group-label"');
    const button = graphCard.indexOf('id="piecewise-button"');
    expect(sound).toBeGreaterThanOrEqual(0);
    expect(example).toBeGreaterThan(sound);
    expect(button).toBeGreaterThan(example);
    // The sound group's own body must not contain the loader.
    expect(graphCard.slice(sound, example)).not.toContain('id="piecewise-button"');
    expect(rule("#example-group-label", graphCard)).toBeDefined();
  });

  it("labels the example group with visible text", () => {
    expect(graphCard).toMatch(/<p class="group-label" id="example-group-label">[^<]+<\/p>/);
    expect(graphCard).toMatch(
      /<div class="playback" role="group" aria-labelledby="example-group-label">[\s\S]*id="piecewise-button"/,
    );
  });

  it("still keeps the sound group's own order and its accent primary", () => {
    const sound = graphCard.slice(
      graphCard.indexOf('id="sound-group-label"'),
      graphCard.indexOf('id="example-group-label"'),
    );
    expect(sound.indexOf('id="play-button"')).toBeGreaterThanOrEqual(0);
    expect(sound.indexOf('id="zero-sweep-button"')).toBeGreaterThan(sound.indexOf('id="play-button"'));
    expect(sound.indexOf('id="stop-button"')).toBeGreaterThan(sound.indexOf('id="zero-sweep-button"'));
    expect(sound).toMatch(/id="play-button" type="button" class="button button-accent"/);
  });
});

describe("the equation stays the largest text at every tested width", () => {
  function px(clampValue: string): number {
    // "clamp(1.75rem, 10vw, 2.3rem)" -> [28, 35.2, 36.8] in px at a 320 viewport.
    const nums = Array.from(clampValue.matchAll(/(-?[\d.]+)(rem|vw|px)/g), (m) => ({
      n: Number(m[1]),
      unit: m[2],
    }));
    expect(nums.length, `unreadable font-size: ${clampValue}`).toBe(3);
    const toPx = (n: number, unit: string) => (unit === "rem" ? n * 16 : unit === "vw" ? (n * 320) / 100 : n);
    return toPx(nums[0].n, nums[0].unit); // the clamp minimum is the worst case
  }

  it("makes the hero's minimum exceed the brand at the 30rem breakpoint", () => {
    const narrow = narrowBlock();
    const brand = /h1\s*\{[^}]*font-size:\s*([^;]+);/.exec(narrow)?.[1]?.trim() ?? "";
    const hero = /\.math-surface\s*\{[^}]*font-size:\s*([^;]+);/.exec(narrow)?.[1]?.trim() ?? "";
    expect(brand, "the breakpoint must pin a brand size").toMatch(/rem$/);
    expect(hero).toMatch(/^clamp\(/);
    const brandPx = Number(brand.replace("rem", "")) * 16;
    expect(px(hero), "hero minimum must beat the brand at 320px").toBeGreaterThan(brandPx);
  });

  it("keeps the hero's display maximum above the brand's maximum", () => {
    const hero = /\.math-surface\s*\{[^}]*font-size:\s*clamp\(([^)]+)\)/.exec(css)?.[1] ?? "";
    const brand = /h1\s*\{[^}]*font-size:\s*clamp\(([^)]+)\)/.exec(css)?.[1] ?? "";
    expect(hero).not.toBe("");
    expect(brand).not.toBe("");
    const parts = (value: string) => value.split(",").map((part) => part.trim());
    const maxPx = (value: string) => {
      const last = parts(value)[2];
      return last.endsWith("rem") ? Number(last.replace("rem", "")) * 16 : Number.parseFloat(last);
    };
    expect(maxPx(hero)).toBeGreaterThan(maxPx(brand));
  });

  it("keeps the hero on its own type step and the caption demoted", () => {
    expect(rule(".expression-caption .expression-summary")).toMatch(/font-size:\s*var\(--text-md\)/);
    expect(rule(".math-surface")).toMatch(/font-size:\s*clamp\(/);
  });
});
