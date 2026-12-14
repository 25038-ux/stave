import type { Node, NodeKind, PackId, StaveTree } from "../core/types";
import type { AnnouncementMode, Register } from "../core/speech";
import { HAPTIC_PATTERNS } from "../core/haptic";
import type { HapticClass } from "../core/haptic";
import {
  QUADRATIC_DEMO,
  coordinateRows,
  readAuthoredQuadratic,
  sampleQuadratic,
} from "./graph";
import type { CoordinateRow, GraphPoint, QuadraticCoefficients } from "./graph";
import { nodeLabel } from "./describe";
import { getDepth } from "../core/tree";
import type { MirrorMessage } from "./state";

/**
 * DOM-free view model for the Surface. Everything here is deterministic data
 * that the DOM layer renders; it is unit tested without a browser so the
 * interface copy, exact coordinates and projection cannot silently drift.
 */

export type Option<T extends string> = { value: T; label: string; hint: string };

export const PACK_OPTIONS: Option<PackId>[] = [
  {
    value: "algebra",
    label: "Algebra",
    hint: "Terms, operators, fractions, exponents and roots.",
  },
  {
    value: "chem",
    label: "Chemistry",
    hint: "Elements, reaction arrows, charges and phase states.",
  },
  {
    value: "mech",
    label: "Mechanics",
    hint: "Vectors, units and force quantities.",
  },
];

export const REGISTER_OPTIONS: Option<Register>[] = [
  { value: "terse", label: "Terse", hint: "Short structural words at the fastest rate (V cycles registers)." },
  { value: "standard", label: "Standard", hint: "ClearSpeak-derived default register (V cycles registers)." },
  { value: "verbose", label: "Verbose", hint: "Full structural phrases for learning the tree (V cycles registers)." },
];

export const SPEECH_MODE_OPTIONS: Option<AnnouncementMode>[] = [
  {
    value: "instrument",
    label: "Instrument voice",
    hint: "STAVE speaks every move through the browser voice. One channel owns speech.",
  },
  {
    value: "screen-reader",
    label: "Screen reader",
    hint: "Announcements go to a polite live region; STAVE speech stays silent to avoid echo.",
  },
  {
    value: "off",
    label: "Silent",
    hint: "No spoken announcements. Visual status and haptics remain.",
  },
];

export const INSERTABLE_KINDS: { value: NodeKind; label: string }[] = [
  { value: "Term", label: "Term" },
  { value: "Op", label: "Operator" },
  { value: "Group", label: "Group" },
  { value: "Frac", label: "Fraction" },
  { value: "Sup", label: "Superscript" },
  { value: "Sub", label: "Subscript" },
  { value: "Root", label: "Root" },
  { value: "Func", label: "Function" },
  { value: "Delim", label: "Delimiter" },
  { value: "Unit", label: "Unit" },
  { value: "Vector", label: "Vector" },
  { value: "Greek", label: "Greek letter" },
  { value: "Charge", label: "Charge" },
  { value: "Arrow", label: "Arrow" },
  { value: "State", label: "State" },
  { value: "Row", label: "Row" },
];

/** Exact number text: no rounding, no negative zero, no NaN leaking to the DOM. */
export function formatExact(value: number): string {
  if (!Number.isFinite(value)) return "undefined";
  if (Object.is(value, -0)) return "0";
  return String(value);
}

/** True when `value` survives three-decimal rounding without a measurable loss. */
export function exactAt3(value: number): boolean {
  const rounded = Math.round(value * 1000) / 1000;
  return Math.abs(rounded - value) <= 1e-12 * Math.max(1, Math.abs(value));
}

/**
 * Pass 142: roots and vertices are not always short decimals. `1.2087121...`
 * is the correct root of x² − 7x + 6 = 0, but printing fifteen digits claims
 * precision no reader can use and no instrument measures. Integers and short
 * decimals stay byte-identical; anything else is rounded to three decimals
 * behind "about", which is the wording `summarizeQuadratic` already uses.
 */
export function speakValue(value: number): string {
  if (!Number.isFinite(value)) return "undefined";
  if (Object.is(value, -0)) return "0";
  if (Number.isInteger(value)) return String(value);
  if (exactAt3(value)) return String(Math.round(value * 1000) / 1000);
  return `about ${Math.round(value * 1000) / 1000}`;
}

