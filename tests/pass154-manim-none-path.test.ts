// Pass 154 (marker: manim-clip-none-path): the cached Manim clip must play for
// EVERY non-empty reply whose text matches a clip - including replies that have
// no other visual. Playwright probe pass 150 measured that a slope reply
// ("The slope is rise over run: ...") kept the reply in #tutor-explanation but
// produced zero figure[data-manim-clips] in #visual-stage, because showVisualFor
// returned on `choice.kind === "none"` before playManimClipFor(text) ran.

import { describe, it, expect } from "vitest";
// node built-ins are available at test time but untyped in this project
// @ts-expect-error node built-in is untyped here
import { readFileSync } from "node:fs";
// @ts-expect-error node built-in is untyped here
import { join } from "node:path";

// @ts-expect-error __dirname exists at test time
const root = join(__dirname, "..");
const main = readFileSync(join(root, "src/main.ts"), "utf8");

/** The body of showVisualFor(), bounded by the next top-level declaration. */
function showVisualForBody(): string {
  const start = main.indexOf("function showVisualFor(");
  expect(start).toBeGreaterThan(-1);
  const nextFn = main.indexOf("\n  // Pass 60 (marker: wire-manim-clips)", start);
  return main.slice(start, nextFn > start ? nextFn : start + 4000);
}

describe("pass 154 (marker: manim-clip-none-path) cached clip plays without another visual", () => {
  it("calls playManimClipFor(text) before the choice.kind === 'none' early return", () => {
    const body = showVisualForBody();
    const play = body.indexOf("playManimClipFor(text)");
    const noneEarlyReturn = body.search(/choice\.kind\s*===\s*"none"\s*\)\s*return/);
    expect(play).toBeGreaterThan(-1);
    expect(noneEarlyReturn).toBeGreaterThan(-1);
    expect(play).toBeLessThan(noneEarlyReturn);
  });

  it("still guards the clip call so the clip can never break a reply", () => {
    const body = showVisualForBody();
    expect(body).toMatch(/try\s*\{\s*playManimClipFor\(text\);\s*\}\s*catch/);
  });

  it("plays the clip immediately after the provisional visual choice is computed", () => {
    const body = showVisualForBody();
    const choose = body.indexOf("const choice = chooseVisual(text, state.pack);");
    const play = body.indexOf("playManimClipFor(text)");
    expect(choose).toBeGreaterThan(-1);
    // Nothing but the clip call sits between the choice and the play call.
    const between = body.slice(choose + "const choice = chooseVisual(text, state.pack);".length, play);
    expect(between).not.toMatch(/return;/);
  });

  it("does not play the clip a second time later in showVisualFor", () => {
    const body = showVisualForBody();
    const hits = body.split("playManimClipFor(text)").length - 1;
    expect(hits).toBe(1);
  });

  it("clears a stale clip figure when the new reply matches no clip", () => {
    const start = main.indexOf("function playManimClipFor(");
    expect(start).toBeGreaterThan(-1);
    const body = main.slice(start, start + 1200);
    const matchIdx = body.indexOf("manimClipForText(manifest, text)");
    const noClip = body.indexOf("if (!clip)");
    expect(matchIdx).toBeGreaterThan(-1);
    expect(noClip).toBeGreaterThan(matchIdx);
    const after = body.slice(noClip, noClip + 80);
    expect(after).toMatch(/stopManimClip\(\)/);
  });

  it("keeps the reduced-motion final-frame branch and the no-console rule", () => {
    const start = main.indexOf("function playManimClipFor(");
    const body = main.slice(start, start + 1200);
    expect(body).toContain("if (state.settings.reducedMotion)");
    expect(body).toContain("manimClips.tick(clip.durationMs)");
    expect(main).not.toMatch(/console\.(log|warn|error|debug|info)\s*\(/);
  });

  it("never clears the plot wiring when a clip plays (plot and clip may coexist)", () => {
    const start = main.indexOf("function playManimClipFor(");
    const body = main.slice(start, start + 1200);
    expect(body).not.toContain("plotWiring");
    expect(body).not.toContain("clearPlot");
  });
});
