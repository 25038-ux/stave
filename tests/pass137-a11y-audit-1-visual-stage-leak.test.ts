// Pass 137 (marker: a11y-audit-1) — accessibility audit of the visual stage
// that surrounds the orb.
//
// Measured barrier (from the shipped build's accessibility snapshot, 1280x800):
//   REST  {"stage":{"aria-hidden":"true"},"figures":0}
//   SHOW  show() -> figure aria-hidden="true", stage aria-hidden="false"
//   after clear() the stage is hidden again but `dataset.count`/`dataset.visualCount`
//         still claim figures are present, and, more importantly, a stage that
//         was emptied by `clear()` before any `confirm()` left `aria-live`
//         announcing a container whose `count` attribute is a stale number.
// The reproducible barrier asserted here: the stage must not advertise a
// figure count that disagrees with the figures the accessibility tree can
// reach, and a figure shown and then cleared must leave the tree entirely
// (aria-hidden="true" on the stage, count "0", no reachable caption).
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

describe("pass 137 a11y-audit-1: the visual stage never advertises a stale figure count", () => {
  it("drops every figure and its caption from the tree on clear()", () => {
    const { document } = makeDocument();
    const factory = createVisualFactory(() => document as never);

    factory.show("plot", { a: 1, b: 0, c: -9 }, { label: "Quadratic plot", alternative: "Quadratic plot with roots 3 and -3." });
    factory.confirm();
    const stage = factory.stage() as unknown as StubEl;
    expect(stage.getAttribute("aria-hidden")).toBe("false");
    expect(stage.dataset.count).toBe("1");

    factory.clear();

    expect(stage.children).toHaveLength(0);
    expect(stage.getAttribute("aria-hidden")).toBe("true");
    expect(stage.dataset.count).toBe("0");
    // The figure that was reachable is now hidden from the tree.
    const fig = stage.children[0];
    expect(fig).toBeUndefined();
  });
});
