/* visual-choice: pick the right provisional visual for an explanation line.
 *
 * The voice agent speaks one sentence; this pure helper reads that sentence
 * (and the current subject) and decides which visual the factory should draw.
 * It never touches the DOM, so it can be tested directly and reused by any
 * speech path. Marker: visual-choice.
 */
import type { Quadratic, VisualKind } from "./visual-factory";

export type VisualChoice =
  | { kind: "plot"; data: Quadratic }
  | { kind: "molecule"; data: string }
  | { kind: "reaction"; data: Record<string, never> }
  | { kind: "force"; data: { mass?: number; acceleration?: number } }
  | { kind: "none" };

/** Pull a quadratic's coefficients out of a display string like "2x² + 3x − 5 = 0". */
export function quadraticFromText(text: string): Quadratic | null {
  const cleaned = (text ?? "").replace(/[−–—]/g, "-").replace(/\^/g, "");
  // Prefer an explicit equation segment ending in "= 0" so prose numbers
  // ("roots are 2 and 3") are never mistaken for coefficients.
  const eq = /([+-]?\s*\d*\.?\d*\s*x\s*(?:²|2)?(?:\s*[+-]\s*\d*\.?\d*\s*x)?(?:\s*[+-]\s*\d*\.?\d+)?)\s*=\s*0/.exec(cleaned);
  const segment = eq ? eq[1]! : cleaned;
  const s = segment.replace(/\s+/g, "");
  const num = (raw: string | undefined): number | null => {
    if (raw === undefined) return null;
    if (raw === "" || raw === "+") return 1;
    if (raw === "-") return -1;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  const a = /([+-]?\d*\.?\d*)x(?:²|2)/.exec(s);
  if (!a) return null;
  const rest = s.replace(/([+-]?\d*\.?\d*)x(?:²|2)/, "");
  const b = /([+-]?\d*\.?\d*)x/.exec(rest);
  const c = /([+-]?\d*\.?\d+)$/.exec(rest.replace(/([+-]?\d*\.?\d*)x/, ""));
  const A = num(a[1]);
  const B = b ? num(b[1]) : 0;
  const C = c ? num(c[1]) : 0;
  if (A === null || B === null || C === null) return null;
  return { a: A, b: B, c: C };
}

const MOLECULE_WORDS: Array<{ pattern: RegExp; formula: string }> = [
  { pattern: /\bh3o\+?\b|hydronium/i, formula: "H3O+" },
  { pattern: /\bh2o\b|\bwater\b/i, formula: "H2O" },
  { pattern: /\bch4\b|methane/i, formula: "CH4" },
  { pattern: /\bco2\b|carbon\s+dioxide/i, formula: "CO2" },
];

/**
 * Choose a visual for one explanation sentence. Order matters: a reaction
 * sentence also names H2O, so the reaction check runs before molecules.
 */
export function chooseVisual(text: string, subject?: string): VisualChoice {
  const line = (text ?? "").trim();
  if (!line) return { kind: "none" };

  if (/2\s*h2\s*\+\s*o2|2\s*h₂\s*\+\s*o₂|hydrogen.*oxygen.*water|reaction/i.test(line) && /h2|h₂|water|h2o|h₂o/i.test(line)) {
    return { kind: "reaction", data: {} };
  }
  for (const { pattern, formula } of MOLECULE_WORDS) {
    if (pattern.test(line)) return { kind: "molecule", data: formula };
  }
  if (/\bforce\b|\bnewton|\bacceleration\b|\bmass\b|\bf\s*=\s*ma\b/i.test(line)) {
    const m = /(\d+(?:\.\d+)?)\s*(?:kg|kilograms?)/i.exec(line);
    const a = /(\d+(?:\.\d+)?)\s*(?:m\/s|metres? per second|meters? per second)/i.exec(line);
    return {
      kind: "force",
      data: {
        ...(m ? { mass: Number(m[1]) } : {}),
        ...(a ? { acceleration: Number(a[1]) } : {}),
      },
    };
  }
  if (/\broot|\bvertex\b|\bparabola\b|\bquadratic\b|\bturning point\b/i.test(line) || subject === "math") {
    const q = quadraticFromText(line);
    if (q) return { kind: "plot", data: q };
    if (/\broot|\bvertex\b|\bparabola\b|\bquadratic\b/i.test(line)) return { kind: "plot", data: { a: 1, b: 0, c: 0 } };
  }
  return { kind: "none" };
}

/** A short spoken label for the chosen visual, or "" when nothing is drawn. */
export function visualLabelFor(choice: VisualChoice): string {
  switch (choice.kind) {
    case "plot": return "Plot with roots and vertex";
    case "molecule": return `Molecule ${choice.data}`;
    case "reaction": return "Reaction 2H2 + O2 to 2H2O";
    case "force": return "Force diagram";
    default: return "";
  }
}

export function isVisualKind(kind: string): kind is VisualKind {
  return ["plot", "number-line", "unit-circle", "geometry", "vector", "force", "molecule", "reaction", "table", "matrix", "timeline"].includes(kind);
}
