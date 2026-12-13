/// <reference types="vite/client" />
// Static wiring checks read the shipped files; node built-ins are untyped in
// this project because the shared tsconfig lists only vitest globals.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import main from "../src/main.ts?raw";
import {
  PIECEWISE_DEMO,
  openEndNote,
  piecewiseFallback,
  piecewiseGraphModel,
  piecewiseTableRows,
  samplePiecewise,
} from "../src/ui/piecewise";
import { SONIFY_LIMITS } from "../src/core/sonify";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const htmlText: string = html;
const mainText: string = main;

/**
 * A7: piecewise and precise-coordinate functions are the documented sonification
 * failure mode. The mandatory fallback is exact coordinate speech plus a table
 * one keystroke away. These fixtures pin that fallback: segments never bridge a
 * discontinuity, breakpoints are spoken with exact one-sided values, and the
 * sweep is withheld rather than approximated.
 */

describe("A7 piecewise: sampling never bridges a discontinuity", () => {
  const sampled = samplePiecewise(PIECEWISE_DEMO, { perBranch: 21 });

  it("returns one separate segment per branch", () => {
    expect(sampled.segments).toHaveLength(PIECEWISE_DEMO.branches.length);
    for (const segment of sampled.segments) expect(segment.length).toBe(21);
  });

  it("keeps every sample inside its own branch window", () => {
    sampled.segments.forEach((segment, index) => {
      const branch = PIECEWISE_DEMO.branches[index];
      for (const point of segment) {
        expect(Number.isFinite(point.x)).toBe(true);
        expect(Number.isFinite(point.y)).toBe(true);
        expect(point.x).toBeGreaterThanOrEqual(branch.xMin);
        expect(point.x).toBeLessThanOrEqual(branch.xMax);
      }
      expect(segment[0].x).toBe(branch.xMin);
      expect(segment[segment.length - 1].x).toBe(branch.xMax);
    });
  });

  it("reports the exact jump at each interior breakpoint instead of smoothing it", () => {
    const valued = sampled.breakpoints.find((entry) => entry.x === 2);
    expect(valued).toBeDefined();
    expect(valued?.left).toBe(4);
    expect(valued?.right).toBe(6);
    expect(valued?.continuous).toBe(false);

    const meeting = sampled.breakpoints.find((entry) => entry.x === 0);
    expect(meeting?.left).toBe(0);
    expect(meeting?.right).toBe(0);
    expect(meeting?.continuous).toBe(true);
  });
});

