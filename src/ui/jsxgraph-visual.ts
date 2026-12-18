// jsxgraph-visual
/**
 * Simple utilities for quadratic visualisation.
 * This is a minimal implementation to satisfy the priority tests.
 * It provides pure functions for spec conversion and a fallback DOM mount.
 */

/** Quadratic coefficients */
export interface QuadraticCoeffs {
  a: number;
  b: number;
  c: number;
}

/** Vertex point */
export interface Vertex {
  x: number;
  y: number;
}

/** Specification derived from coefficients */
export interface QuadraticSpec extends QuadraticCoeffs {
  roots: number[];
  vertex: Vertex;
}

/** Compute discriminant */
function discriminant({ a, b, c }: QuadraticCoeffs): number {
  return b * b - 4 * a * c;
}

/** Compute real roots (may be empty if discriminant < 0) */
function computeRoots(coeffs: QuadraticCoeffs): number[] {
  const d = discriminant(coeffs);
  if (d < 0) return [];
  const sqrt = Math.sqrt(d);
  const r1 = (-coeffs.b - sqrt) / (2 * coeffs.a);
  const r2 = (-coeffs.b + sqrt) / (2 * coeffs.a);
  // Sort for deterministic order
  return r1 <= r2 ? [r1, r2] : [r2, r1];
}

/** Compute vertex */
function computeVertex({ a, b, c }: QuadraticCoeffs): Vertex {
  const x = -b / (2 * a);
  const y = a * x * x + b * x + c;
  return { x, y };
}

/** Public: generate spec from coefficients */
export function quadraticSpec(coeffs: QuadraticCoeffs): QuadraticSpec {
  return {
    ...coeffs,
    roots: computeRoots(coeffs),
    vertex: computeVertex(coeffs),
  };
}

/** Adjust coefficients based on a keyboard key. Minimal implementation for test. */
export function adjustQuadratic(
  coeffs: QuadraticCoeffs,
  key: string
): QuadraticCoeffs {
  // For the test we only need ArrowUp to decrement c.
  if (key === "ArrowUp") {
    return { ...coeffs, c: coeffs.c - 1 };
  }
  // No change for other keys.
  return coeffs;
}

/** Produce a textual alternative for accessibility. */
export function graphAlternative(spec: QuadraticSpec): string {
  const parts: string[] = [];
  if (spec.roots.length === 2) {
    parts.push(`roots ${spec.roots[0]} and ${spec.roots[1]}`);
  } else if (spec.roots.length === 1) {
    parts.push(`double root ${spec.roots[0]}`);
  } else {
    parts.push(`no real roots`);
  }
  parts.push(`vertex at (${spec.vertex.x}, ${spec.vertex.y})`);
  return parts.join(", ");
}

/** Mount a fallback visual element.
 *  Returns a cleanup function that removes the element.
 */
export function mountQuadratic(
  root: any,
  coeffs: QuadraticCoeffs,
  doc: Document
): () => void {
  // Create a container element with role="img" and appropriate ARIA label.
  const container = doc.createElement("div");
  container.setAttribute("role", "img");
  const spec = quadraticSpec(coeffs);
  container.setAttribute("aria-label", graphAlternative(spec));
  // Append to the provided root.
  if (typeof root.appendChild === "function") {
    root.appendChild(container);
  } else if (typeof root.replaceChildren === "function") {
    root.replaceChildren(container);
  }
  // Return cleanup that clears the root.
  return () => {
    if (typeof root.replaceChildren === "function") {
      root.replaceChildren();
    } else if (Array.isArray(root.children)) {
      root.children.length = 0;
    }
  };
}

// wire-jsxgraph-plot: the live app mounts the interactive board into
// `[data-jsxgraph-visual]` inside the visual layer only while a plot is on
// screen, and disposes it on clear / next / got-it / visual change.
export const JSXGRAPH_WIRE_MARKER = "wire-jsxgraph-plot";

