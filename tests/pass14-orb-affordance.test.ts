// PASS 14 (testlab: design-orb-affordance)
// Measured: the orb-ui control inside #orb-stage rendered as
//   <button class="orb-ui__root orb-ui--circle orb-ui__control" role="button"
//           tabindex="0" aria-label="Speak a command or equation"> with painted child
//   span[data-orb-ui-slot="surface"] (121x121)
// and there was NO focus ring, hover or active affordance anywhere: grep of
// src/*.css for .orb-ui__control / .orb-ui__surface / focus-visible returned
// nothing. This regression test pins the `orb-affordance` layer in the owning
// stylesheet and the accessible control contract the island renders.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { orbIsland } from "../src/ui/orb-island";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const flat = css.replace(/\s+/g, " ");

/** All bodies of rules whose selector list contains `needle` (comments stripped). */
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

/** Merged body for `needle`, throwing when no rule matches. */
function ruleBody(needle: string): string {
  const bodies = ruleBodies(needle);
  if (bodies.length === 0) throw new Error(`rule not found: ${needle}`);
  return bodies.join(" ");
}

describe("pass 14: orb affordance (focus ring + hover/active halo, unclipped)", () => {
  it("carries the orb-affordance marker comment in the stylesheet", () => {
    expect(css).toContain("orb-affordance");
  });

  it("gives the orb-ui control a high-contrast focus ring with outline-offset", () => {
    const body = ruleBody(".orb-ui__control:focus-visible");
    expect(body).toMatch(/outline:\s*\d+px solid #(?:[0-9a-fA-F]{3,8})/);
    expect(body).toMatch(/outline-offset:\s*\d+px/);
  });

  it("gives the painted surface a subtle halo/brightness affordance on hover and active", () => {
    for (const sel of [".orb-ui__control:hover .orb-ui__surface", ".orb-ui__control:hover .orb-ui__surface,.orb-ui__control:focus-visible .orb-ui__surface", ".orb-ui__control:active .orb-ui__surface"]) {
      const body = ruleBody(sel);
      expect(body).toMatch(/filter:\s*brightness\(/);
      expect(body).toMatch(/(box-shadow:\s*0 0|outline:)/);
    }
  });

  it("keeps #orb-stage and its ancestors from clipping the ring", () => {
    expect(ruleBody("#orb-stage")).toMatch(/overflow:\s*visible/);
    expect(ruleBodies(".orb-island").join(" ")).toMatch(/overflow:\s*visible/);
  });

  it("keeps orb-island's single control: role=button, tabIndex=0, aria-label Speak a command or equation", () => {
    const html = renderToStaticMarkup(orbIsland({ state: "idle", level: 0 }));
    expect(html).toContain('role="button"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('aria-label="Speak a command or equation"');
    expect(html.match(/role="button"/g)?.length).toBe(1);
  });
});