/** Visible form of `speakValue`: "≈" flags a rounded value, exact values unchanged. */
export function showValue(value: number): string {
  const spoken = speakValue(value);
  return spoken.startsWith("about ") ? `≈${spoken.slice(6)}` : spoken;
}

export type CoordinateTableRow = {
  id: string;
  label: string;
  x: string;
  y: string;
  speech: string;
};

export function coordinateTable(
  coefficients: QuadraticCoefficients = QUADRATIC_DEMO.coefficients,
): CoordinateTableRow[] {
  return coordinateRows(coefficients).map((row: CoordinateRow, index: number) => ({
    id: `coordinate-${index + 1}`,
    label: row.label,
    x: showValue(row.x),
    y: showValue(row.y),
    speech: `${row.label}: x equals ${speakValue(row.x)}, y equals ${speakValue(row.y)}`,
  }));
}

/** Human-readable polynomial. ASCII minus keeps speech and copy predictable. */
export function formatQuadratic(coeffs: QuadraticCoefficients): string {
  const parts: string[] = [];
  if (coeffs.a !== 0) {
    const magnitude = Math.abs(coeffs.a);
    const body = magnitude === 1 ? "x²" : `${formatExact(magnitude)}x²`;
    parts.push(coeffs.a < 0 ? `-${body}` : body);
  }
  if (coeffs.b !== 0) {
    const magnitude = Math.abs(coeffs.b);
    const body = magnitude === 1 ? "x" : `${formatExact(magnitude)}x`;
    parts.push(`${coeffs.b < 0 ? "-" : "+"} ${body}`);
  }
  if (coeffs.c !== 0 || parts.length === 0) {
    const magnitude = formatExact(Math.abs(coeffs.c));
    parts.push(
      parts.length === 0
        ? coeffs.c < 0
          ? `-${magnitude}`
          : magnitude
        : `${coeffs.c < 0 ? "-" : "+"} ${magnitude}`,
    );
  }
  return `y = ${parts.join(" ")}`;
}

/** Demo curve as text, for the one-line provenance notice. */
export const GRAPH_DEMO_EXPRESSION = formatQuadratic(QUADRATIC_DEMO.coefficients);

/**
 * Pass 53: the panel only draws a quadratic. When the document is a reaction,
 * a mechanics row or any other unreadable expression, the demo curve stays on
 * screen but every graph readout prepends this sentence. A blind author must
 * never hear "y equals x squared..." and believe it describes their equation.
 */
export const GRAPH_FALLBACK_NOTICE = `This document is not a quadratic, so the graph shows the published demo ${GRAPH_DEMO_EXPRESSION}, not your equation.`;

/**
 * Pass 178: the exact-coordinate table is drawn with the demo's rows whenever
 * the document is not a quadratic, and the caption under the table says so. The
 * per-row buttons did not: on a mechanics document (`m = 2 kg`) "Speak row" on
 * the left root announced "Left root: x equals 2, y equals 0" with no mention of
 * the demo, while "Trace on graph" on the very same row (and the `]` step)
 * introduced that value with the notice. Same row, two different claims about
 * whose numbers these are. One pure join keeps them from diverging again: with
 * no notice the sentence is the row's alone, byte for byte, so quadratic
 * documents lose nothing.
 */
export function rowSpeech(notice: string, speech: string): string {
  return notice ? `${notice} ${speech}` : speech;
}

/**
 * Caption pair under the "Equation" heading: the "Reads as" line and the
 * eyebrow status. `buildGraphModel` deliberately falls back to the published
 * demo coefficients for a blank document, so its `expression` is the demo
 * string even when the editor holds nothing. A cleared document therefore
 * needs its own caption instead of inheriting "y = x² - 5x + 6 · Quadratic
 * demo", which would tell a reader their empty equation is the demo.
 */
export type EquationCaption = { summary: string; status: string };

