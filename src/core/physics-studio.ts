import type { StaveTree } from "./types";
import { authoredMassQuantities, parseQuantity } from "./validate";

/**
 * Pass 246: the model behind the physics studio panel on the Physics view.
 *
 * Before this the mechanics pack could state a mass and warn when it was not
 * positive, but nothing ever computed with it: the only numbers on screen were
 * the authored ones, and the graph panel deliberately refuses to plot a
 * mechanics statement. A student typing `m = 2 kg` had no way to see that a
 * document mass plus an acceleration gives a force.
 *
 * This module is a pure `F = m a` model. The mass is *read from the document*
 * by `authoredMassQuantities()`, the same reader `validateMechanics()` uses, so
 * the panel can never claim a mass the validator denies. One other quantity is
 * supplied by the student: the acceleration (solve for force) or the force
 * (solve for acceleration). Everything is SI: kilograms, metres per second
 * squared, newtons.
 *
 * Deliberately not claimed: this is not a dynamics simulation. There is no
 * friction, no gravity on a slope, no vector addition, no rounding model beyond
 * three decimals, and the arrow length is illustrative rather than to scale
 * (the panel says so in visible text). It computes one relationship exactly.
 */

export const PHYSICS_STUDIO = {
  /** Largest magnitude either typed input accepts, so the readout stays sane. */
  maxMagnitude: 1e6,
  /**
   * Force that fills the arrow. Below this the arrow is shorter; the diagram is
   * a direction-and-relative-size sketch, not a measurement, and the caption
   * says "not to scale" for that reason.
   */
  fullArrowNewtons: 20,
  /** Shortest visible arrow, so a small non-zero force still has a head. */
  minArrowFraction: 0.12,
} as const;

export type PhysicsMode = "force" | "acceleration";

export const PHYSICS_MODES: readonly PhysicsMode[] = ["force", "acceleration"];

/** Units as they are written on screen, all SI. */
export const PHYSICS_UNITS = {
  mass: "kg",
  acceleration: "m/s²",
  force: "N",
} as const;

export type PhysicsRefusalCode =
  | "no-mass"
  | "mass-nonpositive"
  | "no-input"
  | "input-unreadable"
  | "input-out-of-range";

export type PhysicsMass = {
  /** Node carrying the number, so the panel can point at what it read. */
  nodeId: string;
  value: number;
  /** How many masses the document states; the first one is used. */
  count: number;
};

export type PhysicsDiagram = {
  /** Which way the single force arrow points; "none" when the force is 0 N. */
  direction: "right" | "left" | "none";
  /** 0..1 arrow length for drawing. Illustrative, not a scale. */
  fraction: number;
};

export type PhysicsSolution = {
  ok: true;
  mode: PhysicsMode;
  mass: PhysicsMass;
  /** What the student typed, in its own unit. */
  input: { value: number; unit: string };
  force: number;
  acceleration: number;
  /** The quantity this mode solves for: force, or acceleration. */
  result: { label: string; value: number; text: string; unit: string };
  /** Substitution with units, e.g. "F = m a = 2 kg × 3 m/s² = 6 N". */
  work: string;
  diagram: PhysicsDiagram;
  /** Description for the diagram's <desc>; changes with every result. */
  description: string;
  /** One sentence for the live region when the student commits a value. */
  summary: string;
};

export type PhysicsRefusal = {
  ok: false;
  code: PhysicsRefusalCode;
  /** Visible and announced; says what to do rather than only what is wrong. */
  message: string;
  /** The mass that was read, when one was read but the input was the problem. */
  mass: PhysicsMass | null;
};

export type PhysicsStudio = PhysicsSolution | PhysicsRefusal;

const SUPERSCRIPT_DIGITS: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
};

/** `1e-10` as `1 × 10⁻¹⁰`; used only when a fixed decimal would still read 0. */
function scientific(value: number): string {
  const [rawCoefficient, rawExponent] = value.toExponential(2).split("e");
  const coefficient = rawCoefficient.replace(/\.?0+$/, "");
  const exponent = Number(rawExponent);
  const sign = exponent < 0 ? "⁻" : "";
  const digits = String(Math.abs(exponent))
    .split("")
    .map((digit) => SUPERSCRIPT_DIGITS[digit])
    .join("");
  return `${coefficient} × 10${sign}${digits}`;
}

/**
 * Three decimals for ordinary classroom values, trailing zeros dropped, and
 * `-0` written as `0`. Fixed rather than significant digits so `2 kg × 3 m/s²`
 * reads back as exactly "6" and `7 N ÷ 2 kg` as "3.5", which is what a student
 * can check by hand.
 *
 * Pass 250: three decimals alone rendered a real small force as "0 N" — with
 * a right-pointing arrow beside it. Values below 0.001 now keep enough decimal
 * places for three significant figures (`0.0002`), and below 1e-12 fall back to
 * scientific notation rather than a zero the model never computed.
 */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "—";
  if (value === 0) return "0";
  const magnitude = Math.abs(value);
  if (magnitude >= 1e-3) {
    const rounded = Number(value.toFixed(3));
    return String(Object.is(rounded, -0) ? 0 : rounded);
  }
  const decimals = Math.min(12, 2 - Math.floor(Math.log10(magnitude)));
  const fixed = value.toFixed(decimals).replace(/0+$/, "").replace(/\.$/, "");
  if (fixed !== "0" && fixed !== "-0") return fixed;
  return scientific(value);
}

