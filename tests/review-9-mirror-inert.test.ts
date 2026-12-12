/// <reference types="vite/client" />
// Vitest 4 stubs CSS imports to an empty string even with `?raw`, so the
// stylesheet is read from disk. The shared tsconfig lists only vitest globals,
// so node:fs is untyped in this project.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import { STUDENT_ONLY_SELECTORS, hideStudentSurface } from "../src/ui/mirror";

// Vitest stubs CSS modules to an empty string, so the shipped stylesheet is
// read as text. That is the artefact the browser actually loads.
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/**
 * Regression: at `?mirror=1` the read-only mirror window still rendered the
 * student controls. `hidden = true` was set on `#app` and `.site-footer`, but
 * `.app { display: grid }` and `.site-footer { display: flex }` outrank the UA
 * `[hidden] { display: none }` rule, so seven enabled fields stayed visible and
 * focusable (measured with Chromium: 7). A second layer of defence is required
 * because the student surface must never be operable from the mirror.
 */

/** Fake element that records the attributes `hideStudentSurface` writes. */
class FakeElement {
  hidden = false;
  inert?: boolean;
  attributes: Record<string, string> = {};
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null;
  }
}

function fakeDocument(): { doc: { querySelector: (s: string) => FakeElement | null }; nodes: Map<string, FakeElement> } {
  const nodes = new Map<string, FakeElement>();
  for (const selector of STUDENT_ONLY_SELECTORS) nodes.set(selector, new FakeElement());
  return {
    nodes,
    doc: { querySelector: (selector: string) => nodes.get(selector) ?? null },
  };
}

/** All `selector { ... }` blocks whose selector list mentions one selector. */
function rulesFor(source: string, selector: string): string[] {
  // Comments can mention rule syntax (this file's own prose does), so drop
  // them before tokenising or the block scanner desynchronises.
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const blocks: string[] = [];
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(withoutComments)) !== null) {
    const selectors = match[1].split(",").map((part) => part.trim());
    if (selectors.includes(selector)) blocks.push(match[2]);
  }
  return blocks;
}

describe("review-9 mirror: hidden attribute wins over component display rules", () => {
  it("ships a [hidden] rule with !important so authored display cannot resurrect it", () => {
    const rules = rulesFor(css, "[hidden]");
    expect(rules.length).toBeGreaterThan(0);
    expect(rules.join("\n")).toMatch(/display:\s*none\s*!important/);
  });

  it("covers the exact containers whose display rules caused the defect", () => {
    // The bug: these selectors author a display value in the shipped stylesheet.
    expect(rulesFor(css, ".app").join("\n")).toMatch(/display:\s*grid/);
    expect(rulesFor(css, ".site-footer").join("\n")).toMatch(/display:\s*flex/);
    // A non-!important [hidden] rule would lose the cascade to the rules above;
    // the !important guard is what makes `hidden = true` effective.
    expect(rulesFor(css, "[hidden]").join("\n")).toMatch(/!important/);
  });
});

describe("review-9 mirror: student chrome is hidden and inert", () => {
  it("marks every student-only container hidden, inert and aria-hidden", () => {
    const { doc, nodes } = fakeDocument();
    hideStudentSurface(doc);
    for (const selector of STUDENT_ONLY_SELECTORS) {
      const node = nodes.get(selector);
      expect(node, selector).toBeDefined();
      expect(node?.hidden, selector).toBe(true);
      expect(node?.inert, selector).toBe(true);
      expect(node?.getAttribute("inert"), selector).toBe("");
      expect(node?.getAttribute("aria-hidden"), selector).toBe("true");
    }
  });

  it("includes the part of the shell that escaped the original hide list", () => {
    // The skip link targets the hidden editor and was never included before.
    expect(STUDENT_ONLY_SELECTORS).toContain(".skip-link");
    for (const selector of ["#app", ".site-header", ".site-footer", "#help-dialog"]) {
      expect(STUDENT_ONLY_SELECTORS).toContain(selector);
    }
  });

  it("does not throw when a container is absent from the document", () => {
    const calls: string[] = [];
    const doc = {
      querySelector: (selector: string) => {
        calls.push(selector);
        return null;
      },
    };
    expect(() => hideStudentSurface(doc)).not.toThrow();
    expect(calls).toEqual([...STUDENT_ONLY_SELECTORS]);
  });
});

describe("review-9 mirror: shipped markup keeps the mirror read-only and announced", () => {
  it("exposes no form controls inside the mirror window", () => {
    const section = html.slice(html.indexOf('id="mirror-window"'));
    const end = section.indexOf("</section>");
    const mirrorMarkup = section.slice(0, end === -1 ? undefined : end);
    expect(mirrorMarkup).not.toMatch(/<(input|select|textarea|button)\b/);
  });

  it("makes the mirror window focusable and starts it hidden", () => {
    const opening = html.slice(html.indexOf('id="mirror-window"') - 400, html.indexOf('id="mirror-window"') + 200);
    expect(opening).toContain('tabindex="-1"');
    expect(opening).toContain("hidden");
  });

  it("announces the waiting state politely without stealing focus in the student window", () => {
    const wait = html.slice(html.indexOf('id="mirror-wait"') - 200, html.indexOf('id="mirror-wait"') + 200);
    expect(wait).toContain('role="status"');
    expect(wait.toLowerCase()).toContain("waiting");
  });
});
