import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { StaveTree } from "../src/core/types";
import { buildQuadratic, createTree, insertChild } from "../src/core/tree";
import { renderMath } from "../src/ui/math";

/**
 * PASS 60 rendering parity. A Sup/Sub node carries its script content in
 * `value` when it was authored as a single token (the quadratic demo's
 * superscript "2" is exactly that), and the exporters already treat that value
 * as the script content: `toMathML` emits `<msup><mi>x</mi><mn>2</mn></msup>`
 * and the spoken form says "to the power of 2". The on-screen renderer used to
 * append the value to the node *before* the `<sup>` slot, so the visual form
 * was a baseline "x2" while every non-visual representation said x squared.
 *
 * No DOM library is available, so this file installs the same tiny document
 * stub the A3 render tests use. It checks element nesting only: it is not a
 * browser rendering check, and real visual output remains unverified here.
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

  addEventListener(): void {
    // Event wiring is browser behaviour; not exercised here.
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
const originalCss = globalScope.CSS;

beforeEach(() => {
  globalScope.document = {
    createElement: (tag: string): StubElement => new StubElement(tag),
    createTextNode: (text: string): StubText => new StubText(text),
  };
  if (!globalScope.CSS) globalScope.CSS = { escape: (value: string): string => value };
});

afterEach(() => {
  globalScope.document = originalDocument;
  globalScope.CSS = originalCss;
});

function render(tree: StaveTree): StubElement {
  return renderMath(tree) as unknown as StubElement;
}

function byNodeId(host: StubElement, id: string): StubElement {
  const found = host.descendants().find((element) => element.dataset.nodeId === id);
  expect(found, `no element for node ${id}`).toBeDefined();
  return found!;
}

function slotOf(element: StubElement): StubElement {
  const slot = element.children.find(
    (child): child is StubElement =>
      child instanceof StubElement && (child.tag === "sup" || child.tag === "sub"),
  );
  expect(slot, `node ${element.dataset.nodeId} has no script slot`).toBeDefined();
  return slot!;
}

describe("review-60: a script value renders inside its slot", () => {
  it("puts the quadratic demo's superscript 2 in the <sup>, not on the baseline", () => {
    const tree = buildQuadratic();
    const sup = byNodeId(render(tree), "sup2");

    // Nothing may sit before the slot: a leading text node is the baseline "2".
    expect(sup.children[0]).toBeInstanceOf(StubElement);
    expect((sup.children[0] as StubElement).tag).toBe("sup");
    expect(slotOf(sup).text()).toBe("2");
    expect(sup.text()).toBe("2");
  });

  it("puts a subscript value in the <sub> slot too", () => {
    let tree = createTree({ id: "row", kind: "Row", pack: "algebra" });
    tree = insertChild(tree, "row", { id: "t", kind: "Term", pack: "algebra", value: "a" });
    tree = insertChild(tree, "t", { id: "sub", kind: "Sub", pack: "algebra", value: "i" });

    const sub = byNodeId(render(tree), "sub");
    expect(sub.children[0]).toBeInstanceOf(StubElement);
    expect((sub.children[0] as StubElement).tag).toBe("sub");
    expect(slotOf(sub).text()).toBe("i");
  });

  it("keeps an authored child inside the slot when there is no value", () => {
    let tree = createTree({ id: "row", kind: "Row", pack: "algebra" });
    tree = insertChild(tree, "row", { id: "t", kind: "Term", pack: "algebra", value: "x" });
    tree = insertChild(tree, "t", { id: "sup", kind: "Sup", pack: "algebra" });
    tree = insertChild(tree, "sup", { id: "two", kind: "Term", pack: "algebra", value: "2" });

    const sup = byNodeId(render(tree), "sup");
    expect(slotOf(sup).text()).toBe("2");
    expect(slotOf(sup).descendants().some((element) => element.dataset.nodeId === "two")).toBe(true);
  });

  it("keeps a value and an authored child in reading order inside the slot", () => {
    let tree = createTree({ id: "row", kind: "Row", pack: "algebra" });
    tree = insertChild(tree, "row", { id: "t", kind: "Term", pack: "algebra", value: "x" });
    tree = insertChild(tree, "t", { id: "sup", kind: "Sup", pack: "algebra", value: "2" });
    tree = insertChild(tree, "sup", { id: "extra", kind: "Term", pack: "algebra", value: "3" });

    const sup = byNodeId(render(tree), "sup");
    expect(sup.children[0]).toBeInstanceOf(StubElement);
    expect(slotOf(sup).text()).toBe("23");
  });
});
