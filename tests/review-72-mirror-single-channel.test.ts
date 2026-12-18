/// <reference types="vite/client" />
// Vitest stubs CSS imports to an empty string, so the shipped stylesheet is
// read from disk. The shared tsconfig lists only vitest globals, so node:fs is
// untyped in this project.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import { STUDENT_ONLY_SELECTORS, hideStudentSurface } from "../src/ui/mirror";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/**
 * Regression (pass 72): adding `#announcer` to the mirror hide list.
 *
 * In the shipped markup the student's polite live region is a body-level
 * sibling of `#mirror-window`, not a descendant of `#app` - the comment in
 * `src/main.ts` claimed otherwise. So the mirror window exposed two polite
 * live regions: its own `#mirror-w-speech` and the student's `#announcer`.
 * Chromium measured both as un-hidden and outside `[inert]` at `?mirror=1`.
 * The student channel is empty today, but leaving a second speaking channel
 * live in a read-only projection is exactly the kind of duplicate the
 * "one speaking channel" surface invariant forbids, and any shared code path
 * that announces in future would speak into the instructor's window.
 *
 * The fix is one entry in `STUDENT_ONLY_SELECTORS` plus the matching
 * `html[data-mirror="1"] #announcer` stylesheet guard, so the channel is
 * hidden and inert before first paint even when the module never runs.
 */

/** Find all `selector { ... }` blocks for an exact selector string. */
function rulesFor(source: string, selector: string): string[] {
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

/** The `#mirror-window` section markup, from its opening tag to its close. */
function mirrorSection(): string {
  const start = html.indexOf('id="mirror-window"');
  expect(start, "index.html ships the mirror window").toBeGreaterThan(-1);
  const end = html.indexOf("</section>", start);
  return html.slice(start, end === -1 ? undefined : end);
}

/** Fake element recording the attributes `hideStudentSurface` writes. */
class FakeElement {
  hidden = false;
  inert?: boolean;
  attributes: Record<string, string> = {};
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
}

describe("review-72 mirror: the student's speaking channel is not a second one", () => {
  it("hides and inerts #announcer in the mirror window", () => {
    expect(STUDENT_ONLY_SELECTORS).toContain("#announcer");
    const nodes = new Map<string, FakeElement>();
    for (const selector of STUDENT_ONLY_SELECTORS) nodes.set(selector, new FakeElement());
    hideStudentSurface({ querySelector: (selector: string) => nodes.get(selector) ?? null });
    const announcer = nodes.get("#announcer")!;
    expect(announcer.hidden).toBe(true);
    expect(announcer.inert).toBe(true);
    expect(announcer.attributes["aria-hidden"]).toBe("true");
  });

  it("hides #announcer in the stylesheet guard, before any module runs", () => {
    const blocks = rulesFor(css, 'html[data-mirror="1"] #announcer');
    expect(blocks.length).toBeGreaterThan(0);
    expect(blocks.join("\n")).toMatch(/display:\s*none\s*!important/);
  });

  it("shows that #announcer really is outside the mirror window in shipped markup", () => {
    // If it were nested inside #mirror-window, hiding it would also silence the
    // mirror. It is a body-level sibling, which is why the guard is needed.
    expect(mirrorSection()).not.toContain('id="announcer"');
    expect(html).toContain('id="announcer"');
    expect(html.match(/id="announcer"/g)).toHaveLength(1);
  });

  it("leaves exactly one polite channel outside the hidden student containers", () => {
    // #mirror-w-speech gains aria-live from src/ui/mirror.ts at runtime; the
    // static markup's only polite region is the student's #announcer, which the
    // guard now hides. Both are declared in the shipped document.
    expect(mirrorSection()).toContain('id="mirror-w-speech"');
    const polite = html.match(/aria-live="polite"/g) ?? [];
    // pass 28: two shipped polite regions — the student's #announcer and the
    // orb's #state-line; #mirror-w-speech still gains its own at boot.
    expect(polite).toHaveLength(2);
    expect(STUDENT_ONLY_SELECTORS).not.toContain("#mirror-w-speech");
    expect(STUDENT_ONLY_SELECTORS).not.toContain("#mirror-wait");
  });

  it("keeps the mirror's waiting status outside the hide list", () => {
    const wait = mirrorSection().slice(mirrorSection().indexOf('id="mirror-wait"'));
    expect(wait.slice(0, 200)).toContain('role="status"');
    expect(wait.slice(0, 200).toLowerCase()).toContain("waiting");
  });
});
