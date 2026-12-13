import type { StaveTree } from "../core/types";
import { coordinateSpeech } from "../core/sonify";

/** Quadratic demo view model. Pure and DOM-free so it can be unit tested. */

export type QuadraticCoefficients = { a: number; b: number; c: number };
export type GraphPoint = { x: number; y: number };

export type CoordinateRow = {
  label: string;
  x: number;
  y: number;
  /** Spoken form used by the accessible table. */
  speech: string;
};

export const QUADRATIC_DEMO = {
  coefficients: { a: 1, b: -5, c: 6 } as QuadraticCoefficients,
  roots: [2, 3] as [number, number],
  vertex: { x: 2.5, y: -0.25 },
  yIntercept: { x: 0, y: 6 },
};

export function evaluateQuadratic(coeffs: QuadraticCoefficients, x: number): number {
  return coeffs.a * x * x + coeffs.b * x + coeffs.c;
}

/** Vertex from -b/2a and the evaluated turning value. No rounding. */
export function vertexOf(coeffs: QuadraticCoefficients): GraphPoint {
  if (coeffs.a === 0) return { x: 0, y: coeffs.c };
  const x = -coeffs.b / (2 * coeffs.a);
  return { x, y: evaluateQuadratic(coeffs, x) };
}

/** Exact coordinate table: roots when real, vertex, y intercept. */
export function coordinateRows(
  coeffs: QuadraticCoefficients = QUADRATIC_DEMO.coefficients,
): CoordinateRow[] {
  const rows: CoordinateRow[] = [];
  const discriminant = coeffs.b * coeffs.b - 4 * coeffs.a * coeffs.c;
  if (coeffs.a !== 0 && discriminant >= 0) {
    const root = Math.sqrt(discriminant);
    const first = (-coeffs.b - root) / (2 * coeffs.a);
    const second = (-coeffs.b + root) / (2 * coeffs.a);
    // Dividing by 2a flips the order when a is negative, so sort on x before
    // naming. Otherwise a downward parabola labels its larger root "Left root",
    // and the exact table, the S readout and the named-point order all send a
    // blind author to the wrong side of the vertex.
    const left = Math.min(first, second);
    const right = Math.max(first, second);
    // A root is on the x-axis by definition; do not let float noise in the
    // evaluated value (e.g. 1e-16) turn it into a quadrant point.
    rows.push(...labeled("Left root", left, 0));
    rows.push(...labeled("Vertex", vertexOf(coeffs).x, vertexOf(coeffs).y));
    rows.push(...labeled("Right root", right, 0));
  } else {
    rows.push(...labeled("Vertex", vertexOf(coeffs).x, vertexOf(coeffs).y));
  }
  rows.push(...labeled("Y intercept", 0, coeffs.c));
  return rows;
}

/**
 * F003-1: where an exact point sits relative to the axes. Blind users get a
 * spatial name in addition to the two numbers, without inferring a quadrant
 * from signs. A point on an axis has no quadrant; it gets a side instead, so
 * "on the x-axis, right of the origin" is never called "quadrant IV".
 */
export type GraphRegion = {
  /** 1-4 away from both axes, null when the point lies on an axis. */
  quadrant: 1 | 2 | 3 | 4 | null;
  /** Read-out wording, e.g. "quadrant IV" or "at the origin". */
  label: string;
};

const QUADRANT_WORDS = ["I", "II", "III", "IV"] as const;

export function graphRegion(point: GraphPoint): GraphRegion {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    return { quadrant: null, label: "position unavailable" };
  }
  if (point.x === 0 && point.y === 0) {
    return { quadrant: null, label: "at the origin" };
  }
  if (point.y === 0) {
    return {
      quadrant: null,
      label: `on the x-axis, ${point.x > 0 ? "right" : "left"} of the origin`,
    };
  }
  if (point.x === 0) {
    return {
      quadrant: null,
      label: `on the y-axis, ${point.y > 0 ? "above" : "below"} the origin`,
    };
  }
  const quadrant = point.x > 0 ? (point.y > 0 ? 1 : 4) : point.y > 0 ? 2 : 3;
  return { quadrant, label: `quadrant ${QUADRANT_WORDS[quadrant - 1]}` };
}

/** Exact coordinates first, then the axis-relative location. */
export function graphPointSpeech(point: GraphPoint): string {
  return `${coordinateSpeech(point)}, ${graphRegion(point).label}`;
}

