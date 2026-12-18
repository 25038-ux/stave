import { afterEach, describe, expect, test, vi } from "vitest";
import {
  createVisualFactory,
  forceFromMassAcceleration,
  MOLECULE_GEOMETRY,
  quadraticGeometry,
  reactionAtomCounts,
  visualAlternative,
  type VisualKind,
} from "../src/ui/visual-factory";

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
    createElementNS(_namespace: string, tag: string) { return element(tag); },
  };
  return { doc, body, orb };
}
const kinds: VisualKind[] = ["plot", "number-line", "unit-circle", "geometry", "vector", "force", "molecule", "reaction", "table", "matrix", "timeline"];
afterEach(() => vi.useRealTimers());

describe("visual factory geometry and accessible descriptions", () => {
  test("computes plot roots and vertex from coefficients", () => {
    expect(quadraticGeometry({ a: 1, b: -5, c: 6 })).toEqual({ roots: [2, 3], vertex: { x: 2.5, y: -0.25 } });
    expect(quadraticGeometry({ a: 1, b: 0, c: 1 }).roots).toEqual([]);
  });
  test("pins molecule geometry and reaction counts per side", () => {
    expect(MOLECULE_GEOMETRY.H2O.angleDeg).toBe(104.5);
    expect(MOLECULE_GEOMETRY["H3O+"].angleDeg).toBe(107);
    expect(MOLECULE_GEOMETRY.CH4.shape).toBe("tetrahedral");
    expect(MOLECULE_GEOMETRY.CO2.dimension).toBe("2D and 3D");
    expect(reactionAtomCounts()).toEqual({ left: { H: 4, O: 2 }, right: { H: 4, O: 2 } });
    expect(forceFromMassAcceleration(2, 3)).toBe(6);
  });
  test("returns concise, content-specific alternatives", () => {
    expect(visualAlternative("plot", { a: 1, b: -5, c: 6 })).toContain("roots 2 and 3");
    expect(visualAlternative("molecule", "H2O")).toContain("104.5 degrees");
    expect(visualAlternative("molecule", "H3O+")).toContain("pyramidal");
    expect(visualAlternative("reaction", {})).toContain("4 hydrogen atoms");
    expect(visualAlternative("force", {})).toContain("mass times acceleration");
    for (const kind of kinds) expect(visualAlternative(kind, {})).toBeTruthy();
  });
});

