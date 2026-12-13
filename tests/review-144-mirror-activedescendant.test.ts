import { afterEach, beforeEach, describe, expect, it } from "vitest";
import mainSource from "../src/main.ts?raw";
import type { StaveTree } from "../src/core/types";
import { buildQuadratic } from "../src/core/tree";
import { markSelection, renderMath, syncActiveDescendant } from "../src/ui/math";

/**
 * Review 144: the instructor window carried a critical axe finding.
 *
 * Measured in Chromium against the built `dist/` with a student window
 * connected to a `?mirror=1` window (`reducedMotion: reduce`, 1280x820):
 *
 *   axe.run() -> [{ id: "aria-allowed-attr", impact: "critical", count: 1,
 *                   target: "#mirror-w-surface",
 *                   html: '<div id="mirror-w-surface" class="mirror-surface"
 *                          aria-activedescendant="math-s1-n1">' }]
 *
 * `renderMirrorWindow` called `markSelection(surface, message.cursorId)` on the
 * plain wrapper element. That wrapper has no widget role and no tab stop, so
 * `aria-activedescendant` is not allowed on it: the mirror never exposes a
 * virtual cursor, the attribute pointed at a node the user cannot activate, and
 * axe flagged it. `markSelection` already had a `readOnly` path for exactly
 * this case; the mirror call site simply never passed the option, and the
 * class-based fallback (`host.className.includes("math-readonly")`) cannot see
 * through an outer wrapper.
 *
 * The seven student fields the browser probe reported are hidden separately
 * (CSS first-paint guard + `hideStudentSurface`); this file pins the remaining
 * mirror semantics so the read-only view stays clean in the accessibility tree.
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
  id = "";
  className = "";
  readonly dataset: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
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
    this.attributes[name] = String(value);
  }

  removeAttribute(name: string): void {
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

const TREE: StaveTree = buildQuadratic();
const NUMERATOR = "num";
const DENOMINATOR = "den";

/** The instructor window's shipped shape: a plain wrapper around the mirror. */
function renderMirrorWrapper(selectedId?: string): StubElement {
  const wrapper = new StubElement("div");
  wrapper.className = "mirror-surface";
  wrapper.append(renderMath(TREE, { readOnly: true, selectedId }) as unknown as StubElement);
  return wrapper;
}

function attributesAnywhere(host: StubElement, name: string): StubElement[] {
  return [host, ...host.descendants()].filter((el) => el.getAttribute(name) !== null);
}

describe("review-144 mirror: no virtual cursor on the read-only wrapper", () => {
  it("never writes aria-activedescendant when markSelection is told readOnly", () => {
    const wrapper = renderMirrorWrapper();
    markSelection(wrapper as unknown as HTMLElement, NUMERATOR, { readOnly: true });
    // The visual mark still lands: the teacher must be able to see the cursor.
    const marks = wrapper.querySelectorAll("[data-selected='true']");
    expect(marks.map((el) => el.dataset.nodeId)).toEqual([NUMERATOR]);
    // But no element in the mirror claims a virtual cursor it cannot move.
    expect(attributesAnywhere(wrapper, "aria-activedescendant")).toEqual([]);
  });

  it("would leak the attribute without the option, so the guard is not vacuous", () => {
    // Reproduces the old call shape. The inner node ids only exist when
    // renderMath has run, which is why the mirror wrapper used to be marked.
    const wrapper = renderMirrorWrapper();
    markSelection(wrapper as unknown as HTMLElement, NUMERATOR);
    expect(wrapper.getAttribute("aria-activedescendant")).not.toBeNull();
  });

  it("keeps the student editor's virtual cursor working", () => {
    const surface = renderMath(TREE, { readOnly: false }) as unknown as StubElement;
    syncActiveDescendant(surface as unknown as HTMLElement, DENOMINATOR);
    const current = surface.getAttribute("aria-activedescendant");
    expect(current).not.toBeNull();
    const target = surface.descendants().find((el) => el.id === current);
    expect(target?.dataset.nodeId).toBe(DENOMINATOR);
  });

  it("wires the readOnly option at the mirror window call site", () => {
    const start = mainSource.indexOf("function renderMirrorWindow");
    const end = mainSource.indexOf("function bootMirrorWindow", start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(mainSource.slice(start, end)).toContain(
      "markSelection(surface, message.cursorId, { readOnly: true })",
    );
  });
});
