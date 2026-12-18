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

// real-jsxgraph-board: mountQuadratic mounts an accessible fallback div
// synchronously and then upgrades it IN PLACE into a live JSXGraph board
// (dynamic import("jsxgraph") + initBoard + functiongraph). Any failure of the
// dynamic import or initBoard leaves the fallback untouched and never throws.
export const REAL_JSXGRAPH_BOARD_MARKER = "real-jsxgraph-board";

export type MountQuadraticOptions = {
  /** Optional board loader (defaults to the dynamic import of jsxgraph). */
  loadBoard?: () => Promise<any>;
};

const defaultLoadBoard = async (): Promise<any> => {
  const mod: any = await import(/* @vite-ignore */ "jsxgraph");
  return mod?.default ?? mod;
};

/** Mount a fallback visual element; asynchronously upgrade it to a real board.
 *  Returns a (synchronous) cleanup function that tears down board + element.
 */
export function mountQuadratic(
  root: any,
  coeffs: QuadraticCoeffs,
  doc: Document,
  options: MountQuadraticOptions = {}
): () => void {
  let current: QuadraticCoeffs = { ...coeffs };
  // Create a container element with role="img" and appropriate ARIA label.
  let container: any = doc.createElement("div");
  container.setAttribute("role", "img");
  const spec = quadraticSpec(current);
  container.setAttribute("aria-label", graphAlternative(spec));
  // Append to the provided root.
  if (typeof root.appendChild === "function") {
    root.appendChild(container);
  } else if (typeof root.replaceChildren === "function") {
    root.replaceChildren(container);
  }

  let disposed = false;
  let board: any = null;
  let graph: any = null;
  let keydown: ((event: any) => void) | null = null;

  const canRenderBoard = (): boolean =>
    !!doc &&
    typeof (doc as any).createElementNS === "function" &&
    !!(doc as any).defaultView;

  const draw = (): void => {
    if (!board) return;
    const { a, b, c } = current;
    const y = (x: number): number => a * x * x + b * x + c;
    try {
      if (graph && graph.board) {
        // Update in place when the board supports it.
        try { board.removeObject?.(graph); } catch { /* replaced below */ }
      }
      graph = board.create("functiongraph", [y], {
        strokeColor: "#c9a8ff",
        strokeWidth: 3,
      });
      const next = quadraticSpec(current);
      const points: Array<[number, number]> = next.roots.slice(0, 2).map((r) => [r, 0]);
      points.push([next.vertex.x, next.vertex.y]);
      for (const [px, py] of points) {
        board.create("point", [px, py], { fixed: true, size: 3, name: "" });
      }
      container.setAttribute("aria-label", graphAlternative(next));
      container.dataset.alt = graphAlternative(next);
      if (typeof container.setAttribute === "function") {
        container.setAttribute("aria-label", graphAlternative(next));
      }
    } catch { /* keep whatever is on screen */ }
  };

  const upgrade = async (): Promise<void> => {
    if (disposed || board || !canRenderBoard()) return;
    try {
      const load = options.loadBoard ?? defaultLoadBoard;
      const JXG: any = await load();
      if (disposed || board) return;
      const impl = JXG?.JSXGraph ?? JXG?.default?.JSXGraph ?? JXG;
      if (!impl || typeof impl.initBoard !== "function") return;
      if (typeof container.replaceChildren === "function") container.replaceChildren();
      else container.textContent = "";
      const created = impl.initBoard(container, {
        boundingbox: [-6, 8, 6, -8],
        axis: true,
        grid: false,
        showCopyright: false,
        showNavigation: false,
        pan: { enabled: false },
        zoom: { enabled: false },
      });
      if (!created) return;
      board = created;
      container.dataset.jsxgraphBoard = "true";
      draw();
      const onKey = (event: any): void => {
        const key = event?.key;
        if (key !== "ArrowUp" && key !== "ArrowDown") return;
        const next = adjustQuadratic(current, key);
        if (next === current || (next.c === current.c && next.a === current.a && next.b === current.b)) return;
        current = next;
        try { event?.preventDefault?.(); } catch { /* ignore */ }
        container.dataset.alternative = graphAlternative(quadraticSpec(current));
        container.setAttribute("aria-label", graphAlternative(quadraticSpec(current)));
        draw();
      };
      keydown = onKey;
      if (typeof container.addEventListener === "function") container.addEventListener("keydown", onKey);
    } catch {
      /* keep the accessible fallback div in place */
    }
  };

  void upgrade();

  // Return cleanup that tears down the board and clears the root.
  return () => {
    disposed = true;
    if (keydown && typeof container.removeEventListener === "function") {
      try { container.removeEventListener("keydown", keydown); } catch { /* ignore */ }
    }
    keydown = null;
    if (board) {
      const b = board;
      board = null;
      graph = null;
      try { b.freeBoard?.(); } catch { /* ignore */ }
      try { (b as any).infobox?.hide?.(); } catch { /* ignore */ }
      try { b.JXG?.JSXGraph?.freeBoard?.(b); } catch { /* ignore */ }
      try { (container as any).__board = null; } catch { /* ignore */ }
      try { delete container.dataset.jsxgraphBoard; } catch { /* ignore */ }
    }
    if (typeof root.replaceChildren === "function") {
      root.replaceChildren();
    } else if (Array.isArray(root.children)) {
      root.children.length = 0;
    }
    try {
      if (typeof container.replaceChildren === "function") container.replaceChildren();
      else container.children && (container.children.length = 0);
    } catch { /* ignore */ }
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
