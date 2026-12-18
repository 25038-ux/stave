// Pass 43 (marker: wire-jsxgraph-plot): the live app wires the interactive
// JSXGraph board into the visual layer and disposes it on clear.
import { describe, expect, test } from "vitest";
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { createPlotWiring, plotCoefficients, JSXGRAPH_WIRE_MARKER } from "../src/ui/jsxgraph-visual";

type FakeNode = {
  tagName: string; className?: string; hidden?: boolean; textContent?: string;
  dataset: Record<string, string | undefined>; attrs: Record<string, string>;
  children: FakeNode[]; removed: boolean;
  setAttribute(k: string, v: string): void;
  appendChild(c: FakeNode): void;
  remove(): void;
};

function node(tag: string): FakeNode {
  const n: FakeNode = {
    tagName: tag, dataset: {}, attrs: {}, children: [], removed: false,
    setAttribute(k, v) { n.attrs[k] = v; },
    appendChild(c) { n.children.push(c); },
    remove() { n.removed = true; },
  };
  return n;
}

function fakeDoc(stage: FakeNode) {
  return {
    querySelector: (sel: string) => (sel === "[data-visual-stage]" ? stage : null),
    createElement: (tag: string) => node(tag),
  };
}

describe("jsxgraph plot wiring (wire-jsxgraph-plot)", () => {
  test("marker is exported and main.ts imports the jsxgraph module", () => {
    expect(JSXGRAPH_WIRE_MARKER).toBe("wire-jsxgraph-plot");
    const src = readFileSync("src/main.ts", "utf8");
    expect(src).toContain('from "./ui/jsxgraph-visual"');
    expect(src).toContain("createPlotWiring");
    expect(src).toContain("plotWiring.clear()");
  });

  test("mounts a host inside the visual stage and disposes on clear", async () => {
    const stage = node("div");
    let disposed = 0;
    const calls: Array<{ a: number; b: number; c: number }> = [];
    const wiring = createPlotWiring(
      () => fakeDoc(stage) as never,
      (root: FakeNode, coeffs: { a: number; b: number; c: number }) => {
        calls.push({ ...coeffs });
        expect(root.className).toBe("jsxgraph-host");
        expect(root.dataset.jsxgraphVisual).toBe("true");
        expect(root.attrs["aria-label"]).toBeTruthy();
        expect(root.attrs["tabindex"]).toBe("0");
        return () => { disposed += 1; };
      },
    );

    const mounted = await wiring.plot({ kind: "plot", a: 1, b: -2, c: -3 });
    expect(mounted).toBe(true);
    expect(stage.children.length).toBe(1);
    expect(stage.children[0].className).toBe("jsxgraph-host");
    expect(stage.children[0].dataset.alternative).toContain("x");
    expect(calls).toEqual([{ a: 1, b: -2, c: -3 }]);

    wiring.clear();
    expect(disposed).toBe(1);
    expect(stage.children[0].removed).toBe(true);
    expect(wiring.host()).toBeNull();
  });

  test("a new plot disposes the previous board first", async () => {
    const stage = node("div");
    let disposed = 0;
    const wiring = createPlotWiring(() => fakeDoc(stage) as never, () => () => { disposed += 1; });
    await wiring.plot({ kind: "plot", a: 1, b: 0, c: -4 });
    await wiring.plot({ kind: "plot", a: 1, b: 0, c: -9 });
    expect(disposed).toBe(1);
    expect(stage.children.length).toBe(2);
    wiring.clear();
    expect(disposed).toBe(2);
  });

  test("non-plot visuals and unparsable data mount nothing", async () => {
    const stage = node("div");
    let mounted = 0;
    const wiring = createPlotWiring(() => fakeDoc(stage) as never, () => { mounted += 1; return () => {}; });
    expect(await wiring.plot({ kind: "molecule" })).toBe(false);
    expect(await wiring.plot({ kind: "plot" })).toBe(false);
    expect(mounted).toBe(0);
    expect(stage.children.length).toBe(0);
  });

  test("coefficients can be read from an expression string", () => {
    expect(plotCoefficients({ expression: "y = x^2 - 4" })).toEqual({ a: 1, b: 0, c: -4 });
    expect(plotCoefficients({ expression: "2x^2+3x-1" })).toEqual({ a: 2, b: 3, c: -1 });
    expect(plotCoefficients({ expression: "-x^2+5" })).toEqual({ a: -1, b: 0, c: 5 });
    expect(plotCoefficients({ expression: "3x-2" })).toBeNull();
  });

  test("the style sheet keeps the host in the visual layer under the orb", () => {
    const css = readFileSync("src/style.css", "utf8");
    const rule = css.slice(css.indexOf(".jsxgraph-host{"));
    expect(rule).toContain("height:220px");
    expect(rule).toContain("z-index:0");
    expect(rule).toContain("pointer-events:auto");
  });
});