function readMass(tree: StaveTree): { mass: PhysicsMass; text: string } | PhysicsRefusal {
  const masses = authoredMassQuantities(tree);
  if (masses.length === 0) {
    return {
      ok: false,
      code: "no-mass",
      mass: null,
      message:
        "This document states no mass. Add a number followed by kg, for example 2 kg, and the studio reads it automatically.",
    };
  }
  const [first] = masses;
  if (!Number.isFinite(first.mass) || first.mass <= 0) {
    return {
      ok: false,
      code: "mass-nonpositive",
      mass: { nodeId: first.nodeId, value: first.mass, count: masses.length },
      message: `Mass ${first.text} kg must be greater than zero before a force can be computed. Fix the mass in the equation.`,
    };
  }
  return { mass: { nodeId: first.nodeId, value: first.mass, count: masses.length }, text: first.text };
}

/**
 * Solves the one relationship the panel offers. `raw` is exactly what the
 * student typed, so sign conventions (`-3`, `−3`) are handled by
 * `parseQuantity()` rather than a second, subtly different reader here.
 */
export function physicsStudioFor(
  tree: StaveTree,
  mode: PhysicsMode,
  raw: string,
): PhysicsStudio {
  const read = readMass(tree);
  if ("ok" in read) return read;
  const { mass } = read;

  const typed = typeof raw === "string" ? raw.trim() : "";
  const wantedUnit = mode === "force" ? PHYSICS_UNITS.acceleration : PHYSICS_UNITS.force;
  if (typed === "") {
    return {
      ok: false,
      code: "no-input",
      mass,
      message:
        mode === "force"
          ? "Enter an acceleration in m/s² and the force is computed from this document's mass."
          : "Enter a force in newtons and the acceleration is computed from this document's mass.",
    };
  }
  const input = parseQuantity(typed);
  if (input === null) {
    const shown = typed.length > 24 ? `${typed.slice(0, 24)}…` : typed;
    return {
      ok: false,
      code: "input-unreadable",
      mass,
      message: `“${shown}” is not a number, so ${mode === "force" ? "the force" : "the acceleration"} cannot be computed. Enter a number in ${wantedUnit}, such as 3 or 2.5.`,
    };
  }
  if (Math.abs(input) > PHYSICS_STUDIO.maxMagnitude) {
    return {
      ok: false,
      code: "input-out-of-range",
      mass,
      message: `Keep the ${mode === "force" ? "acceleration" : "force"} within ±${PHYSICS_STUDIO.maxMagnitude} ${wantedUnit} so the result stays readable.`,
    };
  }

  const force = mode === "force" ? mass.value * input : input;
  const acceleration = mode === "force" ? input : force / mass.value;
  if (!Number.isFinite(force) || !Number.isFinite(acceleration)) {
    return {
      ok: false,
      code: "input-out-of-range",
      mass,
      message: `That ${mode === "force" ? "acceleration" : "force"} gives a result too large to show. Try a smaller magnitude.`,
    };
  }

  const m = formatNumber(mass.value);
  const forceText = formatNumber(force);
  const accelerationText = formatNumber(acceleration);
  const result =
    mode === "force"
      ? {
          label: "Force",
          value: force,
          text: forceText,
          unit: PHYSICS_UNITS.force,
        }
      : {
          label: "Acceleration",
          value: acceleration,
          text: accelerationText,
          unit: PHYSICS_UNITS.acceleration,
        };

  const work =
    mode === "force"
      ? `F = m a = ${m} kg × ${accelerationText} m/s² = ${forceText} N`
      : `a = F ÷ m = ${forceText} N ÷ ${m} kg = ${accelerationText} m/s²`;

  const direction: PhysicsDiagram["direction"] =
    force > 0 ? "right" : force < 0 ? "left" : "none";
  const fraction =
    direction === "none"
      ? 0
      : Math.min(
          1,
          Math.max(
            PHYSICS_STUDIO.minArrowFraction,
            Math.abs(force) / PHYSICS_STUDIO.fullArrowNewtons,
          ),
        );

  const arrowSentence =
    direction === "none"
      ? "No force arrow is drawn: the net force is 0 newtons, so the acceleration is 0 metres per second squared."
      : `One force arrow of ${formatNumber(Math.abs(force))} newtons points ${direction}. The acceleration is ${accelerationText} metres per second squared.`;
  const description = `A block of mass ${m} kilograms rests on a surface. ${arrowSentence}`;

  const summary =
    mode === "force"
      ? `Force ${forceText} newtons: a mass of ${m} kilograms accelerated at ${accelerationText} metres per second squared.`
      : `Acceleration ${accelerationText} metres per second squared: a force of ${forceText} newtons on a mass of ${m} kilograms.`;

  return {
    ok: true,
    mode,
    mass,
    input: { value: input, unit: wantedUnit },
    force,
    acceleration,
    result,
    work,
    diagram: { direction, fraction },
    description,
    summary,
  };
}
