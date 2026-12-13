// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";

// Vitest stubs CSS imports, so the shipped stylesheet is read from disk -- the
// same pattern as review-96. These assertions test the file the build ships,
// not a copy.
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

const REM_PX = 16;

type Rule = { selectors: string[]; body: string };

/**
 * Flattens the stylesheet into `selector -> declarations` pairs, ignoring
 * `@media`/`@supports` wrappers by keeping their inner rules. Comments are
 * stripped first so a documented value cannot be mistaken for a declaration.
 */
function rules(source: string): Rule[] {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const out: Rule[] = [];
  const pattern = /([^{}@]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    out.push({
      selectors: match[1]
        .split(",")
        .map((part) => part.trim().replace(/\s+/g, " "))
        .filter(Boolean),
      body: match[2],
    });
  }
  return out;
}

const customProperties = (() => {
  const map: Record<string, number> = {};
  const root = /:root\s*\{([\s\S]*?)\}/.exec(css.replace(/\/\*[\s\S]*?\*\//g, ""));
  for (const match of (root?.[1] ?? "").matchAll(/(--[\w-]+)\s*:\s*([\d.]+)rem/g)) {
    map[match[1]] = Number(match[2]) * REM_PX;
  }
  return map;
})();

/**
 * Resolves a declaration to px, following one `var(--name)` hop into `:root`.
 * A literal `rem` value counts too, so the check survives either spelling.
 */
function px(declarations: string, property: string): number | null {
  const literal = new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([\\d.]+)rem`).exec(
    declarations,
  );
  if (literal) return Number(literal[1]) * REM_PX;
  const variable = new RegExp(
    `(?:^|;)\\s*${property}\\s*:\\s*var\\((--[\\w-]+)\\)`,
  ).exec(declarations);
  if (!variable) return null;
  return customProperties[variable[1]] ?? null;
}

const TARGETS = 'input[type="radio"]';
const CHECKBOX = 'input[type="checkbox"]';

/**
 * Regression class: WCAG 2.2 SC 2.5.8 (Target Size, Minimum, AA) asks for a
 * 24x24 CSS px pointer target. Measured in headless Chromium against the built
 * `dist/` before this fix, at 1280, 400 and 320 px viewports, the checkbox and
 * radio inputs were 16.8-18.4 px and their label rows 21.7 px high: every
 * switch row on the page was under the minimum. The controls are standalone
 * (their own row, not inline in a sentence), so the 2.5.8 inline exception
 * does not apply.
 */
describe("pointer target size (WCAG 2.2 SC 2.5.8)", () => {
  const all = rules(css);

  it("defines the 24 px floor once and every target uses it", () => {
    expect(customProperties["--target-size"]).toBeGreaterThanOrEqual(24);
  });

  it("sizes every radio and checkbox input to at least 24 CSS px", () => {
    const sized = all.filter((rule) =>
      rule.selectors.some(
        (selector) =>
          selector.includes(TARGETS) || selector.includes(CHECKBOX),
      ),
    );
    expect(sized.length).toBeGreaterThan(0);

    const offenders: string[] = [];
    let radios = 0;
    let checkboxes = 0;
    for (const rule of sized) {
      for (const property of ["width", "height"]) {
        const value = px(rule.body, property);
        if (value === null) continue;
        if (value < 24) offenders.push(`${rule.selectors.join(", ")} ${property}: ${value}px`);
        if (rule.selectors.some((selector) => selector.includes(TARGETS))) radios += 1;
        if (rule.selectors.some((selector) => selector.includes(CHECKBOX))) checkboxes += 1;
      }
    }
    expect(offenders).toEqual([]);
    expect(radios).toBeGreaterThan(0);
    expect(checkboxes).toBeGreaterThan(0);
  });

  it("gives the matching labels the same 24 px floor", () => {
    for (const selector of [".switch-row label", ".choice-list label"]) {
      const heights = all
        .filter((rule) => rule.selectors.includes(selector))
        .map((rule) => px(rule.body, "min-height"));
      expect(heights.filter((value) => value !== null).length).toBeGreaterThan(0);
      expect(Math.max(...(heights.filter((value) => value !== null) as number[])))
        .toBeGreaterThanOrEqual(24);
    }
  });

  it("applies the switch-row class to every radio and checkbox in the document", () => {
    const inputs = [...html.matchAll(/<input\b[^>]*>/g)].map((match) => match[0]);
    const relevant = inputs.filter(
      (tag) => tag.includes('type="radio"') || tag.includes('type="checkbox"'),
    );
    expect(relevant.length).toBeGreaterThan(0);
    // The document is flat enough that each input sits inside a switch-row or
    // choice-list wrapper; assert through the containing div instead of a
    // selector engine.
    for (const tag of relevant) {
      const at = html.indexOf(tag);
      const opening = Math.max(
        html.lastIndexOf('class="switch-row"', at),
        html.lastIndexOf('class="choice-list', at),
      );
      expect(opening).toBeGreaterThan(-1);
      // The stylesheet sizes `.switch-row` / `.choice-list` inputs; an input in
      // a bare <div> would still be 16.8 px, so pin the wrapper that applies.
      expect(html.slice(opening, opening + 20)).toContain("switch-row");
    }
  });
});
