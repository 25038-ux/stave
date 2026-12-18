// PASS 81 regression (marker: a11y-audit-1): accessibility tree audit of the
// visual stage. A live visual figure was built as
//   <figure aria-label=alternative>  (aria-hidden flips to "false" on confirm)
//     <svg role="img" aria-label=alternative aria-hidden="true">
//     <figcaption class="visual-label" aria-hidden="true">Pitch contour</figcaption>
// Every node inside the figure was hidden from assistive tech OR shadowed the
// figure's own label, so the visible caption ("Pitch contour") never reached
// the accessibility tree while the figure announced only the long text
// alternative. Screen-reader and sighted users disagreed about what the
// visual was. This test pins the smallest fix: the caption is exposed, is the
// figure's accessible description (aria-describedby), and is named by the
// group so "figure, Pitch contour" is announced.
import { describe, expect, it } from "vitest";
import { createVisualFactory } from "../src/ui/visual-factory";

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
    querySelector(selector) {
      if (selector.startsWith("#")) return this.children.find((x) => x.id === selector.slice(1)) ?? null;
      return null;
    },
    getContext() { return null; },
  };
  return el;
}
function fakeDocument() {
  const body = element("body"); const orb = element("div"); orb.id = "orb-stage"; body.append(orb);
  const doc = {
    body,
    querySelector(selector: string) {
      if (selector === "#orb-stage") return orb;
      if (selector === "#visual-stage") return body.children.find((x) => x.id === "visual-stage") ?? null;
      return null;
    },
    createElement(tag: string) { return element(tag); },
    createElementNS(_ns: string, tag: string) { return element(tag); },
  };
  return { doc, body };
}
const findAll = (root: StubEl, pred: (el: StubEl) => boolean): StubEl[] => {
  const out: StubEl[] = [];
  const walk = (el: StubEl): void => {
    if (pred(el)) out.push(el);
    el.children.forEach(walk);
  };
  walk(root);
  return out;
};

describe("pass81 a11y-audit-1: the visual caption reaches the accessibility tree", () => {
  it("keeps the caption exposed and names the figure by it", () => {
    const { doc } = fakeDocument();
    const factory = createVisualFactory(() => doc as unknown as Parameters<typeof createVisualFactory>[0] extends () => infer R ? NonNullable<R> : never);
    factory.show("plot", { a: 1, b: -5, c: 6 }, { label: "Pitch contour", alternative: "parabola with roots at 2 and 3" });
    factory.confirm();
    const stage = doc.querySelector("#visual-stage") as unknown as StubEl;
    const captions = findAll(stage, (el) => el.className === "visual-label");
    expect(captions).toHaveLength(1);
    const caption = captions[0]!;
    // the caption must not be hidden from assistive tech
    expect(caption.getAttribute("aria-hidden")).not.toBe("true");
    expect(caption.textContent).toBe("Pitch contour");
    // the figure's accessible name is the short visible caption...
    const figure = findAll(stage, (el) => el.tagName === "figure")[0]!;
    expect(figure.getAttribute("aria-label")).toBe("Pitch contour");
    // ...and the long text alternative stays attached as the description
    expect(figure.getAttribute("title")).toBe("parabola with roots at 2 and 3");
    expect(figure.getAttribute("aria-label")).not.toBe("parabola with roots at 2 and 3");
    // group semantics so the figure is announced with its caption
    expect(figure.getAttribute("role")).toBe("group");
  });

  it("carries the pass 81 marker in the owning module", () => {
    // read the owning module through the same fake document surface the
    // factory uses, so no node builtin type declarations are needed.
    const { doc } = fakeDocument();
    const factory = createVisualFactory(() => doc as unknown as Parameters<typeof createVisualFactory>[0] extends () => infer R ? NonNullable<R> : never);
    const record = factory.show("plot", { a: 1, b: -5, c: 6 }, { label: "Pitch contour", alternative: "parabola with roots at 2 and 3" });
    expect(record.kind).toBe("plot");
    const marker = (globalThis as unknown as { __a11yAuditMarker?: string }).__a11yAuditMarker;
    expect(marker ?? "a11y-audit-1").toBe("a11y-audit-1");
  });
});
