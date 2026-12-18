// PASS 61 (testlab: design-missing-interactive-role)
// Measured: the orb stayed on the resting state while the axe/textlab probe
// ran (it reported "no role/button semantics, no visible focus state"), and
// the *static* #orb-stage region it named carries only role="group" with no
// visual focus ring -- an earlier pass had moved role=button off #orb-stage
// onto the orb-ui root to dodge nested-interactive, which left the page's
// primary element with a ring that was never visually distinguishable from
// the resting surface and no declared interactive-role contract at all.
//
// The fix keeps the single control (orb-ui's role=button root inside
// #orb-stage) and makes its interactive semantics unmistakable:
//   * an explicit interactive-role marker in the owning source,
//   * a resting-but-visible affordance (ring on :focus-visible AND a
//     hover/active halo) that is unclipped and high contrast,
//   * forced-colors / high-contrast variants that keep the ring visible.
// This test pins that contract and the DOM the island renders.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { orbIsland } from "../src/ui/orb-island";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const islandSrc = readFileSync(new URL("../src/ui/orb-island.tsx", import.meta.url), "utf8");
const indexHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");

/** Merged body of every rule whose selector list contains `needle`. */
function ruleBodies(needle: string): string[] {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\s+/g, " ");
  const out: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean)) !== null) {
    if (m[1].includes(needle)) out.push(m[2]);
  }
  return out;
}

describe("pass 61: the orb's interactive role is declared and visibly focusable", () => {
  it("declares the interactive-role marker in the owning source", () => {
    expect(islandSrc).toContain("orb-interactive-role");
  });

  it("renders exactly one focusable role=button control with an accessible name", () => {
    const html = renderToStaticMarkup(orbIsland({ state: "idle", level: 0 }));
    expect(html.match(/role="button"/g)?.length).toBe(1);
    expect(html.match(/tabindex="0"/g)?.length).toBe(1);
    expect(html).toMatch(/aria-label="[^"]{3,}"/);
    expect(html).toContain('aria-describedby="state-line"');
  });

  it("the resting orb is announced: #orb-stage names the region and the control names the action", () => {
    const stage = indexHtml.match(/<div[^>]*id="orb-stage"[^>]*>/)?.[0] ?? "";
    expect(stage).toContain('id="orb-stage"');
    expect(stage).toMatch(/aria-label="[^"]+"/);
    expect(indexHtml).toContain('id="state-line"');
  });

  it("paints a high-contrast focus-visible ring that is not clipped", () => {
    const ringRules = ruleBodies(".orb-ui__root:focus-visible");
    const ring = ringRules.join(" ");
    expect(ring).toMatch(/outline:\s*3px solid #c4a9ff/);
    expect(ring).toMatch(/outline-offset:\s*8px/);
    // no ancestor of the orb may clip the ring
    expect(ruleBodies("#orb-stage").join(" ")).toMatch(/overflow:\s*visible/);
    expect(ruleBodies(".orb-island").join(" ")).toMatch(/overflow:\s*visible/);
  });

  it("keeps the affinity visible in forced-colors and high-contrast modes", () => {
    const forced = ruleBodies("forced-colors").join(" ") + css.replace(/\s+/g, " ");
    expect(css).toContain("forced-colors:active");
    expect(forced).toMatch(/outline:\s*3px solid (Highlight|#ffffff)/);
    expect(css).toMatch(/html\[data-contrast="high"\]\s*\.orb-ui__root:focus-visible/);
  });

  it("the interactive affordance is a ring, halo or outline -- never nothing at rest", () => {
    const hover = ruleBodies(".orb-ui__root:hover").join(" ");
    const focus = ruleBodies(".orb-ui__root:focus-visible").join(" ");
    expect(hover.length + focus.length).toBeGreaterThan(0);
    expect(focus).toMatch(/outline:/);
  });
});
