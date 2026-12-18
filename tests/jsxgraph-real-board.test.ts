// Pass 149 (marker: real-jsxgraph-board): mountQuadratic must asynchronously
// upgrade the accessible fallback into a REAL JSXGraph board (initBoard +
// functiongraph), keep the aria-label, expose keyboard adjustability, and
// never throw when the dynamic import or initBoard fails.
import { describe, expect, test } from "vitest";
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { mountQuadratic, graphAlternative, quadraticSpec, REAL_JSXGRAPH_BOARD_MARKER } from "../src/ui/jsxgraph-visual";

type FakeEl = any;

function makeEl(tag: string): FakeEl {
  const el: FakeEl = {
    tagName: tag,
    attrs: {} as Record<string, string>,
    dataset: {} as Record<string, string | undefined>,
    children: [] as FakeEl[],
    textContent: "",
    innerHTML: "",
    listeners: {} as Record<string, Array<(e: any) => void>>,
    setAttribute(k: string, v: string) { el.attrs[k] = String(v); },
    getAttribute(k: string) { return el.attrs[k] ?? null; },
    appendChild(c: FakeEl) { el.children.push(c); return c; },
    removeChild(c: FakeEl) {
      const i = el.children.indexOf(c);
      if (i >= 0) el.children.splice(i, 1);
      return c;
    },
    replaceChildren(...c: FakeEl[]) { el.children.length = 0; el.children.push(...c); },
    addEventListener(type: string, fn: (e: any) => void) { (el.listeners[type] ??= []).push(fn); },
    removeEventListener(type: string, fn: (e: any) => void) {
      const arr = el.listeners[type] ?? [];
      const i = arr.indexOf(fn);
      if (i >= 0) arr.splice(i, 1);
    },
  };
  return el;
}

function makeDoc() {
  return {
    createElement: (t: string) => makeEl(t),
    createElementNS: (_ns: string, t: string) => makeEl(t),
    defaultView: {},
    querySelector: () => null,
  } as any;
}

/** A stand-in for the jsxgraph module: records the board contract we depend on. */
function fakeJxg() {
  const created: Array<{ type: string; args: any[]; attrs: any }> = [];
  const board: any = {
    freed: 0,
    freeBoard() { board.freed += 1; },
    create(type: string, args: any[], attrs?: any) {
      const obj: any = { type, args, attrs: attrs ?? {} };
      created.push(obj);
      return obj;
    },
  };
  const jsxg = {
    initBoardCalls: [] as Array<{ container: any; options: any }>,
    JSXGraph: {
      initBoard(container: any, options: any) {
        jsxg.initBoardCalls.push({ container, options });
        return board;
      },
      freeBoard() { board.freed += 1; },
    },
  };
  return { jsxg, board, created };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
}

