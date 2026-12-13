/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { StaveTree } from "../src/core/types";
import { buildKindShowcase, buildQuadratic } from "../src/core/tree";
import { nodeLabelInPlace } from "../src/ui/describe";
import { renderMath, syncActiveDescendant } from "../src/ui/math";

/**
 * Review 84: every structural node was a bare `<span aria-label="term x">`.
 *
 * A bare span maps to ARIA role `generic`, and ARIA 1.2 marks that role
 * "Name From: prohibited". Measured on the built app with axe-core 4.x in
 * headless Chromium, that produced `aria-prohibited-attr` on **13 nodes** as an
 * *incomplete* (needs-review) result, not a violation: Chromium still computed
 * the name, but the name is authored where the specification forbids it, so an
 * engine that follows the rule can drop it and leave the structural cursor
 * silent — and the cursor is the whole product.
 *
 * The fix is `role="math"` on each node: a real ARIA role that allows an author
 * name, keeps the node non-interactive (no widget role, no tabindex), and does
 * not make the node presentational, so children are still exposed. Measured
 * after the change on the built app: axe `aria-prohibited-attr` 13 -> 0 with no
 * new violation, and the `aria-activedescendant` target resolved as
 * `{role:"math", name:"term x"}` with two exposed children.
 *
 * These assertions pin the DOM contract only. The axe and accessibility-tree
 * numbers above are engineering proxies measured in one Chromium build; they
 * are not a screen-reader evaluation, and no assistive technology was run.
 */

type StubChild = StubElement | { text: string };

class StubElement {
  readonly tag: string;
  id = "";
  className = "";
  readonly dataset: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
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

  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null;
  }

  removeAttribute(name: string): void {
    delete this.attributes[name];
  }

  append(...nodes: StubChild[]): void {
    this.kids.push(...nodes);
  }

  addEventListener(): void {
    // Event wiring is browser behaviour; not exercised in Node.
  }

  querySelectorAll(): StubElement[] {
    return this.descendants();
  }

  querySelector(): StubElement | null {
    return null;
  }

  get children(): StubChild[] {
    return this.kids;
  }

  set textContent(value: string) {
    this.kids = value ? [{ text: value }] : [];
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
  const doc = {
    createElement: (tag: string) => new StubElement(tag),
    createTextNode: (text: string) => ({ text }),
  };
  globalScope.document = doc;
});

afterEach(() => {
  globalScope.document = originalDocument;
});

type StubRender = { selectedId?: string; readOnly?: boolean; idPrefix?: string };

function render(tree: StaveTree, options: StubRender = {}): StubElement {
  return renderMath(tree, options) as unknown as StubElement;
}

function nodes(host: StubElement): StubElement[] {
  return host.descendants().filter((element) => Boolean(element.dataset.nodeId));
}

describe("review-84: node names live on a role that permits them", () => {
  it("gives every node the non-interactive math role, never a widget role", () => {
    const host = render(buildKindShowcase());
    const all = nodes(host);
    expect(all.length).toBeGreaterThan(10);
    for (const node of all) {
      expect(node.getAttribute("role"), node.dataset.nodeId).toBe("math");
      // A name-bearing role must not become a control: no tabindex, and the
      // surface stays the only keyboard stop.
      expect(node.getAttribute("tabindex"), node.dataset.nodeId).toBeNull();
    }
  });

  it("puts an author name on every node, matching the spoken structural label", () => {
    const tree = buildQuadratic();
    const host = render(tree, { selectedId: "frac" });
    for (const node of nodes(host)) {
      const model = Object.values(tree.nodes).find((entry) => entry.id === node.dataset.nodeId);
      expect(model, node.dataset.nodeId).toBeTruthy();
      expect(node.getAttribute("aria-label")).toBe(nodeLabelInPlace(tree, model!));
    }
  });

  it("keeps nested children exposed instead of collapsing the node to a leaf", () => {
    // `role="math"` is not a presentational role: a term with an exponent must
    // still carry the exponent element, or the structure editor would render an
    // empty box where the power used to be.
    const host = render(buildQuadratic());
    const withRole = nodes(host).filter((node) => node.getAttribute("role") === "math");
    expect(withRole.some((node) => node.descendants().some((kid) => kid.dataset.nodeId))).toBe(
      true,
    );
  });

  it("does not change the activedescendant contract on the owning surface", () => {
    const host = render(buildQuadratic(), { idPrefix: "probe", selectedId: "frac" });
    syncActiveDescendant(host as unknown as HTMLElement, "frac");
    const active = host.getAttribute("aria-activedescendant");
    expect(active).toBeTruthy();
    const target = host.descendants().find((element) => element.id === active);
    expect(target?.dataset.nodeId).toBe("frac");
    expect(target?.getAttribute("role")).toBe("math");
    // Exactly one current mark, on the same node the surface points at.
    const current = nodes(host).filter((node) => node.getAttribute("aria-current") === "true");
    expect(current).toHaveLength(1);
    expect(current[0]).toBe(target);
  });

  it("names the read-only mirror's nodes the same way", () => {
    const host = render(buildQuadratic(), { readOnly: true });
    expect(host.getAttribute("role")).toBe("group");
    const all = nodes(host);
    expect(all.length).toBeGreaterThan(3);
    for (const node of all) expect(node.getAttribute("role")).toBe("math");
  });
});