describe("visual factory lifecycle", () => {
  test("creates one stage near orb, visuals are provisional and confirmed explicitly", () => {
    const { doc, body, orb } = fakeDocument(); const factory = createVisualFactory(() => doc as unknown as Parameters<typeof createVisualFactory>[0] extends () => infer R ? R : never);
    const record = factory.show("plot", { a: 1, b: -5, c: 6 });
    const stage = factory.stage() as unknown as StubEl;
    expect(stage.id).toBe("visual-stage"); expect(stage.parentNode).toBe(body);
    expect(body.children.filter((x) => x.id === "visual-stage")).toHaveLength(1);
    expect(orb.parentNode).toBe(body);
    const figure = stage.children[0]!;
    expect(figure.dataset.provisional).toBe("true"); expect(figure.getAttribute("aria-hidden")).toBe("true");
    expect(figure.dataset.alternative).toContain("vertex"); expect(record.confirmed).toBe(false);
    factory.confirm();
    expect(figure.dataset.provisional).toBe("false"); expect(figure.getAttribute("aria-hidden")).toBe("false");
    expect(record.confirmed).toBe(true);
  });
  test("has no more than two visuals and dims older primary", () => {
    const { doc } = fakeDocument(); const factory = createVisualFactory(() => doc as unknown as Parameters<typeof createVisualFactory>[0] extends () => infer R ? R : never);
    factory.show("plot", { a: 1, b: 0, c: 0 }); factory.show("molecule", "H2O"); factory.show("reaction", {});
    const stage = factory.stage() as unknown as StubEl;
    expect(stage.children).toHaveLength(2); expect(factory.records()).toHaveLength(2);
    expect(stage.children[0]!.style!.opacity).toBe("0.5"); expect(stage.children[1]!.style!.opacity).toBe("1");
    expect(stage.children[1]!.dataset!.primary).toBe("true");
  });
  test.each(["clear", "next", "gotIt"] as const)("%s fades and removes visuals after 180 ms", (method) => {
    vi.useFakeTimers(); const { doc } = fakeDocument(); const factory = createVisualFactory(() => doc as unknown as Parameters<typeof createVisualFactory>[0] extends () => infer R ? R : never);
    factory.show("timeline", {}); const stage = factory.stage() as unknown as StubEl; const visual = stage.children[0] as StubEl;
    factory[method]();
    expect(visual.style!.opacity).toBe("0"); expect(visual.dataset!.erasing).toBe("true");
    // PASS 137 (marker a11y-audit-1) changed the contract: a cleared visual
    // leaves the stage's DOM/a11y tree synchronously instead of lingering as
    // an aria-hidden child for the 180 ms fade, so `data-count` and the
    // announced tree can never disagree.
    expect(stage.children).toHaveLength(0);
    expect(visual.getAttribute("aria-hidden")).toBe("true");
    vi.advanceTimersByTime(180); expect(stage.children).toHaveLength(0); expect(factory.records()).toHaveLength(0);
  });
  // Pass 631: stale visuals must not linger in the accessibility tree or the
  // tab order while they fade out, and the stage must go back to aria-hidden.
  test("cleared visuals leave the accessibility tree and tab order at once", () => {
    vi.useFakeTimers(); const { doc } = fakeDocument();
    const factory = createVisualFactory(() => doc as unknown as Parameters<typeof createVisualFactory>[0] extends () => infer R ? R : never);
    factory.show("timeline", {}); factory.confirm();
    const stage = factory.stage() as unknown as StubEl; const visual = stage.children[0] as StubEl;
    expect(stage.getAttribute("aria-hidden")).toBe("false");
    expect(visual.getAttribute("aria-hidden")).toBe("false");
    factory.clear();
    expect(visual.getAttribute("aria-hidden")).toBe("true");
    expect(visual.getAttribute("tabindex")).toBe("-1");
    expect(visual.style!.pointerEvents).toBe("none");
    expect(stage.getAttribute("aria-hidden")).toBe("true");
    expect(stage.dataset.count).toBe("0");
    vi.advanceTimersByTime(180);
    expect(stage.children).toHaveLength(0);
  });
  test("a third visual retires the dropped one before removing it", () => {
    const { doc } = fakeDocument();
    const factory = createVisualFactory(() => doc as unknown as Parameters<typeof createVisualFactory>[0] extends () => infer R ? R : never);
    factory.show("plot", { a: 1, b: 0, c: 0 }); factory.confirm();
    const stage = factory.stage() as unknown as StubEl; const first = stage.children[0] as StubEl;
    factory.show("molecule", "H2O"); factory.show("reaction", {});
    expect(first.getAttribute("aria-hidden")).toBe("true");
    expect(first.getAttribute("tabindex")).toBe("-1");
    expect(first.dataset.erasing).toBe("true");
    expect(stage.children).toHaveLength(2);
  });
  test("records first paint within 250 ms", () => {
    const { doc } = fakeDocument(); const factory = createVisualFactory(() => doc as unknown as Parameters<typeof createVisualFactory>[0] extends () => infer R ? R : never);
    const record = factory.show("unit-circle", {});
    expect(record.firstPaintMs).toBeGreaterThanOrEqual(0); expect(record.firstPaintMs).toBeLessThan(250);
    expect((factory.stage() as unknown as StubEl).children[0]!.dataset!.firstPaintMs).toBe(String(record.firstPaintMs));
  });
});

// Pass 92 (marker: hardening-0): the visual stage is mounted above the orb in
// the real page. A shown figure was invisible whenever it was never confirmed
// (aria-hidden="true") or the orb was not hovered/focused/in a voice turn,
// because style.css only reveals `.visual-stage` for those states. A visual
// that is on the stage with role="img" must be visible as soon as it has a
// figure; the stage goes back to hidden only when it is empty again.
describe("visual stage visibility (hardening-0)", () => {
  test("a shown figure reveals the stage without a hover/focus/confirm", () => {
    vi.useFakeTimers();
    const { doc } = fakeDocument();
    const factory = createVisualFactory(() => doc as unknown as Parameters<typeof createVisualFactory>[0] extends () => infer R ? R : never);
    factory.show("plot", { a: 1, b: 0, c: 0 });
    const stage = factory.stage() as unknown as StubEl;
    expect(stage.dataset.count).toBe("1");
    expect(stage.getAttribute("aria-hidden")).toBe("false");
    expect(stage.style.visibility).toBe("visible");
    expect(stage.style.opacity).toBe("1");
    expect(String(stage.style.pointerEvents ?? "")).not.toBe("none");
    factory.clear();
    vi.advanceTimersByTime(200);
    expect(stage.dataset.count).toBe("0");
    expect(stage.getAttribute("aria-hidden")).toBe("true");
    expect(stage.style.visibility).toBe("hidden");
    expect(stage.style.opacity).toBe("0");
  });
});
