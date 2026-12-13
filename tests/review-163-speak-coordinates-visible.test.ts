/// <reference types="vite/client" />
/**
 * Pass 163 (demo and release readiness): `S` — and the visible "Speak
 * coordinates" button — produced no visible result at all.
 *
 * Baseline measured in Chromium against the built bundle, before this change:
 * with the quadratic demo loaded, pressing `S` or clicking "Speak coordinates"
 * left every visible text node byte-identical (`changed: []`), `#status` still
 * reading "Quadratic demo loaded. Arrow keys move the structural cursor.", and
 * `#announcer` empty because the default instrument mode speaks through the
 * browser voice instead of the live region. The sentence existed only on the
 * mirror line, which is hidden by default. Every other graph command already
 * writes `#status` (summary, what-changed, vertex cue, both sweeps, balance cue),
 * and `apply()` mirrors every tree announcement there too, so `S` was the one
 * outlier — the same key the demo script presses at 0:36, which made that beat
 * impossible to show in a recording made without usable audio.
 *
 * These are module/source-level assertions; the rendered result was measured
 * separately in Chromium. No screen reader was involved (A9 remains NOTRUN).
 */
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import main from "../src/main.ts?raw";
import { buildQuadratic } from "../src/core/tree";
import { buildGraphModel } from "../src/ui/view";
import { graphPointSpeech } from "../src/ui/graph";

function between(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  expect(from).toBeGreaterThan(-1);
  const to = text.indexOf(end, from);
  expect(to).toBeGreaterThan(from);
  return text.slice(from, to);
}

describe("pass 163: a spoken graph line is also a visible one", () => {
  // Pass 166 generalised this helper (announceGraphLine -> announceVisible,
  // with the optional haptic it already forwarded implicitly) so the same rule
  // could cover the named-point steps and the five read-out commands. The
  // assertions below are unchanged: one sentence, visible copy plus one speech
  // call, and every branch of Speak coordinates routed through it.
  const helper = between(main, "function announceVisible(", "function apply(");
  const speak = between(main, "function speakCurrentPoint(", "function togglePiecewise(");

  it("writes the visible status line and speaks the same sentence once", () => {
    expect(helper).toContain("status.textContent = text;");
    expect(helper).toContain("announce(text, haptic);");
  });

  it("routes every branch of Speak coordinates through that single path", () => {
    // Empty equation, exact named point, sampled point.
    expect(speak.match(/announceVisible\(/g)).toHaveLength(3);
    // A bare announce() here would speak while leaving the visible line stale,
    // which is exactly the defect this pass measured.
    expect(speak).not.toMatch(/[^a-zA-Z]announce\(/);
  });

  it("keeps the visible copy out of the single screen-reader channel", () => {
    // #status is aria-live="off", so the visible copy cannot double-announce;
    // #announcer owns the polite live region.
    expect(html).toMatch(/<p id="status" class="status" aria-live="off">/);
  });

  it("carries the exact demo values the speech and mirror already use", () => {
    const model = buildGraphModel(buildQuadratic());
    const point = model.points[30];
    expect(graphPointSpeech(point)).toBe("x equals 2.5, y equals -0.25, quadrant IV");
    expect(`Selected graph point 31 of ${model.points.length}. ${graphPointSpeech(point)}.`).toBe(
      "Selected graph point 31 of 61. x equals 2.5, y equals -0.25, quadrant IV.",
    );
    // The visible line is that same sentence, not a second vocabulary.
    expect(speak).toContain(
      "${lead}Selected graph point ${scrubIndex + 1} of ${graphModel.points.length}. ${graphPointSpeech(point)}.${tail}",
    );
  });
});
