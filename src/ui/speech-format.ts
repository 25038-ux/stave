/**
 * Local, pure speech/text formatting for accessible Math, Chemistry and Physics visuals.
 * Keep descriptions grounded in the supplied data; absent values are never guessed.
 * marker: speech-format
 */

import { elementNameFor } from "../core/elements";

export type VisualKind =
  | "plot"
  | "number-line"
  | "unit-circle"
  | "geometry"
  | "vector"
  | "force"
  | "molecule"
  | "reaction"
  | "table"
  | "matrix"
  | "timeline";

export type SpeechData = Record<string, unknown>;

const WORD_NUMBERS: Readonly<Record<string, string>> = {
  "0": "zero", "1": "one", "2": "two", "3": "three", "4": "four",
  "5": "five", "6": "six", "7": "seven", "8": "eight", "9": "nine",
};

function numberWords(value: string): string {
  if (WORD_NUMBERS[value] !== undefined) return WORD_NUMBERS[value]!;
  return value;
}

function speakPower(base: string, exponent: string): string {
  const normalized = exponent.trim().replace(/^\((.*)\)$/, "$1");
  if (normalized === "2") return `${base} squared`;
  if (normalized === "3") return `${base} cubed`;
  return `${base} to the ${normalized}`;
}

const UNIT_WORDS: Readonly<Record<string, string>> = {
  m: "metres", s: "seconds", kg: "kilograms", g: "grams", cm: "centimetres",
  mm: "millimetres", km: "kilometres", N: "newtons", J: "joules", W: "watts",
  Pa: "pascals", Hz: "hertz", A: "amperes", V: "volts", mol: "moles",
  L: "litres", l: "litres", deg: "degrees", "°": "degrees",
};

function speakUnit(unit: string): string | null {
  const exact = UNIT_WORDS[unit];
  if (exact) return exact;
  const compound = unit.match(/^([A-Za-z]+)\/([A-Za-z]+)\^?([0-9]+)?$/);
  if (!compound) return null;
  const [, numerator, denominator, exponent] = compound;
  const numeratorWord = UNIT_WORDS[numerator!] ?? numerator!;
  const denominatorWord = UNIT_WORDS[denominator!] ?? denominator!;
  const den = exponent ? speakPower(denominatorWord, exponent) : denominatorWord;
  return `${numeratorWord} per ${den}`;
}

