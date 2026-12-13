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
 * Regression class: at `?mirror=1` the read-only window once showed seven
 * enabled student fields (value input, kind select, scrub slider, export
 * textarea, pack select, both checkboxes). Measured in Chromium after the fix:
 * 0 enabled/visible fields, every student container hidden + inert +
 * aria-hidden, focus on `#mirror-window`, and Tab never reaches student chrome.
 *
 * The earlier tests name the seven known controls. That list cannot catch a
 * *new* control added later outside `#app` (a footer action, a toast button):
 * such a control would leak into the instructor window the same way. These
 * tests assert the invariant instead — every control in the shipped document
 * lives inside a container that the mirror guard hides and inerts — and that
 * the first-paint CSS guard and `STUDENT_ONLY_SELECTORS` stay in step both ways.
 */

type Attrs = Record<string, string>;
type Element = {
  tag: string;
  attrs: Attrs;
  start: number;
  end: number;
};

const VOID = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input",
  "link", "meta", "param", "source", "track", "wbr",
]);

/** Minimal tag scanner: enough for this document, and comments/scripts skipped. */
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
    if (!VOID.has(tag) && selfClosing !== "/") {
      stack.push(element);
    } else {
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

/** Span of the single element matching one of the guarded selectors. */
function spanFor(selector: string): Element {
  const found = parsed.find((el) =>
    selector.startsWith("#")
      ? el.attrs.id === selector.slice(1)
      : hasClass(el, selector.slice(1)),
  );
  expect(found, selector).toBeDefined();
  return found!;
}

const guardedSpans = STUDENT_ONLY_SELECTORS.map((selector) => ({
  selector,
  span: spanFor(selector),
}));

function containedInGuarded(el: Element): boolean {
  // Inclusive: `.skip-link` is itself the guarded, focusable element.
  return guardedSpans.some(({ span }) => el.start >= span.start && el.end <= span.end);
}

const CONTROLS = new Set(["input", "select", "textarea", "button"]);
const isFocusable = (el: Element): boolean => {
  if (CONTROLS.has(el.tag)) return true;
  if (el.tag === "a" && el.attrs.href !== undefined) return true;
  const editable = el.attrs.contenteditable;
  if (editable === "" || editable === "true") return true;
  const tabindex = el.attrs.tabindex;
  return tabindex !== undefined && tabindex !== "-1";
};

describe("review-96 mirror: every control is inside a guarded container", () => {
  it("finds the seven fields that leaked, so the scan is not vacuous", () => {
    const ids = ["value-input", "kind-select", "scrub", "export-output", "pack-select", "haptics-toggle", "reduced-motion-toggle"];
    const found = parsed.filter((el) => ids.includes(el.attrs.id ?? ""));
    expect(found.map((el) => el.attrs.id).sort()).toEqual([...ids].sort());
    for (const el of found) expect(containedInGuarded(el), el.attrs.id).toBe(true);
  });

  it("leaves no focusable control outside the hidden student surface", () => {
    const leaked = parsed
      .filter(isFocusable)
      .filter((el) => !containedInGuarded(el))
      .map((el) => `${el.tag}${el.attrs.id ? `#${el.attrs.id}` : ""}`);
    expect(leaked).toEqual([]);
  });

  it("keeps the mirror window itself free of controls", () => {
    const mirror = spanFor("#mirror-window");
    const inside = parsed.filter(
      (el) =>
        el !== mirror &&
        el.start > mirror.start &&
        el.end <= mirror.end &&
        isFocusable(el),
    );
    expect(inside.map((el) => el.tag)).toEqual([]);
  });

  it("does not hide or inert the mirror window in the shipped markup", () => {
    const mirror = spanFor("#mirror-window");
    expect(mirror.attrs.inert).toBeUndefined();
    expect(mirror.attrs["aria-hidden"]).toBeUndefined();
    expect(mirror.attrs.role).toBe("main");
    expect(mirror.attrs.tabindex).toBe("-1");
  });
});

/** Selectors from rule blocks that actually `display: none !important`. */
function mirrorDisplayNoneSelectors(source: string): string[] {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const blocks: string[] = [];
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(withoutComments)) !== null) {
    if (!/display:\s*none\s*!important/.test(match[2])) continue;
    for (const part of match[1].split(",")) {
      const selector = part.trim();
      if (selector.startsWith('html[data-mirror="1"] ')) {
        blocks.push(selector.slice('html[data-mirror="1"] '.length));
      }
    }
  }
  return blocks;
}

describe("review-96 mirror: first-paint guard list matches the runtime list", () => {
  it("hides exactly the containers STUDENT_ONLY_SELECTORS names", () => {
    // Both directions: a CSS selector with no runtime entry is hidden but left
    // in the accessibility tree when the module runs; a runtime entry with no
    // CSS rule is visible during first paint and when the module never runs.
    const hidden = mirrorDisplayNoneSelectors(css);
    expect([...hidden].sort()).toEqual([...STUDENT_ONLY_SELECTORS].sort());
  });

  it("keeps the mirror window's reveal out of the display:none guard set", () => {
    expect(mirrorDisplayNoneSelectors(css)).not.toContain("#mirror-window");
  });
});
