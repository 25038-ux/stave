import { describe, expect, test } from "vitest";
import visualFactorySource from "../src/ui/visual-factory.ts?raw";
import mainSource from "../src/main.ts?raw";

const SOURCE_TEXT = visualFactorySource as unknown as string;
const MAIN_TEXT = mainSource as unknown as string;
import { createVisualFactory, type VisualKind } from "../src/ui/visual-factory";

// pass 147 (marker: visual-factory-illegal-invocation)
// Real Chromium: `const f = document.createElementNS; f(ns, tag)` throws
// `TypeError: Illegal invocation` because the DOM method runs with
// `this === undefined`. The lab's fake document used a plain object method
// that ignores `this`, so the bug shipped. These stubs behave like the DOM:
// createElementNS is a method on the document and asserts its receiver.

type StubEl = {
  tagName: string; id?: string; className?: string; textContent?: string | null;
  dataset: Record<string, string>; attributes: Record<string, string>;
  style: Record<string, string | number | undefined>; children: StubEl[];
  parentNode: StubEl | null; width?: number; height?: number;
  setAttribute(name: string, value: string): void; getAttribute(name: string): string | null;
  append(...nodes: StubEl[]): void; appendChild(node: StubEl): StubEl; remove(): void;
  querySelector(selector: string): StubEl | null; getContext(kind: string): null;
};

function element(tagName: string): StubEl {
  const el: StubEl = {
    tagName, dataset: {}, attributes: {}, style: {}, children: [], parentNode: null,
    setAttribute(name, value) { this.attributes[name] = value; },
    getAttribute(name) { return this.attributes[name] ?? null; },
    append(...nodes) { for (const node of nodes) { node.parentNode = this; this.children.push(node); } },
    appendChild(node) { this.append(node); return node; },
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((x) => x !== this); this.parentNode = null; },
    querySelector(selector) { if (selector.startsWith("#")) return this.children.find((x) => x.id === selector.slice(1)) ?? null; return null; },
    getContext() { return null; },
  };
  return el;
}

function strictDocument() {
  const body = element("body"); const orb = element("div"); orb.id = "orb-stage"; body.append(orb);
  const doc = {
    body,
    querySelector(selector: string) {
      if (selector === "#orb-stage") return orb;
      if (selector === "#visual-stage") return body.children.find((x) => x.id === "visual-stage") ?? null;
      return null;
    },
    createElement(tag: string) { if ((this as unknown) !== doc) throw new TypeError("Illegal invocation"); return element(tag); },
    // Mirrors HostCreateElementNS: the receiver must be the document itself.
    createElementNS(this: unknown, _namespace: string, tag: string) {
      if (this !== doc) throw new TypeError("Illegal invocation");
      return element(tag);
    },
  };
  return { doc, body, orb };
}

function walk(node: StubEl, out: StubEl[] = []): StubEl[] {
  out.push(node);
  for (const child of node.children) walk(child, out);
  return out;
}

describe("pass 147 visual factory renders in a strict DOM", () => {
  test("createVisualFactory().show succeeds when createElementNS enforces its receiver", () => {
    const { doc, body } = strictDocument();
    const factory = createVisualFactory(() => doc as unknown as Parameters<typeof createVisualFactory>[0] extends () => infer R ? R : never);
    expect(() => factory.show("plot", { a: 1, b: 2, c: 3 } as never)).not.toThrow();
    const stage = body.children.find((x) => x.id === "visual-stage") as StubEl;
    expect(stage).toBeTruthy();
    const nodes = walk(stage);
    const figure = nodes.find((n) => n.tagName === "figure");
    expect(figure).toBeTruthy();
    expect(figure!.dataset.kind).toBe("plot");
    const svg = nodes.find((n) => n.tagName === "svg");
    expect(svg).toBeTruthy();
    expect(svg!.attributes.viewBox).toBe("0 0 240 140");
    const caption = nodes.find((n) => n.tagName === "figcaption");
    expect(caption).toBeTruthy();
    expect(caption!.textContent).toBeTruthy();
  });

  test("every visual kind still renders (no illegal invocation, no throw)", () => {
    const kinds: VisualKind[] = ["plot", "number-line", "unit-circle", "geometry", "vector", "force", "molecule", "reaction", "table", "matrix", "timeline"];
    for (const kind of kinds) {
      const { doc, body } = strictDocument();
      const factory = createVisualFactory(() => doc as unknown as Parameters<typeof createVisualFactory>[0] extends () => infer R ? R : never);
      expect(() => factory.show(kind, {} as never)).not.toThrow();
      const nodes = walk(body.children.find((x) => x.id === "visual-stage") as StubEl);
      expect(nodes.some((n) => n.tagName === "figure")).toBe(true);
      expect(nodes.some((n) => n.tagName === "figcaption")).toBe(true);
    }
  });

  test("paints into the canvas fallback when the document has no createElementNS", () => {
    const { doc, body } = strictDocument();
    // delete the SVG factory to exercise the canvas fallback path
    const noNs: Record<string, unknown> = { body: doc.body, querySelector: doc.querySelector };
    noNs.createElement = (tag: string) => element(tag);
    const factory = createVisualFactory(() => noNs as unknown as Parameters<typeof createVisualFactory>[0] extends () => infer R ? R : never);
    expect(() => factory.show("plot", { a: 1, b: 2, c: 3 } as never)).not.toThrow();
    const nodes = walk(body.children.find((x) => x.id === "visual-stage") as StubEl);
    expect(nodes.some((n) => n.tagName === "figure")).toBe(true);
    expect(nodes.some((n) => n.tagName === "canvas")).toBe(true);
  });

  test("source binds the document receiver and isolates the reply path (marker: visual-factory-illegal-invocation)", () => {
    const src = SOURCE_TEXT;
    expect(src).toContain("visual-factory-illegal-invocation");
    expect(src).toMatch(/doc\.createElementNS!\(namespace, tag\)/);
    expect(src).not.toMatch(/const\s+svgFactory\s*=\s*doc\.createElementNS\s*;/);
    const main = MAIN_TEXT;
    // showVisualFor isolates the visual renderers, and the voice reply path guards them too.
    expect(main).toMatch(/visualFactory\.show\(choice\.kind, choice\.data/);
    expect(main).toContain("the reply stands even when the figure cannot be drawn");
    expect(main).toContain("the spoken reply stands");
  });
});
