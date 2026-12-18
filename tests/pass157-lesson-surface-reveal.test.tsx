/**
 * Pass 157 (marker: lesson-surface-reveal) — regression test for the measured
 * defect: after a tutor reply the lesson surface carried data-lesson="shown"
 * and an [data-a2ui-surface="official"] node, but the container inherited the
 * `hidden` attribute from index.html, so it was never actually on screen
 * (hidden === true, display none, 0x0 box).
 *
 * The bridge must reveal the container at the same moment it flips
 * data-lesson to "shown", on BOTH the React path and the plain-text fallback,
 * and re-hide it in clear().
 */
import { describe, expect, it } from "vitest";
// The shared tsconfig types only vitest globals, so node:fs is untyped here.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { mountLessonSurface } from "../src/ui/lesson-surface";

type FakeContainer = HTMLElement & {
  hidden: boolean;
  attributes: Map<string, string>;
  replaceChildren: (...nodes: unknown[]) => void;
  setAttribute: (k: string, v: string) => void;
  removeAttribute: (k: string) => void;
  getAttribute: (k: string) => string | null;
};

function fakeContainer(): FakeContainer {
  const attributes = new Map<string, string>([["hidden", ""], ["data-lesson", "empty"]]);
  const container = {
    hidden: true,
    attributes,
    replaceChildren: () => undefined,
    setAttribute: (k: string, v: string) => {
      attributes.set(k, String(v));
    },
    removeAttribute: (k: string) => {
      attributes.delete(k);
      if (k === "hidden") (container as { hidden: boolean }).hidden = false;
    },
    getAttribute: (k: string) => attributes.get(k) ?? null,
  };
  return container as unknown as FakeContainer;
}

const stubs = { document: undefined as unknown };
function stubDocument(): void {
  if (stubs.document) return;
  stubs.document = {
    createElement: (tag: string) => ({ tagName: tag.toUpperCase(), textContent: "" }),
  };
  (globalThis as unknown as { document: unknown }).document = stubs.document;
}

const REPLY = "The quadratic has roots at 2 and 3.";

describe("pass 157 — lesson-surface-reveal", () => {
  it("reveals the container (no hidden, no hidden attribute) on the React render path", () => {
    stubDocument();
    const container = fakeContainer();
    const surface = mountLessonSurface(container, {
      createRoot: () => ({ render: () => undefined }),
    });

    expect(surface.show(REPLY)).toBe(true);
    expect(container.getAttribute("data-lesson")).toBe("shown");
    expect(container.hidden).toBe(false);
    expect(container.attributes.has("hidden")).toBe(false);
  });

  it("reveals the container on the plain-text fallback path too", () => {
    stubDocument();
    const container = fakeContainer();
    const surface = mountLessonSurface(container, {
      createRoot: () => {
        throw new Error("no root in this test");
      },
    });

    expect(surface.show(REPLY)).toBe(true);
    expect(container.getAttribute("data-lesson")).toBe("shown");
    expect(container.hidden).toBe(false);
    expect(container.attributes.has("hidden")).toBe(false);
  });

  it("re-hides the container and marks it empty in clear()", () => {
    stubDocument();
    const container = fakeContainer();
    const surface = mountLessonSurface(container, {
      createRoot: () => ({ render: () => undefined }),
    });

    surface.show(REPLY);
    expect(container.hidden).toBe(false);
    surface.clear();
    expect(container.getAttribute("data-lesson")).toBe("empty");
    expect(container.hidden).toBe(true);
  });

  it("keeps the surface out of the live-region business (aria-live stays off in index.html)", () => {
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    const tag = html.match(/<div[^>]*id="lesson-surface"[^>]*>/)?.[0] ?? "";
    expect(tag).toContain('aria-live="off"');
  });

  it("carries the proof-of-completion marker in the owning module", () => {
    const src = readFileSync(new URL("../src/ui/lesson-surface.tsx", import.meta.url), "utf8");
    expect(src).toContain("lesson-surface-reveal");
  });
});
