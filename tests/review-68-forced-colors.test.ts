// Vitest stubs CSS imports to an empty string even with `?raw`, so the
// stylesheet is read from disk. The shared tsconfig lists only vitest globals
// in "types", so node:fs is untyped here.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Pass 68: OS high-contrast (forced-colors) support.
 *
 * Reproduced in Chromium with `forcedColors: "active"` on the pre-change build:
 * the active structural node kept only `rgba(255, 255, 255, 0.14)` over a
 * forced white Canvas (about 1.07:1) because `box-shadow` is suppressed, and
 * the plotted curve stayed authored teal on white (about 1.9:1). Those are the
 * two cues the demo depends on ("where is the cursor", "what shape is this"),
 * so the regression test pins the CSS contract that restores them. It checks
 * declared system colours, not painted pixels; the browser measurement is
 * recorded in the pass-68 handover.
 */

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

function balancedBlock(source: string, header: string): string {
  const start = source.indexOf(header);
  expect(start, `missing ${header}`).toBeGreaterThanOrEqual(0);
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, i);
    }
  }
  throw new Error(`unbalanced block after ${header}`);
}

function rule(block: string, selector: string): string {
  const start = block.indexOf(`${selector} {`);
  expect(start, `missing rule for ${selector}`).toBeGreaterThanOrEqual(0);
  const open = block.indexOf("{", start);
  const close = block.indexOf("}", open);
  return block.slice(open + 1, close);
}

function declarations(body: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const chunk of body.split(";")) {
    const colon = chunk.indexOf(":");
    if (colon < 0) continue;
    map.set(chunk.slice(0, colon).trim(), chunk.slice(colon + 1).trim());
  }
  return map;
}

const forced = balancedBlock(css, "@media (forced-colors: active)");

describe("review-68 forced-colors: the palette the user chose wins, our cues survive", () => {
  it("gives the active structural node a real outline instead of a suppressed box-shadow", () => {
    const decls = declarations(rule(forced, '.math-surface .m-node[data-selected="true"]'));
    expect(decls.get("outline")).toMatch(/^3px solid Highlight$/);
    // box-shadow is dropped in forced colors, so it must not be the only cue here.
    expect(decls.has("box-shadow")).toBe(false);
    expect(decls.get("background")).toBe("Canvas");
  });

  it("keeps the normal-mode selection ring unchanged", () => {
    const normal = css.slice(0, css.indexOf("@media (forced-colors: active)"));
    const decls = declarations(rule(normal, '.math-surface .m-node[data-selected="true"]'));
    expect(decls.get("box-shadow")).toBe("inset 0 0 0 2px var(--accent)");
    expect(decls.get("background")).toBe("rgba(198, 242, 78, 0.14)");
  });

  it("ties every graph cue to a system colour so the curve cannot stay dark-theme teal", () => {
    expect(declarations(rule(forced, "#graph-path")).get("stroke")).toBe("CanvasText");
    expect(declarations(rule(forced, "#graph .named-point")).get("fill")).toBe("CanvasText");
    expect(declarations(rule(forced, "#graph .axis")).get("stroke")).toBe("CanvasText");
    expect(declarations(rule(forced, "#graph .grid")).get("stroke")).toBe("GrayText");
    expect(declarations(rule(forced, "#graph")).get("border-color")).toBe("CanvasText");

    const marker = declarations(rule(forced, "#graph .marker"));
    expect(marker.get("fill")).toBe("Canvas");
    expect(marker.get("stroke")).toBe("Highlight");

    // Solid point, open ring and probe dot stay three vocabularies, not one colour.
    expect(declarations(rule(forced, "#graph .probe-point")).get("fill")).toBe("Highlight");
    expect(declarations(rule(forced, "#graph .probe-point")).get("stroke")).toBe("Canvas");

    // The probe label is drawn over the curve; it needs its own halo there.
    const label = declarations(rule(forced, "#graph .probe-label"));
    expect(label.get("fill")).toBe("CanvasText");
    expect(label.get("stroke")).toBe("Canvas");
  });

  it("outlines the haptic fallback chip when it is the active cue", () => {
    const chip = declarations(rule(forced, '.haptic-chip[data-active="true"]'));
    expect(chip.get("outline")).toMatch(/solid Highlight$/);
  });

  it("only uses system colour keywords that exist, and never opts out of the user palette", () => {
    // A misspelled system colour is an invalid declaration: the cue silently
    // disappears, which is exactly the failure this pass fixed.
    const allowed = new Set(["Canvas", "CanvasText", "Highlight", "GrayText"]);
    const colours = [...forced.matchAll(/(?:stroke|fill|background|border-color|outline):\s*([^;]+);/g)]
      .flatMap((match) => match[1].trim().split(/\s+/))
      .filter((token) => /^[A-Z][A-Za-z]+$/.test(token));
    expect(colours.length).toBeGreaterThan(0);
    for (const token of colours) expect(allowed.has(token), `unknown system colour ${token}`).toBe(true);

    expect(css).not.toMatch(/forced-color-adjust:\s*none/);
    expect(css.match(/@media \(forced-colors: active\)/g)).toHaveLength(1);
  });
});