/** Convert plain mathematical notation to concise, unambiguous spoken words. */
export function speakMath(expr: string): string {
  let text = expr.normalize("NFKC").replace(/[−–—]/g, "-").trim();
  if (!text) return "";

  // Unit spellings are recognized as whole tokens first, including the common
  // acceleration notation, so their slash is spoken as a unit rather than division.
  text = text.replace(/\b(m\/s\^?2)\b/g, " metres per second squared ");
  text = text.replace(/\b(m\/s)\b/g, " metres per second ");
  text = text.replace(/\b(kg\/m\^?3)\b/g, " kilograms per cubic metre ");
  text = text.replace(/\b([A-Za-z]+\/[A-Za-z]+\^?[0-9]*)\b/g, (whole) => {
    const spoken = speakUnit(whole);
    // "a/b" is a fraction, not a unit: only known unit words are rewritten here.
    return spoken !== null && UNIT_WORDS[whole.split("/")[0]!] !== undefined ? spoken : whole;
  });
  text = text.replace(/sqrt\s*\(([^()]*)\)/gi, " square root of $1");
  text = text.replace(/√\s*\(([^()]*)\)/g, " square root of $1");

  // Replace powers before operator wording; superscript numerals are supported too.
  text = text.replace(/(\)|[A-Za-z0-9.]+)\^\s*\{?([A-Za-z0-9.+-]+)\}?/g, (_match, base: string, exponent: string) =>
    speakPower(base, exponent));
  text = text.replace(/([A-Za-z0-9]+)([²³])/g, (_match, base: string, exponent: string) =>
    speakPower(base, exponent === "²" ? "2" : "3"));

  // Numeric signs belong to a number when unary; infix minus remains subtraction.
  text = text.replace(/(^|[=(,<>+*/])\s*-\s*(?=\d)/g, "$1 negative ");
  const replacements: ReadonlyArray<[RegExp, string]> = [
    [/<=|≤/g, " less than or equal to "],
    [/>=|≥/g, " greater than or equal to "],
    [/</g, " less than "],
    [/>/g, " greater than "],
    [/=/g, " equals "],
    [/\+/g, " plus "],
    [/-/g, " minus "],
    [/\*/g, " times "],
    [/\//g, " over "],
    [/\(/g, " open parenthesis "],
    [/\)/g, " close parenthesis "],
  ];
  for (const [pattern, replacement] of replacements) text = text.replace(pattern, replacement);
  return text.replace(/\s+/g, " ").trim();
}

const FORMULA_TOKEN = /([A-Z][a-z]?)(\d*)/g;
const FORMULA_COEFFICIENT = /^(\d+)(?=[A-Z])/;

/** Speak formula symbols, subscripts, leading coefficients, and ionic charges. */
export function speakFormula(formula: string): string {
  const text = formula.trim().replace(/[−–—]/g, "-");
  if (!text) return "";
  let body = text;
  let coefficient = "";
  const coefficientMatch = FORMULA_COEFFICIENT.exec(body);
  if (coefficientMatch) {
    coefficient = coefficientMatch[1]!;
    body = body.slice(coefficient.length);
  }
  let charge = "";
  const chargeMatch = /(?:\^?(\d+)?([+-])|([+-])(\d+)?)$/.exec(body);
  if (chargeMatch) {
    charge = chargeMatch[1] ? `${chargeMatch[1]} ` : "";
    charge += chargeMatch[2] === "+" || chargeMatch[3] === "+" ? "plus" : "minus";
    body = body.slice(0, chargeMatch.index);
  }
  const pieces: string[] = [];
  let offset = 0;
  for (const match of body.matchAll(FORMULA_TOKEN)) {
    const start = match.index ?? 0;
    if (start !== offset) return text;
    const symbol = match[1]!;
    const count = match[2]!;
    pieces.push(symbol);
    if (count && count !== "1") pieces.push(numberWords(count));
    offset = start + match[0].length;
  }
  if (offset !== body.length || pieces.length === 0) return text;
  const prefix = coefficient ? `${numberWords(coefficient)} ` : "";
  return `${prefix}${pieces.join(" ")}${charge ? ` ${charge}` : ""}`.trim();
}

function asRecord(data: unknown): SpeechData {
  return data !== null && typeof data === "object" ? data as SpeechData : { value: data };
}

function first(data: SpeechData, ...keys: string[]): unknown {
  for (const key of keys) if (data[key] !== undefined && data[key] !== null) return data[key];
  return undefined;
}

function scalar(value: unknown): string {
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number" || typeof value === "string") return String(value);
  if (Array.isArray(value)) return value.map(scalar).join(", ");
  return "";
}

function list(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(scalar).filter(Boolean);
  if (value === undefined || value === null || value === "") return [];
  return [scalar(value)];
}

function coordinate(data: SpeechData, key: string): string {
  const value = data[key];
  if (value && typeof value === "object") {
    const point = value as Record<string, unknown>;
    if (point.x !== undefined || point.y !== undefined) return `(${scalar(point.x)}, ${scalar(point.y)})`;
  }
  return scalar(value);
}

function entriesPhrase(label: string, value: unknown): string {
  const values = list(value);
  return values.length ? `${label} ${values.join(", ")}` : "";
}

function formulaShape(formula: string): string {
  const normalized = formula.replace(/\s/g, "").toUpperCase();
  if (normalized === "H2O") return "Water, H2O, is bent with an H-O-H angle of 104.5 degrees.";
  if (normalized === "H3O+") return "H3O plus is pyramidal, with a bond angle of about 107 degrees.";
  if (normalized === "CH4") return "CH4 is tetrahedral.";
  if (normalized === "CO2") return "CO2 is linear.";
  const name = elementNameFor(normalized);
  return name ? `${name}, ${normalized}.` : `${formula}. Shape is not specified.`;
}

/**
 * Concise screen-reader alternative for a visual. Data is passed as a plain
 * object; recognized numeric fields are copied as authored, without rounding.
 */
export function textAlternative(kind: VisualKind | string, rawData: unknown): string {
  const data = asRecord(rawData);
  switch (kind) {
    case "plot": {
      const parts = ["Plot"];
      const roots = entriesPhrase("roots:", first(data, "roots", "root"));
      const vertex = first(data, "vertex");
      const axis = first(data, "axis", "axes");
      if (roots) parts.push(roots);
      if (vertex !== undefined) parts.push(`vertex ${coordinate(data, "vertex")}`);
      if (axis !== undefined) parts.push(`axis ${scalar(axis)}`);
      const equation = first(data, "equation", "expression");
      if (equation !== undefined) parts.push(`equation ${scalar(equation)}`);
      return parts.join("; ") + ".";
    }
    case "number-line": {
      const endpoints = first(data, "endpoints", "range");
      const points = first(data, "points", "values", "markers");
      const interval = first(data, "interval");
      return ["Number line", endpoints === undefined ? "" : `from ${scalar(endpoints)}`,
        interval === undefined ? "" : `interval ${scalar(interval)}`,
        entriesPhrase("marked values:", points), first(data, "label") === undefined ? "" : `label ${scalar(data.label)}`]
        .filter(Boolean).join("; ") + ".";
    }
    case "unit-circle": {
      const angle = first(data, "angle", "degrees", "radians");
      const point = first(data, "point", "coordinates");
      return ["Unit circle", angle === undefined ? "" : `angle ${scalar(angle)}`,
        point === undefined ? "" : `point ${scalar(point)}`,
        first(data, "quadrant") === undefined ? "" : `quadrant ${scalar(data.quadrant)}`]
        .filter(Boolean).join("; ") + ".";
    }
    case "geometry": {
      const shape = first(data, "shape", "name");
      const measures = first(data, "measures", "measurements", "dimensions");
      return [shape === undefined ? "Geometry" : scalar(shape),
        entriesPhrase("measurements:", measures),
        first(data, "area") === undefined ? "" : `area ${scalar(data.area)}`,
        first(data, "perimeter") === undefined ? "" : `perimeter ${scalar(data.perimeter)}`]
        .filter(Boolean).join("; ") + ".";
    }
    case "vector":
    case "force": {
      const label = kind === "force" ? "Force diagram" : "Vector diagram";
      const magnitude = first(data, "magnitude", "force", "value");
      const direction = first(data, "direction", "angle");
      const components = first(data, "components", "coordinates");
      return [label, first(data, "name", "label") === undefined ? "" : scalar(first(data, "name", "label")),
        magnitude === undefined ? "" : `magnitude ${scalar(magnitude)}`,
        direction === undefined ? "" : `direction ${scalar(direction)}`,
        components === undefined ? "" : `components ${scalar(components)}`,
        first(data, "mass") === undefined ? "" : `mass ${scalar(data.mass)}`]
        .filter(Boolean).join("; ") + ".";
    }
    case "molecule": {
      const formula = scalar(first(data, "formula", "molecule"));
      const shape = formulaShape(formula);
      const counts = first(data, "atomCounts", "atoms");
      const angle = first(data, "angle", "bondAngleDeg");
      return [shape,
        counts === undefined ? "" : `atom counts ${scalar(counts)}`,
        angle === undefined ? "" : `verified bond angle ${scalar(angle)} degrees`]
        .filter(Boolean).join(" ");
    }
    case "reaction": {
      const left = first(data, "left", "reactants", "leftCounts");
      const right = first(data, "right", "products", "rightCounts");
      const atomCounts = (side: unknown): string => {
        if (side && typeof side === "object" && !Array.isArray(side)) {
          return Object.entries(side as Record<string, unknown>).map(([symbol, count]) => `${symbol} ${scalar(count)}`).join(", ");
        }
        return scalar(side);
      };
      const equation = first(data, "equation", "formula");
      return [equation === undefined ? "Reaction" : `Reaction ${scalar(equation)}`,
        left === undefined ? "" : `left atom counts: ${atomCounts(left)}`,
        right === undefined ? "" : `right atom counts: ${atomCounts(right)}`,
        first(data, "balanced") === undefined ? "" : `balanced ${scalar(data.balanced)}`]
        .filter(Boolean).join("; ") + ".";
    }
    case "table": {
      const headers = list(first(data, "headers", "columns"));
      const rows = first(data, "rows", "values");
      const rowCount = first(data, "rowCount", "rowsCount");
      const colCount = first(data, "columnCount", "columnsCount");
      const count = rowCount !== undefined || colCount !== undefined
        ? `${scalar(rowCount)} rows by ${scalar(colCount)} columns`
        : Array.isArray(rows) ? `${rows.length} rows` : "";
      return ["Table", first(data, "caption", "title") === undefined ? "" : scalar(first(data, "caption", "title")),
        count, headers.length ? `columns ${headers.join(", ")}` : "",
        rows === undefined ? "" : `values ${scalar(rows)}`]
        .filter(Boolean).join("; ") + ".";
    }
    case "matrix": {
      const rows = first(data, "rows", "values");
      const rowCount = first(data, "rowCount");
      const colCount = first(data, "columnCount", "columns");
      const dimension = rowCount !== undefined || colCount !== undefined
        ? `${scalar(rowCount)} by ${scalar(colCount)}`
        : Array.isArray(rows) ? `${rows.length} by ${Array.isArray(rows[0]) ? rows[0].length : 0}` : "";
      return ["Matrix", dimension, rows === undefined ? "" : `entries ${scalar(rows)}`]
        .filter(Boolean).join("; ") + ".";
    }
    case "timeline": {
      const events = first(data, "events", "points", "milestones");
      const start = first(data, "start");
      const end = first(data, "end");
      return ["Timeline",
        start === undefined && end === undefined ? "" : `from ${scalar(start)} to ${scalar(end)}`,
        events === undefined ? "" : `events ${scalar(events)}`,
        first(data, "duration") === undefined ? "" : `duration ${scalar(data.duration)}`]
        .filter(Boolean).join("; ") + ".";
    }
    default:
      return "Visual description unavailable.";
  }
}

/** Strip Markdown structure, leaving clean words and spacing for live regions. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/^```[^\n]*\n?/, "").replace(/```$/, " "))
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}>\s?/gm, " ")
    .replace(/^\s{0,3}(?:[-*+]|\d+\.)\s+/gm, " ")
    .replace(/^\s{0,6}#{1,6}\s*/gm, " ")
    .replace(/[*_~]+/g, " ")
    .replace(/[\[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Pass 38 (marker: release-verify): the tutor's one speech seam.
 *
 * `spokenLineSync` is the local reading used while a turn is in flight, so the
 * visible status line and the live region are never empty. `spokenLine`
 * prefers MathCAT speech for MathML when the same-origin `/v1/mathcat` route
 * answers and falls back to `spokenLineSync` otherwise — so the ear, the eye
 * and the mirror hear one sentence either way.
 */
export const RELEASE_VERIFY_MARKER = "release-verify";

export function spokenLineSync(raw: string): string {
  return plainText(speakMath(speakFormula(raw)));
}

export async function spokenLine(raw: string): Promise<string> {
  const local = spokenLineSync(raw);
  try {
    const { speakMathCached } = await import("./mathcat");
    const formula = speakFormula(raw);
    const viaServer = await speakMathCached(formula);
    if (viaServer) return plainText(viaServer);
  } catch {
    // The route is optional: a dead proxy leaves the local reading in place.
  }
  return local;
}

export const speechFormat = {
  speakMath,
  speakFormula,
  textAlternative,
  plainText,
  spokenLine,
  spokenLineSync,
} as const;
