// Vitest 4 stubs CSS imports to an empty string even with `?raw`, so the
// stylesheet is read from disk. The shared tsconfig lists only vitest globals
// in "types", so node:fs is untyped here.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import { shortcutForEvent, type Shortcut } from "../src/ui/keys";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/**
 * Visual hierarchy pass: the rendered equation is the hero and is the first
 * thing a reader meets; the plain-text reading is a quiet caption below it.
 * The keyboard legend, the two playback group labels and the scrub target are
 * the affordances a sighted keyboard user needs without opening Help.
 */

/** Rules are matched loosely: selector, then the first balanced block. */
function rule(selector: string): string {
  const start = css.indexOf(selector);
  expect(start, `missing CSS rule ${selector}`).toBeGreaterThanOrEqual(0);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  return css.slice(open + 1, close);
}

describe("equation is the hero, not the duplicate summary", () => {
  it("puts the rendered surface before the plain-text reading", () => {
    const surface = html.indexOf('id="expression"');
    const summary = html.indexOf('id="expression-summary"');
    expect(surface).toBeGreaterThanOrEqual(0);
    expect(summary).toBeGreaterThan(surface);
  });

  it("still exposes the plain-text reading, as a labelled caption", () => {
    expect(html).toContain('class="expression-caption"');
    expect(html).toContain("Reads as");
    // The span keeps the id main.ts writes to every render.
    expect(html).toMatch(/<span id="expression-summary"[^>]*><\/span>/);
  });

  it("demotes the caption below the display size instead of the accent colour", () => {
    const summary = rule(".expression-caption .expression-summary");
    expect(summary).not.toMatch(/--accent/);
    expect(summary).toMatch(/--ink-dim/);
    expect(summary).toMatch(/font-size:\s*var\(--text-md\)/);
    // The hero keeps the only display-scale type in the panel.
    expect(rule(".math-surface")).toMatch(/font-size:\s*clamp\(/);
  });
});

describe("visible keyboard affordance beside the hero", () => {
  const legend = html.slice(
    html.indexOf('id="key-legend"'),
    html.indexOf("</p>", html.indexOf('id="key-legend"')),
  );
  const keys = Array.from(legend.matchAll(/<kbd>([^<]+)<\/kbd>/g), (m) => m[1].trim());

  it("names each key with the action the handler really performs", () => {
    const expected: Record<string, Shortcut> = {
      "←": "left",
      "↑": "up",
      "↓": "down",
      "→": "right",
      Enter: "enter",
      Tab: "tab",
      // Pass 49: the operand scan (A2 short route) is now on screen, not only
      // in the help table. Shift+N is the same key reversed, so the chip is
      // checked against the real uppercase binding.
      N: "previous-operand",
      // Pass 113: F jumps into the value editor for the selected part; the
      // chip is allowed because the router really returns "edit-value".
      F: "edit-value",
      // Pass 149: K opens the find-a-part dialog; the chip is allowed because
      // the router really returns "find-part".
      K: "find-part",
      U: "undo",
      // Pass 116: Del removes the selected part; the chip prints the physical
      // key label, while the DOM key is "Delete" (below). The router only acts
      // on it inside #expression, which is what makes the destructive key safe
      // to advertise beside the cursor.
      Del: "remove-part",
      // Pass 122: reorder the selected part among its siblings.
      ",": "move-earlier",
      ".": "move-later",
      // Pass 155: step the selected number by one; both chips are allowed
      // because the router really returns nudge-up / nudge-down for them.
      "=": "nudge-up",
      "-": "nudge-down",
      W: "read-equation",
      // Pass 50: L reads only the selected subtree; the legend chip is allowed
      // because the handler really performs "read-part" (checked in the loop).
      L: "read-part",
      // Pass 47 added the "what changed" reading; the chip stays only because
      // D really performs it (verified by the loop below).
      D: "graph-change",
      // Pass 110: V cycles the speech register; the chip is here because the
      // handler really performs "cycle-register" (checked in the loop below).
      V: "cycle-register",
      "?": "help",
    };
    expect(keys).toEqual(Object.keys(expected));
    for (const [glyph, shortcut] of Object.entries(expected)) {
      const domKey =
        glyph === "←"
          ? "ArrowLeft"
          : glyph === "↑"
            ? "ArrowUp"
            : glyph === "↓"
              ? "ArrowDown"
              : glyph === "→"
                ? "ArrowRight"
                : glyph === "Del"
                  ? "Delete"
                  : glyph;
      expect(shortcutForEvent({ key: domKey }), `legend key ${glyph}`).toBe(shortcut);
    }
  });

  it("does not advertise a key the handler ignores", () => {
    // Guard against the legend growing a decorative, non-functional chip.
    // 20 chips since Pass 155 added = and - (step a value), each mapped above.
    expect(keys.length).toBe(20);
    expect(legend).not.toMatch(/aria-live/);
  });
});

describe("playback clusters are grouped on screen as well as in the tree", () => {
  const groups = Array.from(html.matchAll(/<div class="playback" role="group"([^>]*)>/g), (m) => m[1]);

  it("labels every group by visible text, not only a hidden name", () => {
    // Pass 99 split the old two groups into three: "Named points", "Sound and
    // speech" and "Example curve" (the Piecewise loader replaces the document,
    // so it is not an audio action). The count is part of the change, not the
    // invariant; the invariant is that every group names a *visible* label and
    // that no two groups share one.
    expect(groups).toHaveLength(3);
    const labelledBy = groups.map((attrs) => {
      const match = /aria-labelledby="([^"]+)"/.exec(attrs);
      expect(match, "group needs a visible label reference").not.toBeNull();
      expect(attrs).not.toMatch(/aria-label=/);
      return match![1];
    });
    expect(new Set(labelledBy).size).toBe(groups.length);
    for (const id of labelledBy) {
      // The label element itself is the visible text, so it must exist and say something.
      const label = new RegExp(`<p class="group-label" id="${id}">([^<]+)</p>`).exec(html);
      expect(label, `missing visible label ${id}`).not.toBeNull();
      expect(label![1].trim().length).toBeGreaterThan(0);
    }
  });
});