function labeled(label: string, x: number, y: number): CoordinateRow[] {
  return [{ label, x, y, speech: `${label}: x equals ${x}, y equals ${y}` }];
}

/**
 * Sample-grid coordinates are decimal labels, not measurements. The lerp
 * accumulates binary noise (a step of 0.15 gives 2.6500000000000004), which a
 * screen reader then reads digit by digit. Twelve significant digits keeps
 * every decimal an author can see and removes only that artifact; `y` is
 * evaluated at the cleaned `x`, so the spoken pair can never disagree.
 */
export function gridValue(value: number): number {
  return Number.isFinite(value) ? Number(value.toPrecision(12)) : value;
}

/** Evenly spaced samples, inclusive of both bounds. */
export function sampleQuadratic(
  coeffs: QuadraticCoefficients,
  range: { xMin: number; xMax: number; count: number },
): GraphPoint[] {
  const count = Math.max(2, Math.floor(range.count));
  const points: GraphPoint[] = [];
  for (let index = 0; index < count; index += 1) {
    const t = index / (count - 1);
    const x = gridValue(range.xMin + (range.xMax - range.xMin) * t);
    points.push({ x, y: gridValue(evaluateQuadratic(coeffs, x)) });
  }
  return points;
}

/** Padded viewBox path. Flat ranges map to the centre instead of dividing by zero. */
export function graphPath(
  points: GraphPoint[],
  options: { width?: number; height?: number; padding?: number } = {},
): string {
  const width = options.width ?? 600;
  const height = options.height ?? 360;
  const padding = options.padding ?? 24;
  if (points.length === 0) return "M 0 0";
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  const innerWidth = Math.max(1, width - padding * 2);
  const innerHeight = Math.max(1, height - padding * 2);
  const toX = (x: number): number =>
    padding + (xMax === xMin ? innerWidth / 2 : ((x - xMin) / (xMax - xMin)) * innerWidth);
  const toY = (y: number): number =>
    padding + (yMax === yMin ? innerHeight / 2 : ((yMax - y) / (yMax - yMin)) * innerHeight);
  return points
    .map((point, index) => {
      const sx = round2(toX(point.x));
      const sy = round2(toY(point.y));
      return index === 0 ? `M ${sx} ${sy}` : `L ${sx} ${sy}`;
    })
    .join(" ");
}

function round2(value: number): number {
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
}

/**
 * True when the document has no expression yet (a bare root row). An empty
 * document must not borrow the demo coefficients: the graph, the spoken
 * points and the exact table would describe a curve the author never wrote.
 */
export function isBlankEquation(tree: StaveTree): boolean {
  const root = tree.nodes[tree.root];
  return !root || root.children.length === 0;
}

/**
 * Reads coefficients from the shared tree instead of a duplicated constant.
 * Recognises `x`, `5x`, numeric constants, an optional Sup exponent, and the
 * `+`/`-` operator that precedes a term. Returns null when the document holds
 * no readable quadratic, so callers can say "this is the demo" instead of
 * describing the published curve as the author's own.
 */
export function readAuthoredQuadratic(tree: StaveTree): QuadraticCoefficients | null {
  const coeffs: QuadraticCoefficients = { a: 0, b: 0, c: 0 };
  const node = (id: string) => tree.nodes[id];
  const root = node(tree.root);
  if (!root) return null;

  // Left-hand side is the first row child before the `=` operator.
  const eqChild = root.children
    .map(node)
    .find((child) => child?.kind === "Op" && child.value === "=");
  const lhs = root.children.map(node).find((child) => child?.kind === "Row");
  if (!eqChild || !lhs) return null;

  let sign = 1;
  for (const childId of lhs.children) {
    const child = node(childId);
    if (!child) continue;
    if (child.kind === "Op" && (child.value === "+" || child.value === "-")) {
      sign = child.value === "-" ? -1 : 1;
      continue;
    }
    if (child.kind !== "Term") continue;
    const raw = (child.value ?? "").replace(/\s+/g, "");
    const exponentNode = child.children.map(node).find((grandchild) => grandchild?.kind === "Sup");
    const exponent = exponentNode?.value ? Number(exponentNode.value) : 1;
    if (raw.includes("x")) {
      const coefficientText = raw.replace("x", "");
      let coefficient =
        coefficientText === "" || coefficientText === "+" ? 1 : Number(coefficientText);
      // A nested fraction multiplies this literal factor on the term.
      // Read the actual fraction nodes, not fixed ids or a second coefficient.
      for (const factor of child.children.map(node)) {
        if (factor?.kind !== "Frac") continue;
        const [top, bottom] = factor.children.map(node);
        if (factor.children.length !== 2 || !top?.value?.trim() || !bottom?.value?.trim() ||
            top.children.length || bottom.children.length) return null;
        const n = Number(top.value);
        const d = Number(bottom.value);
        if (!Number.isFinite(n) || !Number.isFinite(d) || d === 0) return null;
        coefficient *= n / d;
      }
      if (!Number.isFinite(coefficient)) continue;
      if (exponent === 2) coeffs.a += sign * coefficient;
      else if (exponent === 1) coeffs.b += sign * coefficient;
    } else {
      const constant = Number(raw);
      if (Number.isFinite(constant)) coeffs.c += sign * constant;
    }
    sign = 1;
  }
  if (coeffs.a === 0) return null;
  return coeffs;
}

