/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// Vitest stubs CSS imports to an empty string even with `?raw`, so the
// stylesheet is read from disk. The shared tsconfig lists only vitest globals
// in "types", so node:fs is untyped here (same note as review-68).
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import mainSource from "../src/main.ts?raw";
import type { StaveTree } from "../src/core/types";
import { buildQuadratic } from "../src/core/tree";
import { markSelection, renderMath } from "../src/ui/math";

/**
 * Review 70: the instructor mirror is the demo's "emotional peak", and the demo
 * script says the teacher "can follow the cursor in this read-only window".
 *
 * Measured in Chromium against the pre-change build, after pressing N three
 * times (cursor on the fraction numerator) with the mirror panel open and a
 * second `?mirror=1` window connected:
 *   inline  {"sel":0,"nodes":13,"cursor":"term 5 · depth 4"}
 *   window  {"sel":0,"nodes":13,"cursor":"term 5 · depth 4"}
 * The tree was there and the text said where the student was, but no node in
 * either surface carried a mark, so the visual claim was false. `renderMath`
 * already accepted `selectedId`; the mirror simply never passed it, and the
 * tree is only rebuilt when the document body changes, so cursor moves inside
 * an unchanged tree must move the mark in place (`markSelection`).
 *
 * This environment has no browser and no DOM library (dependencies are fixed),
 * so these tests install a small document stub like review-2. Real browser
 * rendering is measured separately and is not claimed here.
 */

class StubText {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}

type StubChild = StubElement | StubText;

class StubElement {
  readonly tag: string;
  className = "";
  readonly dataset: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  /** Counts every real attribute mutation, to prove the idle path is silent. */
  attributeWrites = 0;
  readonly listeners: string[] = [];
  private kids: StubChild[] = [];

  constructor(tag: string) {
    this.tag = tag;
  }

  readonly classList = {
    add: (token: string): void => {
      const parts = this.className ? this.className.split(" ") : [];
      if (!parts.includes(token)) parts.push(token);
      this.className = parts.join(" ");
    },
  };

  setAttribute(name: string, value: string): void {
    this.attributeWrites += 1;
    this.attributes[name] = String(value);
  }

  removeAttribute(name: string): void {
    this.attributeWrites += 1;
    delete this.attributes[name];
  }

  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null;
  }

  append(...nodes: StubChild[]): void {
    this.kids.push(...nodes);
  }

  addEventListener(type: string): void {
    this.listeners.push(type);
  }

  querySelectorAll(selector: string): StubElement[] {
    const all = this.descendants();
    if (selector === "[data-node-id]") return all.filter((el) => Boolean(el.dataset.nodeId));
    if (selector === "[data-selected='true']") {
      return all.filter((el) => el.dataset.selected === "true");
    }
    return [];
  }

  querySelector(selector: string): StubElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  get children(): StubChild[] {
    return this.kids;
  }

  set textContent(value: string) {
    this.kids = value ? [new StubText(value)] : [];
  }

  get textContent(): string {
    return this.text();
  }

  text(): string {
    return this.kids.map((kid) => (kid instanceof StubElement ? kid.text() : kid.text)).join("");
  }

  descendants(): StubElement[] {
    const out: StubElement[] = [];
    for (const kid of this.kids) {
      if (kid instanceof StubElement) out.push(kid, ...kid.descendants());
    }
    return out;
  }
}

const globalScope = globalThis as unknown as Record<string, unknown>;
const originalDocument = globalScope.document;

beforeEach(() => {
  globalScope.document = {
    createElement: (tag: string): StubElement => new StubElement(tag),
    createTextNode: (text: string): StubText => new StubText(text),
  };
});

afterEach(() => {
  globalScope.document = originalDocument;
});

const styleSource = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

const TREE: StaveTree = buildQuadratic();
// buildQuadratic() ids: the fraction numerator/denominator the demo edits.
const NUMERATOR = "num";

function renderMirror(tree: StaveTree, selectedId?: string): StubElement {
  return renderMath(tree, { readOnly: true, selectedId }) as unknown as StubElement;
}

function marked(host: StubElement): StubElement[] {
  return host.querySelectorAll("[data-selected='true']");
}