describe("scrub target is large enough to hit", () => {
  it("keeps the range input at or above the 24px minimum target", () => {
    const body = rule('.scrub-row input[type="range"]');
    const height = /height:\s*([\d.]+)rem/.exec(body);
    expect(height, "scrub needs an explicit height").not.toBeNull();
    expect(Number(height![1]) * 16).toBeGreaterThanOrEqual(24);
  });
});

describe("changing readouts hold their space", () => {
  // The speed readout sits in an `auto` grid column beside the range track, so
  // any width the reserved room fails to cover is taken from the track itself:
  // the slider visibly resized while it was being dragged.
  const speedInput = /<input\s+id="speech-speed"[\s\S]*?\/>/.exec(html);
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

  it("formats the label the way this guard assumes", () => {
    expect(speedInput, "missing the speech-speed range input").not.toBeNull();
    // speedLabel() in main.ts: "normal" at the default, otherwise "N.N times".
    expect(main).toMatch(/return speed === SPEECH_SPEED\.default \? "normal" : `\$\{speed\.toFixed\(1\)\} times`/);
  });

  it("reserves at least the widest label in the speed readout", () => {
    const attrs = speedInput![0];
    const min = Number(/\bmin="([\d.]+)"/.exec(attrs)![1]);
    const max = Number(/\bmax="([\d.]+)"/.exec(attrs)![1]);
    const widest = Math.max("normal".length, `${max.toFixed(1)} times`.length);
    expect(widest).toBeGreaterThan(`${min.toFixed(1)} times`.length - 1);

    const body = rule(".speed-row output");
    const reserved = /min-width:\s*([\d.]+)ch/.exec(body);
    expect(reserved, "speed readout needs a ch reserve").not.toBeNull();
    expect(Number(reserved![1])).toBeGreaterThanOrEqual(widest);
  });

  it("uses tabular figures so stepping digits do not reflow", () => {
    expect(rule(".speed-row output")).toMatch(/font-variant-numeric:\s*tabular-nums/);
    expect(rule(".scrub-row output")).toMatch(/font-variant-numeric:\s*tabular-nums/);
  });
});
