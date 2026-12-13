// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/**
 * Pass 165: the settings radios declared 24 px and rendered smaller.
 *
 * Baseline measured in Chromium against the built bundle, before the change:
 * `#speech-modes input` and `#registers input` reported a used width of
 * 15.7 / 15.8 / 21.8 / 22.2 / 22.9 / 20.7 px at 1280 px, 13 / 13 / 17.1 /
 * 17.5 / 17.8 / 16.1 px at 400 px and 13 px for all six at 320 px, while their
 * height stayed 24 px. SC 2.5.8 asks for 24 by 24, and the six dots also sat at
 * different widths in the same column, so the radio marks did not line up.
 *
 * Cause: each input is the first item of a `display: inline-flex` label, so it
 * kept the default `flex: 0 1 auto` and was flex-shrunk to make room for the
 * option text. A shrink in the main axis wins over the declared `width`, so
 * the size could not hold on its own.
 *
 * After: all six measure 24 by 24 at 1280, 400 and 320 px, the option text
 * wraps instead, `document.documentElement.scrollWidth` still equals
 * `clientWidth` at 320 px and there are no page errors.
 */

/** Selector plus first balanced block; "" when the selector is gone. */
function rule(selector: string, source = css): string {
  const start = source.indexOf(selector);
  if (start < 0) return "";
  const open = source.indexOf("{", start);
  const close = source.indexOf("}", open);
  if (open < 0 || close < 0) return "";
  return source.slice(open + 1, close);
}

/** Minimum-size rules that size a form control to the 1.5rem target. */
const sizedControls = [
  '.choice-list input[type="radio"]',
  '.switch-row input[type="radio"]',
  '.switch-row input[type="checkbox"]',
];

describe("pass 165 — fixed-size radio marks are not flex-shrunk", () => {
  it("sets both dimensions to the 24 px target", () => {
    for (const selector of sizedControls) {
      const body = rule(selector);
      expect(body, `${selector} should exist`).not.toBe("");
      expect(body).toMatch(/width:\s*var\(--target-size\)/);
      expect(body).toMatch(/height:\s*var\(--target-size\)/);
    }
  });

  it("keeps every sized control out of flex shrinking", () => {
    for (const selector of sizedControls) {
      expect(rule(selector), `${selector} must not be shrinkable`).toMatch(
        /flex:\s*none/,
      );
    }
  });

  it("keeps the target size at the 24 px floor SC 2.5.8 needs", () => {
    expect(rule(":root")).toMatch(/--target-size:\s*1\.5rem/);
  });

  it("still builds the settings radios inside flex labels", () => {
    // The shrink only happens because the label is a flex container; if that
    // changes, the reason for `flex: none` changes with it.
    expect(rule(".choice-list label")).toMatch(/display:\s*inline-flex/);
    const hosts = [
      '<div id="speech-modes" class="choice-list"></div>',
      '<div id="registers" class="choice-list choice-inline"></div>',
    ];
    for (const host of hosts) expect(html).toContain(host);
  });
});