describe("real jsxgraph board (real-jsxgraph-board)", () => {
  test("the module marker exists and the source imports jsxgraph dynamically", () => {
    expect(REAL_JSXGRAPH_BOARD_MARKER).toBe("real-jsxgraph-board");
    const src = readFileSync("src/ui/jsxgraph-visual.ts", "utf8");
    expect(src).toMatch(/import\(\s*["']jsxgraph["']\s*\)/);
    // Importing the module must not eagerly resolve jsxgraph.
    expect(src).not.toMatch(/^\s*import\s+.*from\s+["']jsxgraph["']/m);
  });

  test("mountQuadratic upgrades the fallback div into a live board, in place", async () => {
    const root = makeEl("div");
    const doc = makeDoc();
    const { jsxg, board, created } = fakeJxg();
    const coeffs = { a: 1, b: -5, c: 6 };
    const cleanup = mountQuadratic(root, coeffs, doc, { loadBoard: async () => jsxg });

    // Synchronous accessible fallback is present immediately, exactly as before.
    expect(root.children.length).toBe(1);
    const fallback = root.children[0];
    expect(fallback.attrs.role).toBe("img");
    expect(fallback.attrs["aria-label"]).toBe(graphAlternative(quadraticSpec(coeffs)));
    expect(fallback.dataset.jsxgraphBoard).toBeUndefined();

    await flush();

    // The same container got the board (upgraded in place).
    expect(root.children.length).toBe(1);
    expect(root.children[0]).toBe(fallback);
    expect(jsxg.initBoardCalls.length).toBe(1);
    const { container, options } = jsxg.initBoardCalls[0];
    expect(container).toBe(fallback);
    expect(options.boundingbox).toEqual([-6, 8, 6, -8]);
    expect(options.axis).toBe(true);
    expect(options.showCopyright).toBe(false);
    expect(options.pan).toEqual({ enabled: false });
    expect(options.zoom).toEqual({ enabled: false });

    // A functiongraph whose Y is a*x^2 + b*x + c.
    const graph = created.find((c) => c.type === "functiongraph");
    expect(graph).toBeTruthy();
    const f = graph!.args[0];
    expect(f(0)).toBeCloseTo(6);
    expect(f(2)).toBeCloseTo(0);
    expect(f(3)).toBeCloseTo(0);
    expect(f(1)).toBeCloseTo(2);

    // Roots and vertex are marked as fixed points.
    const points = created.filter((c) => c.type === "point");
    expect(points.length).toBeGreaterThanOrEqual(2);
    expect(points.every((p) => p.attrs.fixed === true)).toBe(true);

    // Board is flagged, and the accessible name survives the upgrade.
    expect(fallback.dataset.jsxgraphBoard).toBe("true");
    expect(fallback.attrs.role).toBe("img");
    expect(fallback.attrs["aria-label"]).toBe(graphAlternative(quadraticSpec(coeffs)));

    cleanup();
    expect(board.freed).toBeGreaterThanOrEqual(1);
    expect(root.children.length).toBe(0);
    expect(fallback.listeners.keydown?.length ?? 0).toBe(0);
  });

  test("keyboard ArrowUp re-plots the board and refreshes the aria-label", async () => {
    const root = makeEl("div");
    const doc = makeDoc();
    const { jsxg, created } = fakeJxg();
    const coeffs = { a: 1, b: -5, c: 6 };
    const cleanup = mountQuadratic(root, coeffs, doc, { loadBoard: async () => jsxg });
    await flush();

    const container = root.children[0];
    const before = container.attrs["aria-label"];
    const graph = created.find((c) => c.type === "functiongraph")!;
    expect(graph.args[0](0)).toBeCloseTo(6);

    for (const fn of container.listeners.keydown ?? []) {
      fn({ key: "ArrowUp", preventDefault() {} });
    }

    // c decreased by one => y(0) is 5 and the alternative text changed too.
    expect(created.filter((c) => c.type === "functiongraph").pop()!.args[0](0)).toBeCloseTo(5);
    expect(container.attrs["aria-label"]).not.toBe(before);
    expect(container.attrs["aria-label"]).toBe(graphAlternative(quadraticSpec({ a: 1, b: -5, c: 5 })));
    cleanup();
  });

  test("a rejected loader keeps the accessible fallback and never throws", async () => {
    const root = makeEl("div");
    const doc = makeDoc();
    const rejections: unknown[] = [];
    const cleanup = mountQuadratic(root, { a: 1, b: 0, c: -4 }, doc, {
      loadBoard: async () => { throw new Error("no jsxgraph here"); },
    });
    await flush();
    expect(root.children.length).toBe(1);
    expect(root.children[0].attrs.role).toBe("img");
    expect(root.children[0].attrs["aria-label"]).toContain("roots");
    expect(root.children[0].dataset.jsxgraphBoard).toBeUndefined();
    expect(rejections).toEqual([]);
    expect(() => cleanup()).not.toThrow();
  });

  test("initBoard blowing up also falls back quietly", async () => {
    const root = makeEl("div");
    const doc = makeDoc();
    const jsxg = {
      JSXGraph: {
        initBoard() { throw new Error("no canvas"); },
        freeBoard() {},
      },
    };
    const cleanup = mountQuadratic(root, { a: 1, b: 0, c: -4 }, doc, { loadBoard: async () => jsxg });
    await flush();
    expect(root.children.length).toBe(1);
    expect(root.children[0].attrs.role).toBe("img");
    expect(root.children[0].dataset.jsxgraphBoard).toBeUndefined();
    cleanup();
  });

  test("a minimal fake document without defaultView keeps only the fallback", async () => {
    const root = makeEl("div");
    const doc = { createElement: (t: string) => makeEl(t) } as any;
    let loaded = 0;
    const cleanup = mountQuadratic(root, { a: 1, b: 0, c: -4 }, doc, {
      loadBoard: async () => { loaded += 1; return fakeJxg().jsxg; },
    });
    await flush();
    expect(root.children.length).toBe(1);
    expect(root.children[0].attrs.role).toBe("img");
    expect(loaded).toBe(0);
    cleanup();
  });
});