describe("review-70: the read-only mirror marks the student's cursor", () => {
  it("renders exactly the selected node as current, and nothing else", () => {
    const host = renderMirror(TREE, NUMERATOR);
    expect(NUMERATOR in TREE.nodes, "fixture still has the numerator id").toBe(true);

    const marks = marked(host);
    expect(marks).toHaveLength(1);
    expect(marks[0].dataset.nodeId).toBe(NUMERATOR);
    expect(marks[0].getAttribute("aria-current")).toBe("true");
    // The mark must not turn the mirror into an editor: no tab stop, no handler.
    expect(marks[0].attributes.tabindex).toBeUndefined();
    expect(host.listeners).toEqual([]);
    expect(host.getAttribute("role")).toBe("group");
    expect(host.className).toContain("math-readonly");
  });

  it("marks nothing when the snapshot has no cursor, without throwing", () => {
    const host = renderMirror(TREE, "");
    expect(marked(host)).toEqual([]);
  });

  it("moves the mark in place and leaves exactly one current node", () => {
    const host = renderMirror(TREE, NUMERATOR);
    const denominator = "den";

    markSelection(host as unknown as HTMLElement, denominator);
    const marks = marked(host);
    expect(marks).toHaveLength(1);
    expect(marks[0].dataset.nodeId).toBe(denominator);
    expect(marks[0].getAttribute("aria-current")).toBe("true");

    const old = host.querySelectorAll("[data-node-id]").find((el) => el.dataset.nodeId === NUMERATOR);
    expect(old?.dataset.selected).toBeUndefined();
    expect(old?.getAttribute("aria-current")).toBeNull();
  });

  it("is silent when the same snapshot repeats (the 800 ms heartbeat)", () => {
    const host = renderMirror(TREE, NUMERATOR);
    const target = marked(host)[0];
    const before = target.attributeWrites;
    for (let beat = 0; beat < 3; beat += 1) {
      markSelection(host as unknown as HTMLElement, NUMERATOR);
    }
    expect(target.attributeWrites).toBe(before);
    expect(marked(host)).toHaveLength(1);
  });

  it("clears the mark when the cursor id is no longer in the received tree", () => {
    const host = renderMirror(TREE, NUMERATOR);
    markSelection(host as unknown as HTMLElement, "node-that-left");
    expect(marked(host)).toEqual([]);
  });

  it("wires the cursor id through both mirror surfaces (source contract)", () => {
    const start = mainSource.indexOf("function renderMirrorWindow");
    const end = mainSource.indexOf("function bootMirrorWindow", start);
    expect(start, "main.ts still renders the mirror window").toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const windowBody = mainSource.slice(start, end);

    // Cursor moves inside an unchanged tree do not rebuild the surface, so the
    // mark must be applied after the gated rebuild, on every message.
    // Explicitly read-only: the wrapper is not `.math-readonly` itself, so the
    // class fallback would otherwise put `aria-activedescendant` on a plain
    // div (review-144 measured it as an axe critical finding on ?mirror=1).
    expect(windowBody).toContain("markSelection(surface, message.cursorId, { readOnly: true })");
    expect(windowBody.indexOf("markSelection(surface, message.cursorId, { readOnly: true })")).toBeGreaterThan(
      windowBody.indexOf("if (treeKey !== lastMirrorTreeKey)"),
    );

    const inlineStart = mainSource.indexOf("function renderMirrorInline");
    const inlineEnd = mainSource.indexOf("function publishMirror", inlineStart);
    expect(inlineStart).toBeGreaterThan(-1);
    expect(inlineEnd).toBeGreaterThan(inlineStart);
    const inlineBody = mainSource.slice(inlineStart, inlineEnd);
    expect(inlineBody).toMatch(
      /renderMath\(state\.tree,\s*\{\s*readOnly:\s*true,\s*selectedId:\s*state\.cursor\.nodeId\s*\}\)/,
    );
  });

  it("keeps the forced-colours selection cue on the mirror too", () => {
    // The "selected" cue is scoped to `.math-surface`, not to
    // `:not(.math-readonly)`, so an OS high-contrast user sees the same
    // Highlight ring the student's editor gets (see review-68).
    const forced = styleSource.slice(styleSource.indexOf("@media (forced-colors: active)"));
    expect(forced).toContain('.math-surface .m-node[data-selected="true"]');
    expect(forced).not.toContain('.math-surface:not(.math-readonly) .m-node[data-selected');
    expect(styleSource).not.toMatch(/\.math-readonly[^{]*\{[^}]*data-selected/);
  });
});