export function equationCaption(input: {
  /** `graphModel.expression` for the current document. */
  expression: string;
  /** True when the document is a bare root row (nothing authored yet). */
  blank: boolean;
  /** True when the piecewise example, not the document, is on screen. */
  piecewise: boolean;
  /**
   * `graphModel.source`. Pass 172: `expression` is the *demo* string whenever
   * the author's document is not a readable quadratic, because the graph falls
   * back to the published curve. The caption sits under the Equation heading,
   * so repeating that string there told a reader their edited equation was
   * "y = x² - 5x + 6 · Quadratic demo" — measured on a real value edit
   * (exponent 2 -> 7) while the live region and W both said "... to the power
   * of 7". Optional and defaulting to "document" so blank, piecewise and
   * quadratic callers keep their pinned captions.
   */
  source?: "document" | "demo";
}): EquationCaption {
  if (input.piecewise) {
    return { summary: input.expression, status: "Piecewise example · sound withheld" };
  }
  if (input.blank) {
    return { summary: "nothing yet: the equation is empty", status: "Empty equation" };
  }
  if (input.source === "demo") {
    return {
      summary: `not a quadratic: the graph shows the demo ${input.expression}, not this equation`,
      status: "Not a quadratic · demo graph",
    };
  }
  return {
    summary: input.expression,
    status: input.expression === GRAPH_DEMO_EXPRESSION ? "Quadratic demo" : "Edited quadratic",
  };
}

export type Viewport = { xMin: number; xMax: number; yMin: number; yMax: number };

/**
 * Pass 125: the exact inverse of projectPoint's horizontal axis, so a pointer
 * on the plotted curve can be turned back into the data x under it. Out-of-plot
 * clicks clamp to the viewport edges; a click in the padding therefore names the
 * first or last visible x instead of a value the curve never shows.
 */
export function xAtPlotPixel(px: number, viewport: Viewport, size: Size): number {
  const padding = size.padding ?? 24;
  const innerWidth = Math.max(1, size.width - padding * 2);
  const spanX = viewport.xMax - viewport.xMin || 1;
  const raw = viewport.xMin + ((px - padding) / innerWidth) * spanX;
  if (!Number.isFinite(raw)) return viewport.xMin;
  return Math.min(viewport.xMax, Math.max(viewport.xMin, raw));
}

export type Size = { width: number; height: number; padding?: number };

/** Padded viewport; flat or empty data expands to a usable 2-unit box. */
export function viewportFor(points: GraphPoint[], padRatio = 0.08): Viewport {
  const finite = points.filter(
    (point) => Number.isFinite(point.x) && Number.isFinite(point.y),
  );
  if (finite.length === 0) return { xMin: -1, xMax: 1, yMin: -1, yMax: 1 };
  const xs = finite.map((point) => point.x);
  const ys = finite.map((point) => point.y);
  let xMin = Math.min(...xs);
  let xMax = Math.max(...xs);
  let yMin = Math.min(...ys);
  let yMax = Math.max(...ys);
  const padX = xMax === xMin ? 1 : (xMax - xMin) * padRatio;
  const padY = yMax === yMin ? 1 : (yMax - yMin) * padRatio;
  xMin -= padX;
  xMax += padX;
  yMin -= padY;
  yMax += padY;
  return { xMin, xMax, yMin, yMax };
}

/** Linear map from maths coordinates to SVG pixels (y axis inverted). */
export function projectPoint(point: GraphPoint, viewport: Viewport, size: Size): { x: number; y: number } {
  const padding = size.padding ?? 24;
  const innerWidth = Math.max(1, size.width - padding * 2);
  const innerHeight = Math.max(1, size.height - padding * 2);
  const spanX = viewport.xMax - viewport.xMin || 1;
  const spanY = viewport.yMax - viewport.yMin || 1;
  return {
    x: round2(padding + ((point.x - viewport.xMin) / spanX) * innerWidth),
    y: round2(size.height - padding - ((point.y - viewport.yMin) / spanY) * innerHeight),
  };
}

/** SVG path for a series drawn with the same viewport as the markers. */
export function seriesPath(points: GraphPoint[], viewport: Viewport, size: Size): string {
  return points
    .map((point, index) => {
      const projected = projectPoint(point, viewport, size);
      return `${index === 0 ? "M" : "L"} ${projected.x} ${projected.y}`;
    })
    .join(" ");
}

export type AxisPositions = {
  /** Pixel x of the vertical y-axis, or null when x = 0 is off-canvas. */
  verticalX: number | null;
  /** Pixel y of the horizontal x-axis, or null when y = 0 is off-canvas. */
  horizontalY: number | null;
};

