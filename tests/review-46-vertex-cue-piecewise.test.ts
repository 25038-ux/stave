/// <reference types="vite/client" />
// The module is a DOM bootstrap, so its guards are pinned as source contracts.
// This is not a browser or screen-reader run: it proves ordering, not audio.
import { describe, expect, it } from "vitest";
import mainSource from "../src/main.ts?raw";
import { PIECEWISE_VERTEX_REFUSAL } from "../src/ui/piecewise";

/** Body of a top-level `function name(...) { ... }` in main.ts, brace matched. */
function functionBody(name: string): string {
  const start = mainSource.indexOf(`function ${name}(`);
  expect(start, `${name} should exist in main.ts`).toBeGreaterThan(-1);
  const open = mainSource.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < mainSource.length; i += 1) {
    if (mainSource[i] === "{") depth += 1;
    else if (mainSource[i] === "}") {
      depth -= 1;
      if (depth === 0) return mainSource.slice(open, i + 1);
    }
  }
  throw new Error(`unbalanced body for ${name}`);
}

/**
 * Pass 46: the Vertex cue button sounded a rising "minimum" earcon in the
 * piecewise example. That panel says "sound withheld" and draws no quadratic
 * vertex, so the cue asserted both a shape and a tone the screen denies.
 */
describe("pass 46: vertex cue refuses in the piecewise example", () => {
  const body = functionBody("vertexCue");

  it("checks piecewiseMode before any earcon is played", () => {
    const guard = body.indexOf("if (piecewiseMode)");
    const play = body.indexOf("presenter.play");
    expect(guard).toBeGreaterThan(-1);
    expect(play).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(play);
  });

  it("stops an in-flight sweep so no stale tone survives the refusal", () => {
    const guardAt = body.indexOf("if (piecewiseMode)");
    const cancel = body.indexOf("cancelSweep()", guardAt);
    expect(cancel).toBeGreaterThan(guardAt);
    expect(cancel).toBeLessThan(body.indexOf("presenter.play"));
  });

  it("speaks the shared refusal and updates the visible status", () => {
    expect(body).toContain("announce(PIECEWISE_VERTEX_REFUSAL)");
    expect(body).toContain('status.textContent = "No vertex cue: piecewise example."');
    expect(body).toContain("return;");
  });

  it("keeps the refusal honest: names the limit and the exact alternative", () => {
    expect(PIECEWISE_VERTEX_REFUSAL).toContain("no single quadratic vertex");
    expect(PIECEWISE_VERTEX_REFUSAL).toContain("Press T");
    expect(PIECEWISE_VERTEX_REFUSAL.toLowerCase()).not.toContain("earcon");
    expect(PIECEWISE_VERTEX_REFUSAL.endsWith(".")).toBe(true);
  });
});
