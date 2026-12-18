/**
 * Review 560: axe-core `nested-interactive` (serious, count 1, node: #orb-stage).
 *
 * Measured evidence from the test lab: the only node in the document that
 * contained an interactive control inside another interactive control was
 * #orb-stage. Root cause: index.html marks the stage wrapper as an interactive
 * control (`div[role="button"][tabindex="0"]`) while the orb-ui island, which
 * is mounted *inside* that wrapper (see src/main.ts ~4734), renders its own
 * `<button type="button" data-orb-ui-slot="control">`. An axe role=button has
 * "children presentational", so wrapping a focusable <button> in it is a
 * nested-interactive violation: screen readers announce two buttons for one
 * control and the inner button's activation is ambiguous.
 *
 * The fix keeps exactly one interactive control, the island's <button>, and
 * demotes the wrapper to a plain presentational container.
 */
/// <reference types="vite/client" />
// node:fs is available at test time but untyped in this project's shared
// tsconfig (which lists only vitest globals in "types"), same as tests/C-surface.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import html from "../index.html?raw";
import orbIslandSrc from "../src/ui/orb-island.tsx?raw";
import { orbIsland } from "../src/ui/orb-island";

const indexHtml: string = html;

/** The literal #orb-stage opening tag from the shipped index.html. */
function orbStageTag(): string {
  const m = indexHtml.match(/<div[^>]*id="orb-stage"[^>]*>/);
  if (!m) throw new Error("#orb-stage tag not found in index.html");
  return m[0];
}

/** Focusable / interactive descendants of an axe "button" role are illegal. */
function containsInteractiveDescendant(markup: string): boolean {
  return /<(button|a\s[^>]*href|input|select|textarea)\b/.test(markup) || /\brole="(button|link)"/.test(markup);
}

describe("review 560: #orb-stage no longer nests an interactive control", () => {
  it("reproduces the violation: the island renders its own focusable role=button control", () => {
    const island = renderToStaticMarkup(orbIsland({ state: "idle", level: 0 }));
    // measured markup: orb-ui's root is <div role="button" tabindex="0" aria-label=...>
    expect(island).toMatch(/role="button"/);
    expect(island).toMatch(/tabindex="0"/);
    expect(containsInteractiveDescendant(island)).toBe(true);
    // ...so a role=button wrapper (#orb-stage, role=button) around it nested an
    // interactive control inside an interactive control -> axe nested-interactive.
  });

  it("keeps the stage as a plain container (no role=button, no tabindex)", () => {
    const stage = orbStageTag();
    expect(stage).not.toMatch(/\brole="button"/);
    expect(stage).not.toMatch(/\btabindex=/i);
    // aria-pressed is only valid on an interactive role; it moves with the role.
    expect(stage).not.toMatch(/\baria-pressed=/);
  });

  it("stays the labelled, state-carrying page anchor the root contract needs", () => {
    const stage = orbStageTag();
    expect(stage).toContain('id="orb-stage"');
    expect(stage).toContain('data-state="idle"');
    // the label survives so the region is still named for assistive tech
    expect(stage).toMatch(/aria-label="Speak a command or equation"/);
  });

  it("still exposes exactly one interactive control inside the stage", () => {
    const island = renderToStaticMarkup(orbIsland({ state: "listening", level: 0.4 }));
    expect(island.match(/role="button"/g)?.length).toBe(1);
    expect(island.match(/tabindex="0"/g)?.length).toBe(1);
    expect(island).toContain('aria-label="Speak a command or equation"');
  });

  it("declares the demotion in source so the contract cannot silently regress", () => {
    expect(orbIslandSrc).toMatch(/nested-interactive/);
  });
});
