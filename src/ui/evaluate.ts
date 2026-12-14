import { coordinateRows, evaluateQuadratic, graphRegion } from "./graph";
import type { GraphRegion, QuadraticCoefficients } from "./graph";
import { formatExact, formatQuadratic, projectPoint } from "./view";
import type { Size, Viewport } from "./view";
import { showValue, speakValue } from "./summary";

/**
 * Pass 44 / F020-1 (narrowed): retrieve the value of the plotted quadratic at an
 * x the author chooses.
 *
 * Baseline, measured on the shipped build before this module existed: the graph
 * answered "what is at this point" only for values the instrument happened to
 * compute — the named points ([ / ], Shift+N) and 61 sweep samples (scrub, P).
 * The demo curve y = x² - 5x + 6 is sampled from x = -1.5 to x = 6.5 in steps of
 * ~0.133, so x = 4 is not a sample and no key path spoke f(4) = 2. The reviewed
 * hypothesis F020-1 points at the task participants actually wanted: describing
 * structure *and* retrieving specific values. The structural half already ships
 * (G summary, T table, landmark cues); value retrieval at a requested x was the
 * missing half.
 *
 * Pure and DOM-free: parsing and wording are unit tested exactly, main.ts only
 * moves strings and focus. Values are float-cleaned to 12 significant digits and
 * spoken with the summary module's existing "about" rule, so the instruction
 * never claims more precision than it has.
 */

/** A deliberately blunt bound: beyond this the answer is noise, not a curve reading. */
export const PROBE_LIMIT = 1_000_000;

/** Relative tolerance for "this is a landmark the exact table already lists". */
const LANDMARK_EPSILON = 1e-9;

/** Plain decimal only. Exponents, fractions and words are rejected by name. */
const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

export type ProbeParse = { ok: true; x: number } | { ok: false; message: string };

/** Keeps an echoed input short enough to be spoken (and to fit a status line). */
function clip(text: string): string {
  return text.length > 16 ? `${text.slice(0, 16)}…` : text;
}

/**
 * Parses a typed decimal for one graph axis. The x probe and the height field
 * ask the same question of the same reader, so they share one grammar, one
 * bound and one refusal wording; only the axis letter changes. Empty input is an
 * instruction, not an error, so the message names an example instead of only
 * refusing. Text is echoed clipped: it reaches a live region, and a
 * 500-character paste must not be spoken back.
 */
export function parseDecimalValue(
  raw: string,
  axis: "x" | "y",
): { ok: true; value: number } | { ok: false; message: string } {
  const text = raw.trim();
  if (text === "") {
    return { ok: false, message: `Enter a number for ${axis}, for example 2.5.` };
  }
  if (!DECIMAL.test(text)) {
    return {
      ok: false,
      message: `"${clip(text)}" is not a decimal number. Enter digits such as -1.5 or 2.`,
    };
  }
  const value = Number(text);
  if (!Number.isFinite(value)) {
    return { ok: false, message: "That number is too large to evaluate." };
  }
  if (Math.abs(value) > PROBE_LIMIT) {
    return {
      ok: false,
      message: `Keep ${axis} between -${PROBE_LIMIT} and ${PROBE_LIMIT}.`,
    };
  }
  return { ok: true, value: Object.is(value, -0) ? 0 : value };
}

/** The typed x for "Value at x". */
export function parseProbeX(raw: string): ProbeParse {
  const parsed = parseDecimalValue(raw, "x");
  return parsed.ok ? { ok: true, x: parsed.value } : parsed;
}

/**
 * Removes binary floating-point noise (0.1*0.1*100 = 1.0000000000000002) without
 * claiming exact rational arithmetic: 12 significant digits is enough for every
 * value the demo grammar can produce and keeps speech readable.
 */
export function cleanFloat(value: number): number {
  if (!Number.isFinite(value)) return value;
  const rounded = Number(value.toPrecision(12));
  return Object.is(rounded, -0) ? 0 : rounded;
}

export type ProbeResult = {
  x: number;
  y: number;
  /** The curve that was actually evaluated, e.g. "y = x² - 5x + 6". */
  expression: string;
  region: GraphRegion;
  /** Table labels this x lands on exactly, e.g. ["Vertex"]. */
  landmarks: string[];
  /** True when the point falls outside the drawn window and so was not plotted. */
  outsideWindow: boolean;
  /** Full sentence for the live region, mirror and speech channel. */
  speech: string;
  /** Compact visible line under the probe field. */
  readout: string;
};

