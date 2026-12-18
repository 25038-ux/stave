// PASS 28 (testlab: design-missing-screen-reader-label, desktop-1280x800)
// Measured: the resting stage paints "#state-line" -> "Your turn." next to the
// `stave.` wordmark with NO aria-live context, and the orb control is not
// linked to it. Screen-reader users therefore never learn the app state, nor
// that the orb is the primary control.
//
// The fix has three halves, each pinned here:
//   1. #state-line in index.html is a polite live region (role=status +
//      aria-live="polite"), so every state change is announced.
//   2. #orb-stage is described by the state line (aria-describedby="state-line").
//   3. The orb-ui control the island renders carries the same describedby, so
//      the linked control is the one that actually takes focus.
//
// src/style.css keeps `#state-line` unstyled-on-aria (no display:none) so the
// live region stays in the accessibility tree.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { orbIsland } from "../src/ui/orb-island";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

/** The one literal tag for an element id (attributes only, self-contained). */
function tagFor(id: string): string {
  const tag = html.match(new RegExp(`<[a-z][^>]*\\bid="${id}"[^>]*>`))?.[0];
  if (!tag) throw new Error(`no element with id="${id}" in index.html`);
  return tag;
}

describe("pass 28: state line is a polite live region and describes the orb", () => {
  it("marks #state-line as a polite live region", () => {
    const tag = tagFor("state-line");
    expect(tag).toContain('aria-live="polite"');
    expect(tag).toContain('role="status"');
    expect(tag).not.toMatch(/aria-live="off"/);
  });

  it("links the orb stage to the state line with aria-describedby", () => {
    expect(tagFor("orb-stage")).toContain('aria-describedby="state-line"');
  });

  it("gives the orb-ui control the same describedby, so the focusable control is linked", () => {
    const markup = renderToStaticMarkup(orbIsland({ state: "idle", level: 0 }));
    expect(markup).toContain('aria-describedby="state-line"');
    // exactly one control and it carries the description
    expect(markup.match(/role="button"/g)?.length).toBe(1);
    const control = markup.match(/<[a-z]+[^>]*role="button"[^>]*>/)?.[0] ?? "";
    expect(control).toContain('aria-describedby="state-line"');
  });

  it("keeps the state line in the accessibility tree (not display:none)", () => {
    const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8").replace(
      /\/\*[\s\S]*?\*\//g,
      " ",
    );
    const rules = css.match(/[^{}]*#state-line[^{}]*\{[^{}]*\}/g) ?? [];
    for (const rule of rules) {
      expect(rule).not.toMatch(/display:\s*none/);
      expect(rule).not.toMatch(/visibility:\s*hidden/);
    }
  });
});
