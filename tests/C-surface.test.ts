/// <reference types="vite/client" />
// Vitest 4 stubs CSS imports to an empty string even with `?raw`, so the
// stylesheet is read from disk. The shared tsconfig lists only vitest globals
// in "types" and the manifest is owned elsewhere, so node:fs is untyped here.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import main from "../src/main.ts?raw";
import present from "../src/ui/present.ts?raw";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/**
 * Structural checks for the static surface Stream C owns. These assert the
 * shipped markup and CSS honour the visual, remote-asset, single-live-region
 * and reduced-motion rules. They are not screen-reader or browser tests.
 */


function attrs(source: string, name: string): string[] {
  return Array.from(source.matchAll(new RegExp(`${name}="([^"]*)"`, "g")), (match) => match[1]);
}

describe("C surface: palette and assets", () => {
  it("uses the exact spec canvas, ink, structure and accent values", () => {
    expect(css).toContain("--canvas: #08090b;");
    expect(css).toContain("--ink: #f2f4f8;");
    expect(css).toContain("--structure: #22e0c8;");
    expect(css).toContain("--accent: #c6f24e;");
    expect(css).toContain("rgba(242, 244, 248, 0.12)");
  });

  it("loads no remote fonts, styles or scripts", () => {
    const surface = `${html}\n${css}`;
    expect(surface).not.toMatch(/fonts\.googleapis|fonts\.gstatic|@import/i);
    expect(surface).not.toMatch(/(?:src|href)="https?:\/\//i);
    expect(html).not.toMatch(/<link[^>]+rel="stylesheet"/i);
    expect(attrs(html, "src")).toEqual(["/src/main.ts"]);
  });

  it("declares no keyframe or decorative animation", () => {
    expect(css).not.toMatch(/@keyframes/i);
    expect(css).not.toMatch(/animation-name/i);
    // PASS 13: the sheet must not start an animation. The one allowed
    // `animation:` declaration is the reduced-motion kill-switch in the
    // `@media (prefers-reduced-motion: reduce)` block, which cancels motion
    // (`animation: none !important`) rather than starting it; the orb's slow
    // infinite spin is inline CSS painted by orb-ui itself. Old contract:
    // the bare /animation:\s*[a-z]/ scan, which also matched `animation: none`.
    const started = Array.from(css.matchAll(/animation:\s*([a-z-]+)/gi), (match: RegExpMatchArray) => match[1].toLowerCase());
    expect(started.filter((value) => value !== "none")).toEqual([]);
    const killSwitch = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/.exec(css);
    expect(killSwitch, "a prefers-reduced-motion: reduce block must exist").not.toBeNull();
    expect(killSwitch![1]).toMatch(/animation:\s*none\s*!important/i);
    expect(killSwitch![1]).toMatch(/transition:\s*none\s*!important/i);
    expect(killSwitch![1]).toMatch(/(^|\s)\*\s*,/);
  });
});

describe("C surface: one speaking channel", () => {
  it("marks exactly one live region as speaking", () => {
    const live = attrs(html, "aria-live").filter((value) => value !== "off");
    // pass 28: the orb's state rail (#state-line) is a deliberate second polite
    // region; the speech channel itself stays #announcer.
    expect(live).toEqual(["polite", "polite"]);
    expect(html).toMatch(/id="state-line"[^>]*aria-live="polite"/);
    expect(present).toContain('this.options.status.setAttribute("aria-live", "off")');
  });

  it("exposes all announced state as visible text too", () => {
    for (const id of [
      "announcer",
      "status",
      "validation",
      "haptic-chip",
      "cursor-line",
      "mirror-speech-line",
    ]) {
      expect(html).toContain(`id="${id}"`);
    }
  });
});

describe("C surface: authoring controls", () => {
  it("includes every required control by id", () => {
    const required = [
      "expression",
      "value-input",
      "kind-select",
      "insert-button",
      "remove-button",
      "palette",
      "pack-select",
      "speech-modes",
      "registers",
      "haptics-toggle",
      "reduced-motion-toggle",
      "graph",
      "scrub",
      "coordinate-table",
      "coordinate-body",
      "mirror-open",
      "mirror-panel",
      "reset-button",
      "help-dialog",
      "help-body",
    ];
    for (const id of required) expect(html).toContain(`id="${id}"`);
  });

  it("keeps named shortcuts out of text fields and Tab out of normal focus movement", () => {
    expect(main).toContain("isFormControlTarget(event.target)");
    expect(main).toContain('closest("#expression")');
    expect(main).toContain('if ((shortcut === "tab" || shortcut === "shiftTab") && !inExpression) return;');
    expect(main).toContain("event.preventDefault()");
  });

  it("renders the exact coordinate table from the shared view model", () => {
    expect(main).toContain("coordinateTable(model.coefficients)");
    // review-16: the read-out now composes exact coordinates with the
    // quadrant/axis name; graphPointSpeech is the shared formatter and still
    // delegates the numbers to coordinateSpeech (asserted in review-16).
    expect(main).toContain("graphPointSpeech(point)");
    expect(html).toContain("<caption");
  });
});

describe("C surface: mirror and responsive layout", () => {
  it("connects the read-only mirror over BroadcastChannel and never writes from it", () => {
    expect(main).toContain("new MirrorBridge(MIRROR_CHANNEL");
    expect(main).toContain('url.searchParams.set("mirror", "1")');
    expect(main).toContain("readOnly: true");
    const mirrorBoot = main.slice(main.indexOf("function bootMirrorWindow"), main.indexOf("function graphDescription"));
    expect(mirrorBoot).not.toContain("saveState");
    expect(mirrorBoot).not.toContain("apply(");
  });

  it("collapses to one column and forbids page-level horizontal scrolling", () => {
    expect(css).toMatch(/@media \(max-width: 62rem\)[\s\S]*?grid-template-columns: minmax\(0, 1fr\)/);
    expect(css).toMatch(/@media \(max-width: 30rem\)/);
    expect(css).toContain(".table-scroll");
    expect(css).toContain("overflow-x: auto");
    expect(css).not.toMatch(/body\s*\{[^}]*overflow-x:\s*hidden/);
    expect(css).not.toMatch(/html\s*\{[^}]*overflow-x:\s*hidden/);
  });

  it("honours both the OS reduced-motion preference and the in-app switch", () => {
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain('html[data-reduced-motion="true"]');
    expect(main).toContain("document.documentElement.dataset.reducedMotion");
  });

  it("gives exponents and subscripts a box the selected cue can paint", () => {
    // Pass 69: `line-height: 0` collapsed the `x^2` node to a zero-height box
    // (measured 17.9x0 in Chromium while the glyph still painted 30px tall), so
    // `[data-selected="true"]`'s background and inset accent ring had no area
    // and the only visible cue for a sighted keyboard user disappeared on
    // exponents and subscripts. Real layout is verified in the browser gate;
    // this pins the stylesheet contract that makes it possible.
    const block =
      css.match(/\.math-surface \.m-sup sup,\s*\.math-surface \.m-sub sub \{[^}]*\}/)?.[0] ?? "";
    const rule = block.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(rule).toContain("font-size: 0.66em");
    expect(rule).not.toMatch(/line-height:\s*0(?![.\d])/);
    expect(Number(rule.match(/line-height:\s*([\d.]+)/)?.[1])).toBeGreaterThanOrEqual(1);
    expect(Number(rule.match(/padding-block:\s*([\d.]+)em/)?.[1])).toBeGreaterThan(0);
  });
});
