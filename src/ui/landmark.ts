import type { HapticClass } from "../core/haptic";
import type { EarconKind } from "../core/sonify";
import type { CoordinateRow, QuadraticCoefficients } from "./graph";
import { QUADRATIC_DEMO, graphRegion } from "./graph";

/**
 * F018-2, restricted to what the brief actually ships: exact graph landmarks
 * already carry a spoken line, but a keyboard user on the graph scrub got no
 * non-visual confirmation of *what kind of point* they had landed on. The
 * coordinate table says "Left root, x equals 2, y equals 0"; it never says the
 * curve meets the axis there, and "Vertex" never says whether it is a minimum
 * or a maximum.
 *
 * The two classes below are the spec's existing vocabulary, not new constants:
 * `intersection` is the 10 ms axis tick that shipped with the haptic encoder but
 * was never fired, and the rising/falling earcons are the same minimum/maximum
 * earcons the vertex-cue button already plays. Class choices are engineering
 * defaults, not validated perceptual optima.
 */
export type LandmarkKind = "axis-crossing" | "turning-point";

export type LandmarkCue = {
  kind: LandmarkKind;
  /** Haptic class the platform vibrates, or null when no pulse is meaningful. */
  haptic: HapticClass | null;
  /** Earcon the audio channel plays, or null when speech alone is enough. */
  earcon: EarconKind | null;
  /** Short spoken tail: "on the x-axis", "minimum", ... */
  phrase: string;
};

function axisCrossing(phrase: string): LandmarkCue {
  return { kind: "axis-crossing", haptic: "intersection", earcon: "intersection", phrase };
}

/**
 * Cue for one exact named point, or null when the row has no landmark meaning
 * (an unexpected label from a future coordinate table). Nothing is inferred
 * from samples: the row is already an exact value from the coordinate table.
 */
export function landmarkCue(
  row: CoordinateRow,
  coefficients: QuadraticCoefficients = QUADRATIC_DEMO.coefficients,
): LandmarkCue | null {
  if (row.label === "Vertex") {
    if (coefficients.a > 0) {
      return { kind: "turning-point", haptic: null, earcon: "minimum", phrase: "a minimum" };
    }
    if (coefficients.a < 0) {
      return { kind: "turning-point", haptic: null, earcon: "maximum", phrase: "a maximum" };
    }
    // Degenerate input: coordinateRows() falls back before this point, so this
    // reports the position honestly instead of inventing a turning direction.
    return { kind: "turning-point", haptic: null, earcon: null, phrase: "not a turning point" };
  }
  if (row.y === 0) {
    return axisCrossing(row.x === 0 ? "at the origin" : "on the x-axis");
  }
  if (row.label === "Y intercept") {
    return axisCrossing("on the y-axis");
  }
  if (Number.isFinite(row.x) && Number.isFinite(row.y)) {
    const region = graphRegion(row);
    return { kind: "axis-crossing", haptic: null, earcon: null, phrase: region.label };
  }
  return null;
}

/** Spoken tail used after the exact coordinate pair, or "" when there is none. */
export function landmarkPhrase(cue: LandmarkCue | null): string {
  return cue ? `, ${cue.phrase}` : "";
}
