/**
 * Pass 46 (marker: wire-a2ui-lesson) — regression test for the LIVE wiring.
 *
 * Measured before this pass: src/ui/a2ui-renderer.tsx exported
 * A2uiLessonView/presentLessonReply/parseLesson but was imported nowhere in
 * src/, no #lesson-surface existed in index.html, and the accessible lesson
 * surface was unreachable at runtime.
 *
 * These assertions prove the property that must hold from now on:
 *   1. src/main.ts imports the lesson-surface bridge and calls it from the
 *      tutor reply path (announceVisible), and clears it on clear / got-it.
 *   2. index.html carries #lesson-surface below #status, empty and NOT a
 *      second speaking live region (aria-live="off": #announcer stays the one
 *      announcement channel).
 *   3. src/style.css keeps .lesson-surface bounded (min(48rem, 100%)), high
 *      contrast, hidden when empty, reduced-motion safe.
 *   4. Announcing a reply populates the surface; pure idle lines do not; a
 *      clear empties it.
 */
// The shared tsconfig types only vitest globals, so node:fs is untyped here.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isIdleReply, lessonForReply, mountLessonSurface } from "../src/ui/lesson-surface";

const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

function fakeContainer() {
  const attributes = new Map<string, string>();
  const children: unknown[] = [];
  return {
    attributes,
    children,
    // pass 157 (lesson-surface-reveal): the container ships hidden in
    // index.html, so the bridge must clear/set `hidden` itself.
    hidden: true,
    removeAttribute: (k: string) => attributes.delete(k),
    setAttribute: (k: string, v: string) => attributes.set(k, v),
    getAttribute: (k: string) => attributes.get(k) ?? null,
    replaceChildren: (...nodes: unknown[]) => {
      children.length = 0;
      children.push(...nodes);
    },
  };
}

/** Minimal DOM stand-in: a no-DOM environment has no document for the
 *  plain-text fallback path, and the fallback path is what this test drives. */
function withFakeDocument<T>(run: () => T): T {
  const g = globalThis as unknown as { document?: unknown };
  const before = g.document;
  g.document = { createElement: (tag: string) => ({ tagName: tag.toUpperCase(), textContent: "" }) };
  try {
    return run();
  } finally {
    g.document = before;
  }
}

describe("pass 46: the A2UI lesson surface is wired into the live reply path", () => {
  it("imports and mounts the lesson surface from src/main.ts", () => {
    expect(main).toContain('from "./ui/lesson-surface"');
    expect(main).toContain("wire-a2ui-lesson");
    expect(main).toContain('el<HTMLElement>("lesson-surface")');
    expect(main).toContain("mountLessonSurface(");
    expect(main).toContain("lessonSurface.show(");
    expect(main).toContain("lessonSurface.clear()");
  });

  it("shows the lesson inside the reply path and clears it on clear / got-it", () => {
    const showIndex = main.indexOf("lessonSurface.show(");
    const announceIndex = main.indexOf("function announceVisible(");
    expect(announceIndex).toBeGreaterThan(-1);
    expect(showIndex).toBeGreaterThan(announceIndex);
    expect(showIndex - announceIndex).toBeLessThan(1200);

    const clears = main.split("lessonSurface.clear()").length - 1;
    expect(clears).toBeGreaterThanOrEqual(2);
  });

  it("places #lesson-surface in the workspace with no second speaking live region", () => {
    const tag = html.match(/<div[^>]*id="lesson-surface"[^>]*>/)?.[0] ?? "";
    expect(tag).toContain('class="lesson-surface"');
    expect(tag).toContain("hidden");
    expect(tag).toContain('aria-live="off"');
    // below #status, above the tools area
    expect(html.indexOf('id="status"')).toBeLessThan(html.indexOf('id="lesson-surface"'));
    expect(html.indexOf('id="lesson-surface"')).toBeLessThan(html.indexOf('id="science-guide"'));
  });

  it("styles .lesson-surface bounded, high-contrast, hidden when empty, reduced-motion safe", () => {
    expect(css).toMatch(/\.lesson-surface\s*\{[^}]*max-width:\s*min\(48rem,\s*100%\)/);
    expect(css).toMatch(/\.lesson-surface:empty[^{]*\{[^}]*display:\s*none/);
    expect(css).toMatch(/\.lesson-surface button\[aria-pressed="true"\]/);
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce[\s\S]{0,400}\.lesson-surface/);
  });

  it("populates on a tutor reply, ignores pure idle, and empties on clear", () => {
    return withFakeDocument(() => {
    const container = fakeContainer();
    const announcer = { textContent: "", setAttribute: () => {} };
    const visible = { textContent: "" };
    const rendered: unknown[] = [];
    const surface = mountLessonSurface(container as never, {
      announcer,
      visible,
      createRoot: () => ({ render: (node: unknown) => rendered.push(node) }),
    });

    expect(surface.hasLesson()).toBe(false);
    expect(container.attributes.get("data-lesson")).toBe("empty");

    // Pure idle lines draw nothing.
    expect(surface.show("Your turn.")).toBe(false);
    expect(surface.show("")).toBe(false);
    expect(surface.hasLesson()).toBe(false);

    // A real teaching reply populates the surface and announces through the
    // existing presenter bridge (the one live region).
    const ok = surface.show("A derivative is the instantaneous rate of change of a function.", {
      title: "Derivatives",
    });
    expect(ok).toBe(true);
    expect(surface.hasLesson()).toBe(true);
    expect(container.attributes.get("data-lesson")).toBe("shown");
    // pass 157 (lesson-surface-reveal): "shown" must mean actually visible.
    expect(container.hidden).toBe(false);
    expect(container.attributes.has("hidden")).toBe(false);
    expect(rendered.length).toBe(1);
    expect(visible.textContent).toContain("derivative");

    // A second reply replaces the first (no unbounded history).
    surface.show("The chain rule multiplies the outer and inner derivatives.", { title: "Chain rule" });
    expect(rendered.length).toBe(2);

    // Clear empties it.
    surface.clear();
    expect(surface.hasLesson()).toBe(false);
    expect(container.attributes.get("data-lesson")).toBe("empty");
    expect(container.hidden).toBe(true);
    });
  });

  it("builds one validated lesson per reply, keeping the reply text as the explanation", () => {
    const lesson = lessonForReply("The vertex of y = (x - 2)^2 + 3 is at (2, 3).", "Parabolas");
    expect(lesson).not.toBeNull();
    const components = lesson!.components as Record<string, { kind: string; text?: string }>;
    expect(components.explanation.kind).toBe("explanation");
    expect(components.explanation.text).toContain("y = (x - 2)^2 + 3");

    // An invalid extra component is dropped, never breaking the turn.
    const withJunk = lessonForReply("Breathe out slowly.", "Calm", [{ kind: "not-a-real-kind" }]);
    expect(withJunk).not.toBeNull();
    expect(Object.keys(withJunk!.components as object)).toEqual(["explanation"]);

    expect(isIdleReply("Ready when you are.")).toBe(true);
    expect(isIdleReply("A derivative measures change.")).toBe(false);
    expect(lessonForReply("Ready when you are.")).toBeNull();
  });
});