/**
 * Coefficients for the panel. Keeps the long-standing demo fallback for
 * documents that are not quadratics; use readAuthoredQuadratic when the UI
 * must distinguish the demo curve from the author's equation.
 */
export function readQuadraticFromTree(tree: StaveTree): QuadraticCoefficients {
  return readAuthoredQuadratic(tree) ?? { ...QUADRATIC_DEMO.coefficients };
}

/**
 * F900-1: the sweep samples a fixed grid, so exact roots such as x = 2 fall
 * between samples (nearest 2.05). This index is only the visual slider
 * position; spoken and read values stay exact.
 */
export function nearestSampleIndex(points: GraphPoint[], x: number): number {
  if (points.length === 0) return -1;
  let best = 0;
  for (let index = 1; index < points.length; index += 1) {
    if (Math.abs(points[index].x - x) < Math.abs(points[best].x - x)) best = index;
  }
  return best;
}

/**
 * Pass 125: pointer picking on the plotted curve. A pointer lands between
 * samples, so the nearest sample index sets the slider position; a pointer
 * within half a sample of an exact named point parks on that point instead, so
 * pointing at a root keeps its written value (2, not 2.05) and the exact table
 * and the spoken value cannot disagree.
 */
export function pickGraphSample(
  points: GraphPoint[],
  rows: CoordinateRow[],
  x: number,
): { index: number; row: CoordinateRow | null } {
  const step = points.length > 1 ? Math.abs(points[1].x - points[0].x) : 0;
  const row = rows.find((entry) => Math.abs(entry.x - x) <= step / 2) ?? null;
  return { index: nearestSampleIndex(points, row ? row.x : x), row };
}

export type NamedPointStep = {
  row: CoordinateRow;
  /** Zero-based position in the coordinate-table order. */
  index: number;
  count: number;
  /** True when the requested direction ran past the first or last named point. */
  atEdge: boolean;
};

/**
 * Next or previous exact named point, in coordinate-table order so that
 * "named point 2 of 4" matches row 2 of the exact table. Never wraps: at the
 * ends it reports the edge instead of trapping a keyboard user in a cycle.
 * With no current point the step starts at the near edge.
 */
/**
 * Pass 161: the named point a coordinate-table row may trace, or null when the
 * row is not a named point on the plotted curve.
 *
 * The exact-coordinates table is shared with the piecewise example, whose rows
 * are branch values, not landmarks: tracing one of those would park the marker
 * on a different value while announcing the row, so the lookup is what decides
 * whether the action is offered at all. Labels are the key, so `coordinateRows`
 * must keep them unique (pinned in the regression test).
 */
export function traceTarget(rows: CoordinateRow[], label: string): CoordinateRow | null {
  return rows.find((row) => row.label === label) ?? null;
}

export function stepNamedPoint(
  rows: CoordinateRow[],
  currentLabel: string | null,
  direction: 1 | -1,
): NamedPointStep | null {
  if (rows.length === 0) return null;
  const current = currentLabel ? rows.findIndex((row) => row.label === currentLabel) : -1;
  if (current < 0) {
    const index = direction === 1 ? 0 : rows.length - 1;
    return { row: rows[index], index, count: rows.length, atEdge: false };
  }
  const next = current + direction;
  if (next < 0 || next >= rows.length) {
    return { row: rows[current], index: current, count: rows.length, atEdge: true };
  }
  return { row: rows[next], index: next, count: rows.length, atEdge: false };
}