/** Value of the plotted quadratic at `x`, spoken and written. */
function closeEnough(a: number, b: number): boolean {
  return Math.abs(a - b) <= LANDMARK_EPSILON * Math.max(1, Math.abs(a), Math.abs(b));
}

/**
 * Pass 59: the exact coordinate table and the typed-x probe are two views of one
 * curve. Typing x = 2.5 on the demo used to answer only "quadrant IV", although
 * the table already lists (2.5, -0.25) as the vertex. This names the listed
 * landmark the typed point actually reaches. The comparison is relative: a
 * vertex such as 1/6 can only be typed as a rounded decimal, while a near miss
 * (2.5001) must not be claimed as exact.
 */
export function landmarksAt(coeffs: QuadraticCoefficients, x: number): string[] {
  const y = cleanFloat(evaluateQuadratic(coeffs, x));
  const labels = coordinateRows(coeffs)
    .filter((row) => closeEnough(row.x, x) && closeEnough(row.y, y))
    .map((row) => row.label.toLowerCase());
  // A double root makes the table's "left root" and "right root" the same
  // point as the vertex. That is one landmark, not three: say "vertex".
  if (labels.includes("left root") && labels.includes("right root")) {
    return labels.filter((label) => label !== "left root" && label !== "right root");
  }
  return labels;
}

/** One short spoken sentence, or nothing when x is not a listed point. */
function landmarkNote(labels: string[]): string {
  if (labels.length === 0) return "";
  if (labels.length === 1) return ` This is the ${labels[0]}.`;
  if (labels.length === 2) return ` This is both the ${labels[0]} and the ${labels[1]}.`;
  return ` This is the ${labels.slice(0, -1).join(", ")} and the ${labels[labels.length - 1]}.`;
}

export function probeQuadratic(
  coeffs: QuadraticCoefficients,
  x: number,
  viewport?: Viewport,
): ProbeResult {
  const y = cleanFloat(evaluateQuadratic(coeffs, x));
  const expression = formatQuadratic(coeffs);
  const region = graphRegion({ x, y });
  const landmarks = landmarksAt(coeffs, x);
  const landmark = landmarks.length ? ` · ${landmarks.join(", ")}` : "";
  const outsideWindow = viewport
    ? x < viewport.xMin || x > viewport.xMax || y < viewport.yMin || y > viewport.yMax
    : false;
  const windowNote =
    outsideWindow && viewport
      ? ` The point is outside the drawn window from x equals ${formatExact(
          viewport.xMin,
        )} to x equals ${formatExact(viewport.xMax)}, so it was not plotted.`
      : "";
  // Name the curve first: the graph falls back to the demo coefficients for a
  // document it cannot read, and the author must hear which function answered.
  const speech = `${expression}. At x equals ${speakValue(x)}, y equals ${speakValue(
    y,
  )}; the point is ${region.label}.${landmarkNote(landmarks)}${windowNote}`;
  const readout = `${expression} at x = ${showValue(x)}: y = ${showValue(y)} · ${
    region.label
  }${landmark}${outsideWindow ? " · outside the drawn window" : ""}`;
  return { x, y, expression, region, landmarks, outsideWindow, speech, readout };
}

/**
 * Pass 62: the typed-x answer was text only. The graph drew the sweep marker
 * but nothing where the author actually asked, so the sighted half of the pair
 * could not see the point the blind author was talking about. This projects the
 * answered point into the same viewport the curve uses, or returns null when
 * the answer is outside the drawn window and was deliberately not plotted.
 */
export type ProbeMarker = { x: number; y: number; label: string };

export function probeMarker(
  result: Pick<ProbeResult, "x" | "y" | "outsideWindow">,
  viewport: Viewport,
  size: Size,
): ProbeMarker | null {
  if (result.outsideWindow) return null;
  if (
    ![result.x, result.y, viewport.xMin, viewport.xMax, viewport.yMin, viewport.yMax].every(
      Number.isFinite,
    )
  ) {
    return null;
  }
  const point = projectPoint({ x: result.x, y: result.y }, viewport, size);
  // Same vocabulary as the readout: an exact integer stays "4", a repeating
  // value is the short approximate form instead of 17 decimal digits.
  return { ...point, label: `x = ${showValue(result.x)}` };
}

/** Said instead of a number when the document has nothing to evaluate. */
export const PROBE_EMPTY =
  "The equation is empty, so there is no value to compute. Add terms and try again.";

/** Said instead of a number for the piecewise example, which has no single formula. */
export const PROBE_PIECEWISE =
  "The piecewise example has no single quadratic formula. Press T to read the exact branch values instead.";
