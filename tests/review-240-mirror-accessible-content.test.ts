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
 * Regression class: at `?mirror=1` the read-only window must hide the student
 * instruments *without* hiding its own accessible content. The existing mirror
 * tests assert the first half (every student control is inside a guarded
 * container, the guard lists agree both ways). Nothing asserted the second half:
 * if a future change moved the mirror's waiting status, its speech line or its
 * read-only surface under `#app`/`#announcer`, or added one of those ids to
 * `STUDENT_ONLY_SELECTORS`, the mirror would still pass "0 visible controls"
 * while showing an empty page with no announced status and no cursor.
 *
 * Measured in Chromium at the time of writing (built `dist/`, `?mirror=1`):
 * 0 visible editable fields, focus on `#mirror-window`, `#mirror-wait` visible
 * with `role="status"` and the "Live." wording after the first snapshot, the six
 * fact values plus `#mirror-w-speech` populated from the student window, and
 * `axe.run()` with no violations. Pass 240 also measured the honest silence
 * path: closing the student window flips the status to the stale wording at
 * ~3 s, and a reopened student window flips it back to "Live.".
 *
 * These tests pin the placement and the guard boundary in the shipped markup so
 * the accessible state cannot be silently hidden by the student-surface guard.
 */

type Attrs = Record<string, string>;
type Element = { tag: string; attrs: Attrs; start: number; end: number };

const VOID = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input",
  "link", "meta", "param", "source", "track", "wbr",
]);

/** Minimal tag scanner (same shape as review-96): enough for this document. */
function elements(source: string): Element[] {
  const cleaned = source
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "");
  const token = /<(\/?)([a-zA-Z][\w:-]*)((?:'[^']*'|"[^"]*"|[^'">])*?)(\/?)>/g;
  const stack: Element[] = [];
  const out: Element[] = [];
  let match: RegExpExecArray | null;
  while ((match = token.exec(cleaned)) !== null) {
    const [, closing, rawTag, rawAttrs, selfClosing] = match;
    const tag = rawTag.toLowerCase();
    if (closing) {
      const open = stack.pop();
      if (open) {
        open.end = match.index + match[0].length;
        out.push(open);
      }
      continue;
    }
    const attrs: Attrs = {};
    const attr = /([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
    let a: RegExpExecArray | null;
    while ((a = attr.exec(rawAttrs)) !== null) {
      // Boolean attributes (hidden, inert, readonly) have no value.
      attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? "";
    }
    const element: Element = { tag, attrs, start: match.index, end: -1 };
    if (!VOID.has(tag) && selfClosing !== "/") stack.push(element);
    else {
      element.end = match.index + match[0].length;
      out.push(element);
    }
  }
  for (const leftover of stack) {
    leftover.end = cleaned.length;
    out.push(leftover);
  }
  return out;
}

const parsed = elements(html);

function hasClass(el: Element, name: string): boolean {
  return (el.attrs.class ?? "").split(/\s+/).includes(name);
}

function spanFor(selector: string): Element {
  const found = parsed.find((el) =>
    selector.startsWith("#")
      ? el.attrs.id === selector.slice(1)
      : hasClass(el, selector.slice(1)),
  );
  expect(found, selector).toBeDefined();
  return found!;
}

/** Inclusive containment: a guarded element may itself be the target. */
const contains = (outer: Element, inner: Element): boolean =>
  inner.start >= outer.start && inner.end <= outer.end;

/** Everything the mirror window must keep: status, speech, facts, surface. */
const MIRROR_CONTENT = [
  "#mirror-wait",
  "#mirror-w-speech",
  "#mirror-w-surface",
  "#mirror-w-cursor",
  "#mirror-w-haptic",
  "#mirror-w-issues",
  "#mirror-w-pack",
  "#mirror-w-register",
  "#mirror-w-nodes",
] as const;

const guardSpans = STUDENT_ONLY_SELECTORS.map((selector) => ({ selector, span: spanFor(selector) }));
const mirrorWindow = spanFor("#mirror-window");

describe("review-240 mirror: the student-surface guard leaves the mirror readable", () => {
  it("is not vacuous: every mirror content id exists inside the mirror window", () => {
    for (const selector of MIRROR_CONTENT) {
      const span = spanFor(selector);
      expect(selector).not.toBe("#mirror-window");
      expect(span.start, selector).toBeGreaterThan(mirrorWindow.start);
      expect(span.end, selector).toBeLessThanOrEqual(mirrorWindow.end);
    }
    expect(MIRROR_CONTENT.length).toBe(9);
  });

  it("hides no part of the mirror window's status, speech, facts or surface", () => {
    for (const { selector, span } of guardSpans) {
      const swallowed = MIRROR_CONTENT.filter((id) => contains(span, spanFor(id)));
      expect(swallowed, `${selector} swallows mirror content`).toEqual([]);
      // The mirror window must never be hidden or inerted as a whole either:
      // the guard list is what the first-paint stylesheet and `hideStudentSurface`
      // both apply, so a guard entry here would blank the instructor's window.
      expect(contains(span, mirrorWindow) && span !== mirrorWindow, selector).toBe(false);
    }
  });

  it("keeps the accessible waiting state undocumented-but-real: role=status, no live claim", () => {
    const wait = spanFor("#mirror-wait");
    expect(wait.attrs.role).toBe("status");
    // Scanner spans are offsets into a script/style-stripped copy, so the text
    // assertions read the shipped source around the id instead.
    const at = html.indexOf('id="mirror-wait"');
    expect(at).toBeGreaterThan(0);
    const slice = html.slice(at, at + 320);
    expect(slice).toMatch(/Waiting for the student window/);
    // The pre-connection wording must never claim the mirror is live.
    expect(slice).not.toMatch(/\bLive\./);
    // `role="status"` is the announcement channel here; the mirror's speech line
    // is the other one and is made polite at boot, after the student's own live
    // region has been hidden (tests/review-72 covers that ordering).
    expect(wait.attrs["aria-hidden"]).toBeUndefined();
    expect(wait.attrs.hidden).toBeUndefined();
    expect(wait.attrs.inert).toBeUndefined();
  });

  it("ships the mirror content un-hidden, so a script-free first paint can read it", () => {
    for (const selector of MIRROR_CONTENT) {
      const span = spanFor(selector);
      expect(span.attrs.hidden, selector).toBeUndefined();
      expect(span.attrs.inert, selector).toBeUndefined();
      expect(span.attrs["aria-hidden"], selector).toBeUndefined();
    }
  });

  it("never lets the mirror guard hide the mirror surface or status in CSS", () => {
    const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const blocks: string[] = [];
    const pattern = /([^{}]+)\{([^{}]*)\}/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(withoutComments)) !== null) {
      if (!/display:\s*none\s*!important/.test(match[2])) continue;
      for (const part of match[1].split(",")) {
        const selector = part.trim();
        if (!selector.startsWith('html[data-mirror="1"] ')) continue;
        const target = selector.slice('html[data-mirror="1"] '.length);
        blocks.push(target);
      }
    }
    for (const id of MIRROR_CONTENT) {
      expect(blocks, id).not.toContain(id);
    }
    expect(blocks).not.toContain("#mirror-window");
    expect(blocks).not.toContain(".mirror-window");
    expect(blocks).not.toContain(".mirror-surface");
    // Sanity: the scan did find the guard rules it is filtering.
    expect(blocks.length).toBeGreaterThan(0);
  });
});