describe("A7 piecewise: exact coordinate rows", () => {
  const rows = piecewiseTableRows(PIECEWISE_DEMO);

  it("lists both one-sided values at every breakpoint with branch conditions", () => {
    const atTwo = rows.filter((row) => row.x === "2");
    expect(atTwo.map((row) => row.y).sort()).toEqual(["4", "6"]);
    for (const row of atTwo) expect(row.label).toMatch(/x (≥|<)/);
  });

  it("includes the window ends and prints exact, unrounded values", () => {
    expect(rows[0].x).toBe("-2");
    expect(rows[rows.length - 1].x).toBe("4");
    for (const row of rows) {
      expect(row.x).not.toMatch(/[0-9]e[+-]?[0-9]/i);
      expect(numberFrom(row.x)).toBe(Number(row.x));
      expect(numberFrom(row.y)).toBe(Number(row.y));
      expect(row.speech).toContain(row.label);
      expect(row.speech).toContain("x equals");
      expect(row.speech).toContain("exactly".length > 0 ? "y equals" : "y");
    }
  });

  it("gives every row a unique id so the table and its speak buttons stay stable", () => {
    const ids = rows.map((row) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

function numberFrom(text: string): number {
  const value = Number(text);
  expect(Number.isNaN(value)).toBe(false);
  return value;
}

describe("A7 piecewise: sonification is withheld, speech and table carry the values", () => {
  const plan = piecewiseFallback(PIECEWISE_DEMO);

  it("declares the fallback instead of pretending a sweep can carry the shape", () => {
    expect(plan.mode).toBe("fallback");
    expect(plan.reason).toMatch(/piecewise/i);
    expect(plan.speech).toMatch(/withheld/i);
    expect(plan.speech).toMatch(/piecewise/i);
    expect(plan.speech).not.toMatch(/sweep will play|playing [0-9]+ tones/i);
  });

  it("speaks the exact breakpoint values and points at the one-keystroke table", () => {
    expect(plan.speech).toContain("left branch approaches 4 and the right branch is 6");
    expect(plan.speech).toMatch(/press T for the exact coordinate table/i);
    expect(plan.rows).toHaveLength(piecewiseTableRows(PIECEWISE_DEMO).length);
  });

  it("produces no tones at all, so no out-of-band frequency can be emitted", () => {
    expect(plan.tones).toEqual([]);
    // The band still holds for the curves that are sonified.
    expect(SONIFY_LIMITS.minHz).toBe(400);
    expect(SONIFY_LIMITS.maxHz).toBe(1400);
  });
});

describe("A7 piecewise: graph model is drawable and scrub-able without NaN", () => {
  const model = piecewiseGraphModel(PIECEWISE_DEMO);

  it("exposes separate segments and a flat point list for the scrub control", () => {
    expect(model.segments).toHaveLength(PIECEWISE_DEMO.branches.length);
    expect(model.points.length).toBe(
      model.segments.reduce((total, segment) => total + segment.length, 0),
    );
    expect(model.expression).toBe(PIECEWISE_DEMO.expression);
  });

  it("derives a finite viewport that contains every sampled point", () => {
    const { viewport } = model;
    for (const key of ["xMin", "xMax", "yMin", "yMax"] as const) {
      expect(Number.isFinite(viewport[key])).toBe(true);
    }
    expect(viewport.xMin).toBeLessThan(-2);
    expect(viewport.xMax).toBeGreaterThan(4);
    for (const point of model.points) {
      expect(point.y).toBeGreaterThanOrEqual(viewport.yMin);
      expect(point.y).toBeLessThanOrEqual(viewport.yMax);
    }
  });

  it("states in the accessible description that sound is withheld", () => {
    expect(model.description).toMatch(/piecewise/i);
    expect(model.description).toMatch(/withheld/i);
  });
});

describe("A7 piecewise: shipped surface wiring", () => {
  it("has a keyboard-reachable control and a segment layer in the markup", () => {
    expect(htmlText).toContain('id="piecewise-button"');
    expect(htmlText).toContain('id="graph-segments"');
    expect(htmlText).toMatch(/piecewise/i);
  });

  it("guards the sweep so a piecewise document never compiles tones", () => {
    expect(mainText).toMatch(/piecewiseFallback\(/);
    expect(mainText).toMatch(/piecewiseMode/);
    // The guard must run before the tone compiler in playSweep.
    const sweep = mainText.slice(mainText.indexOf("function playSweep"));
    const guard = sweep.indexOf("piecewiseMode");
    const compile = sweep.indexOf("compileSeries");
    expect(guard).toBeGreaterThan(-1);
    expect(compile).toBeGreaterThan(guard);
  });

  it("renders the piecewise table through the shared coordinate table body", () => {
    expect(mainText).toMatch(/piecewiseTableRows\(/);
    expect(mainText).toMatch(/renderCoordinateRows\(/);
  });

  it("adds no network primitive to the stylesheet or page", () => {
    for (const source of [css, htmlText, mainText]) {
      expect(source).not.toMatch(/\bfetch\s*\(/);
      expect(source).not.toMatch(/XMLHttpRequest|WebSocket|EventSource|sendBeacon/);
    }
  });
});

describe("A7 piecewise: an open branch end is a limit, never a value", () => {
  const model = piecewiseGraphModel(PIECEWISE_DEMO);
  const at = (x: number, y: number) => model.points.find((p) => p.x === x && p.y === y);

  it("flags the excluded end of the middle branch", () => {
    const sample = at(2, 4);
    expect(sample).toBeDefined();
    const note = openEndNote(model.breakpoints, sample!);
    expect(note).toContain("open end");
    expect(note).toContain("approaches 4 without reaching it");
    expect(note).toContain("x equals 2 is 6");
    // The sample must never be restated as the function's value.
    expect(note).not.toMatch(/y equals 4\./);
  });

  it("stays silent for interior samples and for the value the function takes", () => {
    for (const sample of [at(1, 1), at(2, 6), at(-1, 1), at(0, 0)]) {
      expect(sample).toBeDefined();
      expect(openEndNote(model.breakpoints, sample!)).toBe("");
    }
  });

  it("keeps the continuous meeting at 0 unqualified", () => {
    const meeting = model.breakpoints.find((entry) => entry.x === 0);
    expect(meeting?.continuous).toBe(true);
    expect(meeting?.open).toBe(true);
    expect(openEndNote(model.breakpoints, { x: 0, y: 0 })).toBe("");
  });

  it("only fires on flags the sampler actually set", () => {
    expect(model.breakpoints.find((entry) => entry.x === 2)?.open).toBe(true);
    expect(openEndNote([{ x: 2, left: 4, right: 6, continuous: false, open: false }], { x: 2, y: 4 })).toBe("");
  });

  it("speaks the note from the coordinate key instead of dropping it", () => {
    const speak = mainText.slice(mainText.indexOf("function speakCurrentPoint"));
    const body = speak.slice(0, speak.indexOf("function togglePiecewise"));
    expect(body).toMatch(/openEndNote\(/);
    expect(body).toMatch(/\$\{graphPointSpeech\(point\)\}\.\$\{tail\}/);
  });
});

/*
 * Pass 75: the piecewise branches were styled by nothing.
 *
 * renderGraph() draws the piecewise model as one <path class="segment"> per
 * branch into #graph-segments and empties #graph-path. The curve colour lived
 * only on the `#graph-path` id selector, so those branches inherited the SVG
 * default `stroke: none` and the plotted curve vanished the moment the
 * piecewise sample was selected (measured in Chromium at 1280px: 2166 -> 240
 * curve-coloured pixels, the 240 being the named points). This pins the CSS
 * contract that makes .segment paint with the same stroke language.
 */
function ruleBody(source: string, selector: string): string {
  const start = source.indexOf(`${selector} {`);
  expect(start, `missing rule for ${selector}`).toBeGreaterThanOrEqual(0);
  const open = source.indexOf("{", start);
  const close = source.indexOf("}", open);
  return source.slice(open + 1, close);
}

function ruleDeclarations(body: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const chunk of body.split(";")) {
    const colon = chunk.indexOf(":");
    if (colon < 0) continue;
    map.set(chunk.slice(0, colon).trim(), chunk.slice(colon + 1).trim());
  }
  return map;
}

describe("A7 piecewise: the branches are actually painted", () => {
  it("gives .segment the same stroke contract as the continuous curve", () => {
    const segment = ruleDeclarations(ruleBody(css, "#graph .segment"));
    const curve = ruleDeclarations(ruleBody(css, "#graph-path"));

    expect(segment.get("stroke")).toBe(curve.get("stroke"));
    expect(segment.get("stroke")).toBe("var(--structure)");
    expect(segment.get("stroke")).not.toBe("none");
    expect(segment.get("stroke-width")).toBe(curve.get("stroke-width"));
    expect(segment.get("stroke-linecap")).toBe(curve.get("stroke-linecap"));
    expect(segment.get("stroke-linejoin")).toBe(curve.get("stroke-linejoin"));
  });

  it("keeps the branches visible under OS forced colours", () => {
    const forced = css.slice(css.indexOf("@media (forced-colors: active)"));
    const segment = ruleDeclarations(ruleBody(forced, "#graph .segment"));
    expect(segment.get("stroke")).toBe("CanvasText");
  });
});