export function axisPositions(viewport: Viewport, size: Size): AxisPositions {
  const padding = size.padding ?? 24;
  const zeroX = projectPoint({ x: 0, y: viewport.yMin }, viewport, size).x;
  const zeroY = projectPoint({ x: viewport.xMin, y: 0 }, viewport, size).y;
  return {
    verticalX: zeroX >= padding && zeroX <= size.width - padding ? zeroX : null,
    horizontalY: zeroY >= padding && zeroY <= size.height - padding ? zeroY : null,
  };
}

export type GraphModel = {
  coefficients: QuadraticCoefficients;
  /**
   * `document` when the coefficients were read from the author's tree;
   * `demo` when the panel is showing the published demo because the document
   * is not a quadratic. Every graph readout must state a `demo` source.
   */
  source: "document" | "demo";
  expression: string;
  points: GraphPoint[];
  coordinateRows: CoordinateRow[];
  viewport: Viewport;
  size: Size;
};

/**
 * Graph view model for the current tree. Coefficients come from the tree when
 * the document is a readable quadratic, and otherwise from the published demo.
 * `source` records which happened so the UI can disclose the fallback instead
 * of describing the demo curve as the author's equation.
 */
export function buildGraphModel(
  tree: StaveTree,
  size: Size = { width: 600, height: 450, padding: 30 },
): GraphModel {
  const authored = readAuthoredQuadratic(tree);
  const coefficients = authored ?? QUADRATIC_DEMO.coefficients;
  const rows = coordinateRows(coefficients);
  const vertex = rows.find((row) => row.label === "Vertex") ?? { x: 0, y: coefficients.c };
  const span = Math.max(2, Math.abs(vertex.x) + 2);
  const points = sampleQuadratic(coefficients, {
    xMin: vertex.x - span,
    xMax: vertex.x + span,
    count: 61,
  });
  const viewport = viewportFor(
    [...points, ...rows.map((row) => ({ x: row.x, y: row.y }))],
    0.06,
  );
  return {
    coefficients,
    source: authored ? "document" : "demo",
    expression: formatQuadratic(coefficients),
    points,
    coordinateRows: rows,
    viewport,
    size,
  };
}

export function hapticClassLabel(value: string): string {
  if (Object.prototype.hasOwnProperty.call(HAPTIC_PATTERNS, value)) {
    return HAPTIC_PATTERNS[value as HapticClass].label;
  }
  return "no structural cue";
}

export type MirrorSnapshot = {
  headline: string;
  speechLine: string;
  cursorLabel: string;
  hapticLabel: string;
  issueLabel: string;
  nodeCount: number;
  packLabel: string;
  registerLabel: string;
};

/**
 * BUILD-SPEC-v1 §10: the mirror must show where the student is. Several nodes
 * in the demo share one kind name (the root row and both nested rows are all
 * "row"), so a kind name alone can be identical before and after a structural
 * move. The depth makes every move visible to a sighted instructor, and a
 * malformed peer snapshot still cannot throw here.
 */
function mirrorCursorLabel(message: MirrorMessage, node: Node | undefined): string {
  if (!node) return "selection unavailable";
  const label = nodeLabel(node);
  try {
    return `${label} · depth ${getDepth(message.tree, message.cursorId)}`;
  } catch {
    return label;
  }
}

/** Read-only projection of a received mirror message for the instructor view. */
export function mirrorSnapshotModel(message: MirrorMessage): MirrorSnapshot {
  const node = message.tree.nodes[message.cursorId];
  const issues = Math.max(0, Math.floor(message.issueCount));
  const pack = PACK_OPTIONS.find((option) => option.value === message.pack);
  const register = REGISTER_OPTIONS.find((option) => option.value === message.register);
  return {
    headline: "Student document",
    speechLine: message.speechLine,
    cursorLabel: mirrorCursorLabel(message, node),
    hapticLabel: hapticClassLabel(message.hapticClass),
    issueLabel:
      issues === 0 ? "No issues" : `${issues} issue${issues === 1 ? "" : "s"} (warnings never block)`,
    nodeCount: Object.keys(message.tree.nodes).length,
    packLabel: pack?.label ?? message.pack,
    registerLabel: register?.label ?? message.register,
  };
}

function round2(value: number): number {
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
}
