/**
 * Feature discovery (Pass 155): step a value up or down without leaving the
 * equation.
 *
 * Authoring a value meant F, type the whole new number, Enter, Escape, and for
 * a graph coefficient then G to hear the curve again — six actions per trial.
 * Exploring a family of parabolas ("what happens as a grows?") is exactly the
 * comparison the demo asks for, so the cost of one trial was the cost of the
 * lesson. `=` / `+` and `-` now step the selected number by one and route
 * through the same `set-value` reducer as the field, so the edit stays undoable
 * and announced once, by the same voice that announces a typed value.
 *
 * The arithmetic is deliberately narrow and honest:
 * - only a single number, optionally followed by a unit tail ("5 kg"), because
 *   the rest of the app reads a quantity the same way (`parseQuantity`);
 * - anything with a second number ("1/2", "5 m2", "1e3") is refused instead of
 *   being guessed at, so no key press can invent a value;
 * - the step is one whole unit and the source's decimal places are kept, so
 *   "2.5" steps to "3.5" and "0.1" steps to "1.1" without binary-noise tails
 *   such as "1.1000000000000001".
 */

export type NudgeDirection = 1 | -1;

/** Why a value could not be stepped; the caller supplies the wording. */
export type NudgeRefusal = "empty" | "not-a-single-number" | "too-many-decimals" | "too-large";

export type NudgeResult =
  | { ok: true; value: string; held: string }
  | { ok: false; reason: NudgeRefusal; held: string };

/** Sign, integer digits, fraction digits (with or without a leading 0), tail. */
const STEPPABLE = /^([+\-\u2212\uff0d]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))([\s\S]*)$/;

/** Decimals are formatted with `toFixed`, which throws past 100 places. */
const MAX_DECIMALS = 20;

/**
 * `=` / `+` and `-` / `_` carry the step. `+` and `_` are the shifted spellings
 * of the same physical keys, so both layouts work; no browser or OS chord uses
 * a bare `=` or `-`.
 */
export function nudgeDirectionFor(key: string): NudgeDirection | null {
  if (key === "=" || key === "+") return 1;
  if (key === "-" || key === "_") return -1;
  return null;
}

/** Steps one quoted value by one whole unit. Pure; never throws. */
export function nudgeValue(raw: string | undefined | null, direction: NudgeDirection): NudgeResult {
  const held = typeof raw === "string" ? raw : "";
  const text = held.trim();
  if (text === "") return { ok: false, reason: "empty", held };
  const match = STEPPABLE.exec(text);
  // A tail holding a digit is a second number ("1/2", "5 m2", "1e3"), which is a
  // structural fact the equation already expresses; refuse rather than pick one.
  if (!match || /\d/.test(match[5] ?? "")) {
    return { ok: false, reason: "not-a-single-number", held };
  }
  const [, sign = "", whole, fractionAfterWhole, fractionOnly = "", tail = ""] = match;
  const wholeDigits = whole ?? "0";
  const fractionDigits = whole === undefined ? fractionOnly : (fractionAfterWhole ?? "");
  if (fractionDigits.length > MAX_DECIMALS) {
    return { ok: false, reason: "too-many-decimals", held };
  }
  const magnitude = Number(`${wholeDigits}.${fractionDigits || "0"}`);
  if (!Number.isFinite(magnitude)) return { ok: false, reason: "not-a-single-number", held };
  const negative = sign === "-" || sign === "\u2212" || sign === "\uff0d";
  const signed = negative ? -magnitude : magnitude;
  const next = signed + direction;
  if (!Number.isFinite(next) || Math.abs(next) > Number.MAX_SAFE_INTEGER) {
    return { ok: false, reason: "too-large", held };
  }
  // -0 is not a difference the author can hear; it reads as "zero".
  const stepped = next === 0 ? 0 : next;
  const decimals = fractionDigits.length;
  const digits =
    decimals > 0 ? Math.abs(stepped).toFixed(decimals) : String(Math.abs(stepped));
  // Keep an explicitly typed plus sign, but never invent one, and never print a
  // sign in front of zero.
  const outputSign = stepped < 0 ? "-" : stepped > 0 && sign === "+" ? "+" : "";
  return { ok: true, value: `${outputSign}${digits}${tail}`, held };
}