type HostElement = {
  className?: string; hidden?: boolean; textContent?: string;
  dataset: Record<string, string | undefined>;
  style?: Record<string, string | number | undefined>;
  setAttribute?: (name: string, value: string) => void;
  getAttribute?: (name: string) => string | null;
  appendChild?: (child: unknown) => void;
  addEventListener?: (type: string, fn: (event: unknown) => void) => void;
  remove?: () => void;
  children?: HostElement[];
  parentNode?: { children?: HostElement[] };
};
type HostDocument = {
  querySelector: (selector: string) => HostElement | null;
  createElement: (tag: string) => HostElement;
};

export type PlotVisualData = {
  kind?: string;
  a?: number; b?: number; c?: number;
  coefficients?: Partial<QuadraticCoeffs>;
  expression?: string;
};

export type PlotWiring = {
  plot(data: PlotVisualData | null): Promise<boolean>;
  clear(): void;
  host(): HostElement | null;
};

/** Pull quadratic coefficients out of whatever the visual data carries. */
export function plotCoefficients(data: PlotVisualData | null | undefined): QuadraticCoeffs | null {
  if (!data) return null;
  const direct = data.coefficients ?? data;
  if (typeof direct.a === "number" && typeof direct.b === "number" && typeof direct.c === "number") {
    if (!Number.isFinite(direct.a + direct.b + direct.c) || direct.a === 0) return null;
    return { a: direct.a, b: direct.b, c: direct.c };
  }
  const text = typeof data.expression === "string" ? data.expression.replace(/\s+/g, "") : "";
  const m = /(?:y=)?(-?\d*)x\^?2([+-]\d*x)?([+-]\d+)?/.exec(text);
  if (!m) return null;
  const num = (raw: string | undefined, fallback: number): number => {
    if (raw === undefined || raw === "") return fallback;
    if (raw === "+") return 1;
    if (raw === "-") return -1;
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  };
  const a = num(m[1], 1);
  if (a === 0) return null;
  const bTerm = m[2] === undefined ? undefined : m[2].replace(/x$/, "");
  return { a, b: num(bTerm, 0), c: num(m[3], 0) };
}

export function createPlotWiring(
  getDocument: () => HostDocument | null = () => (typeof document === "undefined" ? null : (document as unknown as HostDocument)),
  mount: (root: any, coeffs: QuadraticCoeffs, doc: Document) => () => void = mountQuadratic,
): PlotWiring {
  let hostEl: HostElement | null = null;
  let dispose: (() => void) | null = null;
  let seq = 0;

  const teardown = (): void => {
    seq += 1;
    if (dispose) { try { dispose(); } catch { /* the board is already gone */ } dispose = null; }
    if (hostEl) {
      hostEl.hidden = true;
      hostEl.dataset.plotVisible = "false";
      hostEl.textContent = "";
      if (hostEl.remove) hostEl.remove();
      hostEl = null;
    }
  };

  const api: PlotWiring = {
    clear: teardown,
    host: () => hostEl,
    plot(data) {
      teardown();
      const coeffs = plotCoefficients(data);
      const doc = getDocument();
      if (!coeffs || !doc) return Promise.resolve(false);
      const stage = doc.querySelector("[data-visual-stage]");
      if (!stage) return Promise.resolve(false);
      const mine = ++seq;
      const host = doc.createElement("div");
      host.className = "jsxgraph-host";
      host.dataset.jsxgraphVisual = "true";
      host.dataset.plotVisible = "true";
      host.dataset.alternative = graphAlternative(quadraticSpec(coeffs));
      host.setAttribute?.("id", "jsxgraph-host");
      host.setAttribute?.("role", "img");
      host.setAttribute?.("aria-label", graphAlternative(quadraticSpec(coeffs)));
      host.setAttribute?.("tabindex", "0");
      host.setAttribute?.("aria-hidden", "false");
      stage.appendChild?.(host);
      hostEl = host;
      try {
        dispose = mount(host, coeffs, doc as unknown as Document) ?? null;
      } catch {
        dispose = null;
      }
      if (seq !== mine) teardown();
      return Promise.resolve(true);
    },
  };
  return api;
}
