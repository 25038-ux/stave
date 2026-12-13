/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import mainSource from "../src/main.ts?raw";
import type { StaveTree } from "../src/core/types";
import { buildQuadratic } from "../src/core/tree";
import { markSelection, renderMath, syncActiveDescendant } from "../src/ui/math";

/**
 * Review 81: the structural cursor was invisible to assistive technology.
 *
 * Measured in Chromium (CDP `Accessibility.getFullAXTree`) against the
 * pre-change build, with `#expression` focused and the cursor moved onto the
 * fraction numerator: the selected node's DOM was
 *   <span class="m-node m-row" data-node-id="lhs" aria-label="row"
 *         data-selected="true" aria-current="true">
 * but its accessible node was `{"role":"generic","name":"row","props":[]}` —
 * a `current` property count of 0. `aria-current` is not exposed on
 * generic/group/note/math nodes in Chromium (all four roles measured), so the
 * one state the whole product is about reached no screen reader. The cursor
 * line repeated the depth as static text, but browse-mode navigation never
 * tied it to a node.
 *
 * The surface is a focusable `role="group"` whose arrow keys move a virtual
 * cursor, so the standard pattern is `aria-activedescendant`: measured after
 * the fix, the group carries `activedescendant` and the referenced AX node is
 * `{"role":"generic","name":"numerator term 5"}`, while every node keeps zero
 * tab stops. These tests pin the DOM contract; the AX exposure itself is
 * measured in the browser and not claimed here.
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
  attributeWrites = 0;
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

  querySelectorAll(selector: string): StubElement[] {
    const all = this.descendants();
    if (selector === "[data-node-id]") return all.filter((el) => Boolean(el.dataset.nodeId));
    if (selector === "[data-selected='true']") {
      return all.filter((el) => el.dataset.selected === "true");
    }
    return [];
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

function render(selectedId?: string, readOnly = false): StubElement {
  return renderMath(TREE, {
    selectedId,
    readOnly,
    idPrefix: readOnly ? undefined : "expr",
  }) as unknown as StubElement;
}

function nodes(host: StubElement): StubElement[] {
  return host.querySelectorAll("[data-node-id]");
}

describe("review-81: the cursor is exposed through aria-activedescendant", () => {
  it("gives every node a unique, stable DOM id", () => {
    const first = render(NUMERATOR);
    const ids = nodes(first).map((el) => el.id);
    expect(ids).toHaveLength(nodes(first).length);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id.startsWith("expr-"))).toBe(true);

    // Re-rendering the same tree must reproduce the same ids: the inline
    // surface is rebuilt on every keystroke, and a fresh id per render would
    // rewrite aria-activedescendant and re-announce the node.
    expect(nodes(render(NUMERATOR)).map((el) => el.id)).toEqual(ids);
  });

  it("does not collide with a second surface rendering the same tree", () => {
    const inline = nodes(render(NUMERATOR)).map((el) => el.id);
    const mirror = nodes(render(NUMERATOR, true)).map((el) => el.id);
    expect(mirror).toHaveLength(inline.length);
    expect(mirror.filter((id) => inline.includes(id))).toEqual([]);
  });

  it("points the focusable surface at the selected node and clears it when absent", () => {
    const host = render(NUMERATOR);
    const target = nodes(host).find((el) => el.dataset.nodeId === NUMERATOR);
    expect(target?.id, "fixture still has the numerator").toBeTruthy();

    syncActiveDescendant(host as unknown as HTMLElement, NUMERATOR);
    expect(host.getAttribute("aria-activedescendant")).toBe(target?.id);

    const denominator = nodes(host).find((el) => el.dataset.nodeId === "den");
    syncActiveDescendant(host as unknown as HTMLElement, "den");
    expect(host.getAttribute("aria-activedescendant")).toBe(denominator?.id);

    // A cursor id that is not in the tree must not leave a dangling reference
    // (axe `aria-valid-attr-value`).
    syncActiveDescendant(host as unknown as HTMLElement, "gone");
    expect(host.getAttribute("aria-activedescendant")).toBeNull();
    syncActiveDescendant(host as unknown as HTMLElement, "");
    expect(host.getAttribute("aria-activedescendant")).toBeNull();
  });

  it("is silent when the same selection is re-synced", () => {
    const host = render(NUMERATOR);
    syncActiveDescendant(host as unknown as HTMLElement, NUMERATOR);
    const writes = host.attributeWrites;
    for (let i = 0; i < 3; i += 1) syncActiveDescendant(host as unknown as HTMLElement, NUMERATOR);
    expect(host.attributeWrites).toBe(writes);
  });

  it("keeps the read-only mirror free of activation state", () => {
    const mirror = render(NUMERATOR, true);
    expect(mirror.getAttribute("aria-activedescendant")).toBeNull();
    markSelection(mirror as unknown as HTMLElement, "den");
    expect(mirror.getAttribute("aria-activedescendant")).toBeNull();
    // The visual mark still moves, so the mirror keeps its documented job.
    expect(mirror.querySelectorAll("[data-selected='true']")[0]?.dataset.nodeId).toBe("den");
  });

  it("moves aria-activedescendant with the cursor on a focusable surface", () => {
    const host = render(NUMERATOR);
    syncActiveDescendant(host as unknown as HTMLElement, NUMERATOR);
    markSelection(host as unknown as HTMLElement, "den");
    const denominator = nodes(host).find((el) => el.dataset.nodeId === "den");
    expect(host.getAttribute("aria-activedescendant")).toBe(denominator?.id);
    expect(nodes(host).filter((el) => el.dataset.selected === "true")).toHaveLength(1);
  });

  it("wires the inline surface, not the mirror, in main.ts", () => {
    expect(mainSource).toContain("syncActiveDescendant(expression, selectedId)");
    expect(mainSource).toContain('idPrefix: "expr"');
    // The mirror's wrapper is not the `.math-readonly` surface itself, so the
    // class fallback inside markSelection cannot see it: the read-only view
    // must say so explicitly or it carries `aria-activedescendant` on a plain
    // div (axe aria-allowed-attr, critical — see review-144).
    expect(mainSource).toContain("markSelection(surface, message.cursorId, { readOnly: true })");
  });
});
