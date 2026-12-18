// Pass 121 (marker: a11y-audit-1) — accessibility audit of the visual-aid
// stage. `createVisualDocument` (src/ui/visual-factory.ts) created each
// `.visual-card` figure with aria-hidden="true" and never cleared it on
// confirm(), so a *confirmed* visual (caption "Voice level" / "Pitch contour"
// plus its text alternative) never reached the accessibility tree: the stage
// reported aria-hidden="false" while every child figure stayed hidden. The
// short caption was announced nowhere, so speech and text disagreed.
//
// Contract asserted here:
//   * a figure is only hidden while it is still provisional (aria-hidden=true
//     with data-provisional="true"), so no unstyled/loading card is announced;
//   * after confirm() the figure is in the tree with role=group, aria-label =
//     the short caption, and the text alternative reachable as a description
//     (title) — the visible caption and the announced name agree;
//   * the stage itself reports aria-hidden="false" once confirmed.
import { describe, expect, it } from "vitest";
import { createVisualFactory } from "../src/ui/visual-factory";

type StubEl = {
  tagName: string;
  id: string;
  className: string;
  dataset: Record<string, string>;
  style: Record<string, string>;
  attributes: Record<string, string>;
  children: StubEl[];
  parentNode: StubEl | null;
  textContent: string;
  setAttribute: (name: string, value: string) => void;
  getAttribute: (name: string) => string | null;
  append: (child: StubEl) => void;
  appendChild: (child: StubEl) => void;
  remove: () => void;
  querySelector: (selector: string) => StubEl | null;
};

function makeElement(tagName: string): StubEl {
  const el: StubEl = {
    tagName: tagName.toUpperCase(),
    id: "",
    className: "",
    dataset: {},
    style: {},
    attributes: {},
    children: [],
    parentNode: null,
    textContent: "",
    setAttribute(name, value) {
      el.attributes[name] = String(value);
    },
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(el.attributes, name) ? (el.attributes[name] as string) : null;
    },
    append(child) {
      child.parentNode = el;
      el.children.push(child);
    },
    appendChild(child) {
      child.parentNode = el;
      el.children.push(child);
    },
    remove() {
      if (!el.parentNode) return;
      el.parentNode.children = el.parentNode.children.filter((c) => c !== el);
      el.parentNode = null;
    },
    querySelector(selector) {
      const wantId = selector.startsWith("#") ? selector.slice(1) : null;
      const stack = [...el.children];
      while (stack.length) {
        const next = stack.shift() as StubEl;
        if (wantId && next.id === wantId) return next;
        stack.push(...next.children);
      }
      return null;
    },
  };
  return el;
}

function makeDocument(): { document: unknown; body: StubEl } {
  const body = makeElement("body");
  const document = {
    body,
    documentElement: body,
    createElement: (tag: string) => makeElement(tag),
    createElementNS: (_ns: string, tag: string) => makeElement(tag),
    querySelector: (selector: string) => body.querySelector(selector),
  };
  return { document, body };
}

describe("pass 121 a11y-audit-1: confirmed visual caption reaches the accessibility tree", () => {
  it("keeps a provisional figure hidden, then exposes caption + description on confirm", () => {
    const { document } = makeDocument();
    const factory = createVisualFactory(() => document as never);

    factory.show("plot", { level: 0.5 }, { label: "Voice level", alternative: "Voice level bar showing your speaking volume" });
    const stage = factory.stage() as unknown as StubEl;
    expect(stage).toBeTruthy();
    const figureProvisional = stage.children[0] as StubEl;
    // Still loading: hidden so a provisional card is not announced.
    expect(figureProvisional.getAttribute("aria-hidden")).toBe("true");
    expect(figureProvisional.dataset.provisional).toBe("true");

    factory.confirm();

    const figure = stage.children[0] as StubEl;
    expect(stage.getAttribute("aria-hidden")).toBe("false");
    expect(figure.getAttribute("aria-hidden")).toBe("false");
    expect(figure.getAttribute("role")).toBe("group");
    // Announced name agrees with the visible caption.
    expect(figure.getAttribute("aria-label")).toBe("Voice level");
    expect(figure.getAttribute("title")).toBe("Voice level bar showing your speaking volume");
    const caption = figure.children.find((c) => c.tagName === "FIGCAPTION");
    expect(caption?.textContent).toBe("Voice level");
  });

  it("leaves the stage and figures hidden when nothing has been confirmed", () => {
    const { document } = makeDocument();
    const factory = createVisualFactory(() => document as never);
    const stage = factory.stage() as unknown as StubEl;
    expect(stage).toBeNull();
  });
});
