// Pass 117 — design critique: the export read-only textarea was rendered as an
// unstyled browser default. `.export-output` had a full rule in src/style.css,
// but the markup carried only `id="export-output"`, no class, so the rule never
// matched. Measured in headless Chromium against the built dist/ before the fix
// (1280 and 320): font-size 13.3333px (off the --text scale), padding 2px,
// background rgb(59,59,59), border rgb(133,133,133), line-height normal,
// min-height 0px. After the fix: 13px / var(--text-sm), monospace family,
// 9.6px 11.2px padding, rgba(8,9,11,0.7) fill, 112px min-height, and the
// `.export-output:focus` colour cue (structure border + ink text) applies.
//
// Vitest stubs CSS imports, so the stylesheet is read from disk, as in
// tests/review-34-visual-hierarchy.test.ts.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

function rule(selector: string): string {
  const start = css.indexOf(selector);
  expect(start, `missing CSS rule ${selector}`).toBeGreaterThanOrEqual(0);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  return css.slice(open + 1, close);
}

/** The textarea markup, so ordering of attributes does not decide the test. */
function exportTextarea(): string {
  const start = html.indexOf('id="export-output"');
  expect(start, "missing #export-output").toBeGreaterThanOrEqual(0);
  const open = html.lastIndexOf("<textarea", start);
  const close = html.indexOf(">", start);
  return html.slice(open, close + 1);
}

describe("export textarea carries the class its stylesheet targets", () => {
  it("has class=export-output on the element with id export-output", () => {
    const tag = exportTextarea();
    expect(tag).toContain('id="export-output"');
    expect(tag).toMatch(/class="[^"]*\bexport-output\b[^"]*"/);
  });

  it("keeps the readonly contract alongside the class", () => {
    expect(exportTextarea()).toContain("readonly");
  });

  it("sets monospace typesetting from the type scale, not the UA default", () => {
    const body = rule(".export-output");
    expect(body).toMatch(/font-family:\s*ui-monospace/);
    expect(body).toMatch(/font-size:\s*var\(--text-sm\)/);
    expect(body).toMatch(/line-height:\s*1\.5/);
    // The 112px floor is what kept the empty field from collapsing.
    expect(body).toMatch(/min-height:\s*7rem/);
  });

  it("gives the field a control edge and a distinct focus cue", () => {
    expect(rule(".export-output")).toMatch(/border:\s*1px solid var\(--edge-control\)/);
    const focus = rule(".export-output:focus");
    expect(focus).toMatch(/border-color:\s*var\(--structure\)/);
    expect(focus).toMatch(/color:\s*var\(--ink\)/);
  });
});

describe("no dead class selectors in the stylesheet", () => {
  // The bug above was a rule whose class nothing in the app ever sets. Catch
  // the whole class of it: every `.class` selector in src/style.css must appear
  // in index.html or in a src/ module (classList.add, className, template
  // strings). Generated state classes are covered because they are literals in
  // the module that applies them.
  const srcDir = new URL("../src/", import.meta.url);
  const sources = [
    html,
    ...(readdirSync(srcDir, { recursive: true }) as string[])
      .filter((path) => path.endsWith(".ts") || path.endsWith(".tsx"))
      .map((path) => readFileSync(new URL(path, srcDir), "utf8")),
    // pass 14 (marker: orb-affordance): orb-ui paints its own
    // data-orb-ui-slot="surface"/"control" classes at runtime; the stylesheet
    // targets those painted classes, so they are not dead selectors even
    // though no repo source spells them.
    // pass 22 (marker: orb-active-visual): orb-ui also paints "orb-ui__content"
    // at runtime (the rAF loop writes its inline transform/filter), so the
    // active-state rules that override it are not dead selectors either.
    // pass 58 (marker: orb-focus-visible): orb-ui paints "orb-ui__root" on the
    // focusable root div (<div class="orb-ui__root" role="button" tabindex="0">)
    // that orb-island inserts; the :focus-visible ring now targets it.
    // pass 169 (marker: real-a2ui-surface): the official @a2ui/react renderer
    // paints "a2ui-text" on its Text nodes at runtime, so the official-surface
    // typography rules target a runtime-painted class as well.
    "orb-ui__control orb-ui__surface orb-ui__content orb-ui__root a2ui-text",
  ].join("\n");

  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const classSelectors = new Set<string>();
  for (const match of withoutComments.matchAll(/([^{}]+)\{/g)) {
    const selector = match[1].trim();
    if (selector.startsWith("@") || selector.startsWith(":root")) continue;
    for (const cls of selector.matchAll(/\.([A-Za-z][\w-]*)/g)) classSelectors.add(cls[1]);
  }

  it("found the stylesheet's class selectors", () => {
    expect(classSelectors.size).toBeGreaterThan(40);
    expect(classSelectors.has("export-output")).toBe(true);
  });

  it("every class selector is used by index.html or a src module", () => {
    const unused = [...classSelectors]
      .filter((cls) => !new RegExp(`(^|[^\\w-])${cls}([^\\w-]|$)`).test(sources))
      .sort();
    expect(unused).toEqual([]);
  });

  it("drops the .export-note rule that no element ever carried", () => {
    expect(css).not.toContain(".export-note");
  });
});
