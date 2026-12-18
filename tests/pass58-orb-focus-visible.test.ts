// PASS 58 (testlab: design-focus-visible, minor, mobile-390x844)
// Measured: tabbing to the orb showed no visible keyboard focus indicator.
// Root cause: the focusable element orb-island renders is orb-ui's
// <div class="orb-ui__root orb-ui orb-ui--circle" role="button" tabindex="0">
// (data-orb-ui-slot="root"), while the pass-14 affordance CSS only matched
// `.orb-ui__control` -- a class orb-ui only puts on its *buttons*. So
// `.orb-ui__control:focus-visible` never matched the element that actually
// takes focus, and its only affordance was the UA default outline (none).
// This regression test pins the focus ring on the element that real focus
// lands on, and pins that it is high contrast.
// marker: orb-focus-visible
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { orbIsland } from "../src/ui/orb-island";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/** Concatenated bodies of every top-level rule whose selector list matches `sel`. */
function ruleBodies(sel: string): string[] {
  const out: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css))) {
    const selectors = m[1].split(",").map((s) => s.trim());
    if (selectors.some((s) => s === sel || s.endsWith(" " + sel))) out.push(m[2]);
  }
  return out;
}

function ruleBody(sel: string): string {
  return ruleBodies(sel).join(";");
}

describe("pass 58: keyboard focus is visible on the orb", () => {
  it("orb-island's focusable element is orb-ui's root, not a .orb-ui__control button", () => {
    const html = renderToStaticMarkup(orbIsland({ state: "idle", level: 0 }));
    // the element that receives Tab focus
    expect(html).toMatch(/<div[^>]*role="button"[^>]*aria-label="Speak a command or equation"/);
    expect(html).toMatch(/class="orb-ui__root[^"]*"/);
    expect(html).toContain('data-orb-ui-slot="root"');
    // orb-ui renders no <button> in the controlled "circle" theme, so the
    // pass-14 `.orb-ui__control` selectors were dead CSS for this control.
    expect(html).not.toContain("orb-ui__control");
  });

  it("the orb root has a high-contrast :focus-visible ring", () => {
    for (const sel of [".orb-ui__root:focus-visible", "#orb-stage .orb-ui__root:focus-visible"]) {
      const body = ruleBody(sel);
      expect(body, `no :focus-visible rule for ${sel}`).toMatch(/outline\s*:/);
      expect(body).toMatch(/outline\s*:\s*3px\s+solid\s+#c4a9ff/);
      expect(body).toMatch(/outline-offset/);
    }
  });

  it("the ring is drawn around the whole orb and not clipped by its ancestors", () => {
    // the focusable root must be able to paint outside its own box
    expect(css).toMatch(/\n\.orb-ui__root\{overflow:visible/);
    expect(css).toMatch(/\n#orb-stage\{overflow:visible\}/);
    // and the painted surface gets a halo when the root is focused
    const halo = css.match(/\n\.orb-ui__root:focus-visible \.orb-ui__surface\{([^}]*)\}/)?.[1] ?? "";
    expect(halo).toMatch(/box-shadow\s*:/);
  });

  it("keeps a white ring under forced-colors and the high-contrast theme", () => {
    expect(css).toMatch(/\.orb-ui__root:focus-visible\{outline:3px solid Highlight\}/);
    expect(css).toMatch(/html\[data-contrast="high"\] \.orb-ui__root:focus-visible\{outline:3px solid #ffffff/);
  });
});
