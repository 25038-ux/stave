// PASS 158 (marker: whiteboard-polish)
// Measured on the pass 152 live build (Playwright Chromium, 1280x800):
//   * #sketch-close sat OUTSIDE the viewport once the whiteboard was open —
//     src/style.css had no rules at all for #sketch-host/.sketch-host/
//     .sketch-bar/.sketch-canvas/.excalidraw-visual-container, so the
//     Excalidraw canvas took its intrinsic height and pushed the read-only
//     bar below the fold (a plain Playwright click on #sketch-close failed
//     with "element is outside of the viewport").
//   * #sketch-text read "Whiteboard, read-only. 1 element: The sketch is
//     empty.." — a double period, because openSketch("") passed the empty
//     figure through sketchToText([]) -> ["The sketch is empty."] and then
//     sketchTextLine counted it as one element and appended a period.
//
// This pins the polish:
//   * the host is a bounded, bottom-anchored panel that wins over
//     display:flex while [hidden] (so the cold resting stage is untouched),
//   * the bar is order:-1 (top of the panel) and flex:none so it is always
//     inside the panel, never pushed out by the Excalidraw canvas,
//   * the canvas and the Excalidraw container are height-bounded,
//   * an empty sketch shows and speaks exactly
//     "Whiteboard, read-only. The sketch is empty." — one period, no
//     "1 element" — while non-empty sketches keep the existing format.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const styleCss = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const mainSrc = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

/** Strip line + block comments so prose about the fix cannot match code checks. */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/** Declaration block of a top-level CSS selector, whitespace-normalised. */
function ruleBodies(selector: string): string[] {
  const css = styleCss.replace(/\/\*[\s\S]*?\*\//g, "");
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(^|[},])\\s*${escaped}\\s*\\{([^}]*)\\}`, "gm");
  const out: string[] = [];
  for (let m = re.exec(css); m; m = re.exec(css)) {
    out.push(m[2].replace(/\s+/g, " ").trim());
  }
  return out;
}

/** Source text of a named function in src/main.ts (brace matched, comments removed). */
function fnSource(name: string): string {
  const start = mainSrc.indexOf(`function ${name}(`);
  expect(start).toBeGreaterThan(-1);
  let depth = 0;
  let i = mainSrc.indexOf("{", start);
  for (; i < mainSrc.length; i += 1) {
    const ch = mainSrc[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  return stripComments(mainSrc.slice(start, i + 1));
}

describe("pass 158 — whiteboard-polish (bounded panel + reachable bar)", () => {
  it("gives .sketch-host a bounded, layered panel that stays on screen", () => {
    const bodies = ruleBodies(".sketch-host");
    expect(bodies.length).toBeGreaterThan(0);
    const body = bodies.join(" ");
    // bounded and anchored, so an intrinsic-height Excalidraw canvas cannot
    // push the read-only bar below the fold
    expect(body).toMatch(/position:\s*fixed/);
    expect(body).toMatch(/max-height:\s*min\(\s*\d+vh/);
    expect(body).toMatch(/width:\s*min\(\s*\d+vw/);
    expect(body).toMatch(/bottom:/);
    expect(body).toMatch(/display:\s*flex/);
    expect(body).toMatch(/flex-direction:\s*column/);
    expect(body).toMatch(/z-index:\s*\d+/);
    expect(body).toMatch(/overflow:\s*hidden/);
  });

  it("keeps the resting stage untouched: a hidden host paints nothing", () => {
    const bodies = ruleBodies(".sketch-host[hidden]");
    expect(bodies.length).toBeGreaterThan(0);
    const body = bodies.join(" ");
    expect(body).toMatch(/display:\s*none/);
    // hidden must win over the host's display:flex, or the cold stage grows a panel
    expect(body).toMatch(/display:\s*none\s*!important/);
  });

  it("pins the read-only bar to the top of the panel and never lets it shrink", () => {
    const bodies = ruleBodies(".sketch-bar");
    expect(bodies.length).toBeGreaterThan(0);
    const body = bodies.join(" ");
    expect(body).toMatch(/display:\s*flex/);
    expect(body).toMatch(/justify-content:\s*space-between/);
    expect(body).toMatch(/order:\s*-1/);
    expect(body).toMatch(/flex:\s*none/);
  });

  it("bounds the Excalidraw mount node and its visual container", () => {
    const canvasBodies = ruleBodies(".sketch-canvas");
    expect(canvasBodies.length).toBeGreaterThan(0);
    const canvas = canvasBodies.join(" ");
    expect(canvas).toMatch(/max-height:\s*[\d.]+rem/);
    expect(canvas).toMatch(/overflow:\s*hidden/);

    const containerSelectors = [
      ".sketch-canvas .excalidraw",
      ".sketch-canvas .excalidraw-visual-container",
    ];
    const found = containerSelectors.flatMap((sel) => ruleBodies(sel));
    expect(found.length).toBeGreaterThan(0);
    const joined = found.join(" ");
    expect(joined).toMatch(/height:\s*100%/);
    expect(joined).toMatch(/max-height:\s*[\d.]+rem/);
  });

  it("openSketch keeps the bar ahead of the canvas in document order", () => {
    const open = fnSource("openSketch");
    // the mount node is inserted before the bar, so the bar stays reachable
    expect(open).toContain("host.insertBefore(mount, bar ?? null)");
  });
});

describe("pass 158 — whiteboard-polish (empty sketch says it once)", () => {
  it("sketchTextLine speaks a single clean sentence for an empty sketch", () => {
    const src = fnSource("sketchTextLine");
    // empty is short-circuited before the element count is built
    expect(src).toMatch(/lines\.length === 0|!lines\.length/);
    expect(src).toContain("The sketch is empty.");
    expect(src).toContain("Whiteboard, read-only.");
  });

  it("treats sketchToText([]) -> ['The sketch is empty.'] as empty, not as 1 element", () => {
    const src = fnSource("sketchTextLine");
    // the single "empty sentence" line from sketchToText must not be counted
    expect(src).toContain('lines.length === 1 && lines[0] === "The sketch is empty."');
    // and no trailing period may be appended to a sentence that already ends in one
    expect(src).not.toMatch(/\$\{[^}]*\}\.\s*`?\s*;?\s*$/m);
  });

  it("closeSketch resets the text alternative without doubling the period", () => {
    const close = fnSource("closeSketch");
    expect(close).toContain("The sketch is empty.");
    expect(close).not.toContain("..");
  });
});
