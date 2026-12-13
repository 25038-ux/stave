/// <reference types="vite/client" />
// Vitest 4 stubs CSS imports to an empty string even with `?raw`, so the
// stylesheet is read from disk. The shared tsconfig lists only vitest globals,
// so node:fs is untyped in this project.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import { STUDENT_ONLY_SELECTORS } from "../src/ui/mirror";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/**
 * Regression class: the mirror guard lived only in `src/style.css`. That sheet
 * is a separate `/assets/*.css` file, so whenever it does not load - an offline
 * `file://` open of `dist/index.html` is the reproducible case, where Chromium
 * blocks the fetch - the guard never applied. Measured in Chromium against the
 * built bundle before this fix at `file:///workspace/dist/index.html?mirror=1`:
 * `data-mirror="1"` was set, 42 student controls were visible and tabbable, and
 * `#mirror-window` stayed `display:none`, so the instructor saw the student
 * editor instead of a read-only view. The head comment claimed the fallback
 * worked; it did not.
 *
 * The fix is a critical inline `<style>` in `index.html` <head>, scoped to
 * `html[data-mirror="1"]`, that duplicates the hide list plus the reveal rule.
 * Measured after the fix on the same URL: 0 tabbable controls outside the
 * mirror, `#mirror-window` display:block, the polite `role="status"` waiting
 * line exposed in the accessibility tree, 0 page errors, axe violations [].
 * HTTP `?mirror=1` stayed at 0 visible fields and the normal load was
 * unchanged (72 controls, `.math-surface` 41.6 px).
 *
 * These tests pin the inline block so a later edit cannot silently reintroduce
 * the leak, and keep the three copies of the list in step: the inline guard,
 * the `src/style.css` guard, and `STUDENT_ONLY_SELECTORS` in src/ui/mirror.ts.
 */

const MIRROR_PREFIX = 'html[data-mirror="1"] ';

/** The single inline `<style>` block the shipped document carries. */
function inlineStyle(): string {
  const blocks = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)];
  expect(blocks, "index.html ships exactly one inline <style>").toHaveLength(1);
  const raw = blocks[0][0];
  expect(raw, "the guard must not be an external sheet").not.toMatch(/\bsrc=/i);
  return blocks[0][1];
}

/** Selector list of the rule whose body is `display: none !important`. */
function displayNoneList(source: string): string[] {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const found: string[] = [];
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(withoutComments)) !== null) {
    if (!/display:\s*none\s*!important/.test(match[2])) continue;
    for (const part of match[1].split(",")) {
      const selector = part.trim();
      if (!selector.startsWith(MIRROR_PREFIX)) continue;
      found.push(selector.slice(MIRROR_PREFIX.length));
    }
  }
  return found;
}

describe("review-168 mirror: inline guard works without the external stylesheet", () => {
  it("is in <head>, before the deferred module script", () => {
    const style = html.search(/<style\b/i);
    const head = html.search(/<\/head>/i);
    const module = html.search(/<script[^>]*type="module"/i);
    expect(style).toBeGreaterThan(-1);
    expect(style).toBeLessThan(head);
    expect(module).toBeGreaterThan(head);
  });

  it("hides every student-only container the runtime hides", () => {
    const hidden = displayNoneList(inlineStyle());
    for (const selector of STUDENT_ONLY_SELECTORS) {
      expect(hidden, selector).toContain(selector);
    }
  });

  it("hides nothing beyond the runtime list plus the [hidden] reset", () => {
    // `[hidden]` is the generic reset (`hidden` attribute must win over
    // component display rules); every other entry must be a real container.
    const extra = displayNoneList(inlineStyle()).filter(
      (selector) => selector !== "[hidden]" && !STUDENT_ONLY_SELECTORS.includes(selector as never),
    );
    expect(extra).toEqual([]);
  });

  it("reveals the mirror window rather than hiding it", () => {
    const style = inlineStyle();
    expect(displayNoneList(style)).not.toContain("#mirror-window");
    expect(style).toMatch(/html\[data-mirror="1"\] #mirror-window\s*\{[^}]*display:\s*block\s*!important/);
  });

  it("is scoped to the mirror, so a normal load is untouched", () => {
    // Every selector in the inline block must be prefixed by html[data-mirror="1"].
    const withoutComments = inlineStyle().replace(/\/\*[\s\S]*?\*\//g, "");
    const pattern = /([^{}]+)\{[^{}]*\}/g;
    const unscoped: string[] = [];
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(withoutComments)) !== null) {
      for (const part of match[1].split(",")) {
        const selector = part.trim();
        if (selector && !selector.startsWith(MIRROR_PREFIX)) unscoped.push(selector);
      }
    }
    expect(unscoped).toEqual([]);
  });

  it("needs no network: no url(), @import or fetch in the guard", () => {
    const style = inlineStyle();
    expect(style).not.toMatch(/@import|url\(|https?:/i);
  });
});

describe("review-168 mirror: inline guard stays in step with src/style.css", () => {
  /** Selectors under the mirror prefix that `display:none !important` in CSS. */
  function cssDisplayNoneList(source: string): string[] {
    return displayNoneList(source);
  }

  it("carries the same hide list as the stylesheet, both directions", () => {
    const inline = new Set(displayNoneList(inlineStyle()));
    const sheet = new Set(cssDisplayNoneList(css));
    for (const selector of sheet) expect(inline, `inline missing ${selector}`).toContain(selector);
    for (const selector of inline) {
      // `[hidden]` is inline-only critical reset; everything else mirrors.
      if (selector === "[hidden]") continue;
      expect(sheet, `stylesheet missing ${selector}`).toContain(selector);
    }
  });

  it("agrees with the stylesheet that #mirror-window is revealed, not hidden", () => {
    expect(cssDisplayNoneList(css)).not.toContain("#mirror-window");
    expect(displayNoneList(inlineStyle())).not.toContain("#mirror-window");
  });
});
