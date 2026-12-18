import { describe, expect, it } from "vitest";
import { createVisualFactory } from "../src/ui/visual-factory";

// PASS 136 (marker hardening-0). The real built app threw, in Chromium,
//
//   TypeError: Illegal invocation
//     at LA (assets/index-*.js)   <- createVisualDocument
//     at Object.show (visual-factory)
//
// on the first learner turn that painted a visual (typed
// "what is x squared equals nine"). Cause: the factory styled DOM nodes with
// `Object.assign(styleOf(el), {...})`. `CSSStyleDeclaration` is a native
// host object whose indexed/property setters must be driven through
// `style.setProperty(name, value)`; the bulk `Object.assign` path raises
// "Illegal invocation" and aborts the visual stage, so the figure is never
// styled and never revealed.
//
// The proxy below reproduces the native behaviour: only `setProperty` (and
// plain reads) are legal, any other write throws.
type Write = { prop: string; value: string };

function nativeStyle(writes: Write[]) {
  const map = new Map<string, string>();
  const target: Record<string, unknown> = {
    setProperty(name: string, value: string) {
      writes.push({ prop: name, value: String(value) });
      map.set(name, String(value));
    },
    getPropertyValue: (name: string) => map.get(name) ?? "",
    removeProperty: (name: string) => {
      map.delete(name);
      return "";
    },
  };
  return new Proxy(target, {
    set(_t, prop, value) {
      throw new TypeError("Illegal invocation");
    },
    get(t, prop) {
      if (prop === "setProperty") return (t.setProperty as (n: string, v: string) => void).bind(t);
      if (prop in t) return (t as Record<string, unknown>)[prop as string];
      if (typeof prop === "string") return map.get(prop) ?? "";
      return undefined;
    },
  });
}

function fakeDocument(writes: Write[]) {
  const make = (tag: string): Record<string, unknown> => {
    const el: Record<string, unknown> = {
      tagName: tag.toUpperCase(),
      dataset: {},
      className: "",
      textContent: "",
      children: [] as unknown[],
      style: nativeStyle(writes),
      attributes: new Map<string, string>(),
      setAttribute(name: string, value: string) {
        (this.attributes as Map<string, string>).set(name, String(value));
      },
      getAttribute(name: string) {
        return (this.attributes as Map<string, string>).get(name) ?? null;
      },
      appendChild(child: unknown) {
        (this.children as unknown[]).push(child);
        return child;
      },
      append(child: unknown) {
        (this.children as unknown[]).push(child);
      },
      remove() {},
      querySelector() {
        return null;
      },
      getContext() {
        return null;
      },
      addEventListener() {},
      removeEventListener() {},
    };
    return el;
  };
  const stage = make("div");
  return {
    stage,
    doc: {
      createElement: (tag: string) => make(tag) as never,
      createElementNS: undefined,
      querySelector: () => stage as never,
      body: make("body") as never,
      documentElement: make("html") as never,
    },
  };
}

describe("PASS 136 hardening-0: visual factory never writes a native CSSStyleDeclaration through Object.assign", () => {
  it("shows a plot on a native-style document without throwing Illegal invocation", () => {
    const writes: Write[] = [];
    const { doc } = fakeDocument(writes);
    const factory = createVisualFactory(() => doc as never);
    const record = factory.show("plot", { a: 1, b: -5, c: 6 }, { label: "x squared minus five x plus six" });
    expect(record.kind).toBe("plot");
    expect(record.alternative).toContain("root");
  });

  it("records the figure and stage styles through setProperty", () => {
    const writes: Write[] = [];
    const { doc } = fakeDocument(writes);
    const factory = createVisualFactory(() => doc as never);
    factory.show("number-line", {}, { label: "number line" });
    const props = writes.map((w) => w.prop);
    expect(writes.length).toBeGreaterThan(0);
    expect(props).toContain("opacity");
    // every write goes through the legal setProperty path
    expect(writes.every((w) => typeof w.value === "string")).toBe(true);
  });

  it("confirms and clears without touching a native style object illegally", () => {
    const writes: Write[] = [];
    const { doc } = fakeDocument(writes);
    const factory = createVisualFactory(() => doc as never);
    factory.show("plot", { a: 1, b: 0, c: -4 }, { label: "plot" });
    expect(() => factory.confirm()).not.toThrow();
    expect(() => factory.clear()).not.toThrow();
    expect(() => factory.gotIt()).not.toThrow();
  });
});
