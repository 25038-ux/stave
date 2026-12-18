/// <reference types="vite/client" />
/**
 * Pass 166 (autonomous decision round): the pass-163 rule — a line that is only
 * spoken is also a line you can read — stopped at the graph. Two families of
 * read-out were still audible-only.
 *
 * Baseline measured in Chromium against the built bundle (dist/ from pass 165),
 * quadratic demo loaded, instrument mode (the default), keyboard only:
 *   `]`  marker cx 300 -> 273.21, haptic chip "intersection, short tick", and
 *        `#status` still "Quadratic demo loaded. Arrow keys move the structural
 *        cursor." — the sentence "Named point 2 of 4: Vertex, x equals 2.5…"
 *        existed only on the hidden mirror line.
 *   `[`  same: the marker and the chip move, no words.
 *   W, L, I, A, R: every visible text node byte-identical before and after
 *        (`no-visible-change`), `#announcer` empty because instrument mode
 *        speaks through the browser voice.
 * On a machine with no browser speech voices — headless Chromium, or a Linux
 * box without TTS — those seven keys therefore produced nothing an observer
 * could check, and `]` looked like a marker that jumped for no reason. Pass 163
 * fixed exactly this class of defect for `S` and left the siblings behind.
 *
 * These are source/module assertions; the rendered result was re-measured in
 * Chromium after the change (see decision.txt). No screen reader was involved,
 * so A9 remains NOTRUN and no accessibility conformance is claimed here.
 */
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import main from "../src/main.ts?raw";

function between(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  expect(from).toBeGreaterThan(-1);
  const to = text.indexOf(end, from);
  expect(to).toBeGreaterThan(from);
  return text.slice(from, to);
}

/** One `case "x":` arm of the key switch, up to the next `case`. */
function caseBlock(name: string): string {
  return between(main, `      case "${name}":`, "\n      case ");
}

describe("pass 166: every spoken read-out is also a visible one", () => {
  const helper = between(main, "function announceVisible(", "function apply(");
  const namedPoints = between(main, "function moveNamedPoint(", "function syncSettingInputs(");

  it("writes the visible status line and speaks the same sentence once", () => {
    expect(helper).toContain("status.textContent = text;");
    expect(helper).toContain("announce(text, haptic);");
    // aria-live="off" on #status is what makes the visible copy safe: it cannot
    // become a second announcement in the single screen-reader channel.
    expect(html).toMatch(/<p id="status" class="status" aria-live="off">/);
  });

  it("keeps the optional haptic on the spoken copy, not a second call", () => {
    // One call moves the hair cue and the words together; a bare announce()
    // after the visible write is exactly the split this pass removes.
    expect(helper).toMatch(/function announceVisible\(text: string, haptic: [^)]* = ""(?:, components\?: unknown\[\])?\): void \{/);
    expect(helper).toContain("announce(text, haptic);");
  });

  it("routes both named-point branches through it", () => {
    // Empty equation, no named points, edge no-op, real step.
    expect(namedPoints.match(/announceVisible\(/g)).toHaveLength(4);
    expect(namedPoints).not.toMatch(/[^a-zA-Z]announce\(/);
    // The wording the mirror and speech already used is untouched.
    expect(namedPoints).toContain("Named point ${step.index + 1} of ${step.count}: ${step.row.label}");
    expect(namedPoints).toContain("Last named point: ${step.row.label}");
    expect(namedPoints).toContain("First named point: ${step.row.label}");
  });

  it("routes each read-out command through it", () => {
    for (const [name, needle] of [
      ["read-equation", "announceVisible(reading.speech);"],
      ["read-part", "announceVisible(part.speech);"],
      ["position", "announceVisible(positionChain(state.tree, state.cursor));"],
      ["surroundings", "announceVisible(describeSurroundings(state.tree, state.cursor).speech);"],
    ] as const) {
      const arm = caseBlock(name);
      expect(arm).toContain(needle);
      expect(arm).not.toMatch(/[^a-zA-Z]announce\(/);
    }
    const repeat = caseBlock("repeat-announcement");
    expect(repeat).toContain("announceVisible(");
    expect(repeat).toContain('state.speechLine || describeCursor(state.tree, state.cursor, state.settings.register)');
  });

  it("does not blanket-redirect commands that own a visible result", () => {
    // An edit or a cursor move is not a read-out: its visible result is the
    // document, and `apply` keeps speaking through the plain channel.
    const apply_ = between(main, "function apply(", "\n  /**");
    expect(apply_).toContain("announce(result.announcement");
    expect(apply_).not.toContain("announceVisible(");
  });
});
