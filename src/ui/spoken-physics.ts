import { formatNumber } from "../core/physics-studio";
import {
  MOTION_LIMITS,
  motionStateAt,
  type MotionParams,
  type MotionState,
} from "./motion";

/**
 * Pass 298: conversational spoken physics bound to the real simulation.
 *
 * A learner can say or type "push two kilograms with six newtons for
 * two seconds" or ask "how far after 2 seconds?". This module only parses
 * that language into numbers and explains/checks practice answers from the
 * same `motionStateAt` equations the animated stage draws with, so the
 * spoken result and the numeric readout are the same computation, never
 * two copies that can drift apart. It never invents a mass, force or time:
 * missing values stay null and are taken from the live studio by the caller.
 * An out-of-window time is refused in words, not clamped into a lie.
 */

export type SpokenPhysicsRequest = {
  mass: number | null;
  force: number | null;
  seconds: number | null;
  /** True when the utterance asks how far / how fast / displacement / velocity. */
  asksHowFar: boolean;
};

const ONES: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, a: 1, an: 1, half: 0.5,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90,
};
const KG_UNITS = new Set(["kg", "kilogram", "kilograms", "kilo", "kilos"]);
const NEWTON_UNITS = new Set(["n", "newton", "newtons"]);
const SECOND_UNITS = new Set(["s", "sec", "secs", "second", "seconds"]);

function tokenise(raw: string): string[] {
  const protectedDecimal = raw
    .normalize("NFKC")
    .replace(/[−–—]/g, "-")
    .replace(/(\d)\.(\d)/g, "$1§$2")
    .toLowerCase()
    .replace(/(\d)([a-z])/g, "$1 $2");
  return protectedDecimal
    .replace(/[^a-z0-9§-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function parseNumberAt(tokens: string[], start: number): { value: number; next: number } | null {
  let i = start;
  let sign = 1;
  if (tokens[i] === "minus" || tokens[i] === "negative" || tokens[i] === "-") { sign = -1; i += 1; }
  else if (tokens[i] === "plus" || tokens[i] === "+") { i += 1; }
  if (i >= tokens.length) return null;
  let value: number | null = null;
  const tok = tokens[i];
  if (/^\d+(?:§\d+)?$/.test(tok)) {
    value = Number(tok.replace("§", "."));
    i += 1;
  } else if (tok in TENS) {
    value = TENS[tok];
    i += 1;
    const next = tokens[i];
    if (next in ONES && ONES[next] < 10) { value += ONES[next]; i += 1; }
  } else if (tok in ONES) {
    value = ONES[tok];
    i += 1;
  } else {
    return null;
  }
  if (!Number.isFinite(value)) return null;
  // "two point five" / "2 point 5" spoken decimals.
  if (tokens[i] === "point" && value !== 0.5) {
    let digits = "";
    let j = i + 1;
    while (j < tokens.length) {
      const d = tokens[j];
      if (/^\d$/.test(d)) { digits += d; j += 1; }
      else if (d in ONES && ONES[d] < 10) { digits += String(ONES[d]); j += 1; }
      else break;
    }
    if (digits) {
      value = Number(`${Math.trunc(value)}.${digits}`);
      i = j;
    }
  }
  return { value: sign * value, next: i };
}

/** Number immediately before the token at `unitIndex`, longest match, or null. */
function numberBefore(tokens: string[], unitIndex: number): number | null {
  for (let start = Math.max(0, unitIndex - 6); start < unitIndex; start += 1) {
    const parsed = parseNumberAt(tokens, start);
    if (parsed && parsed.next === unitIndex) return parsed.value;
  }
  return null;
}

/**
 * Parses a spoken/typed physics utterance. Returns null when there is no
 * physics cue at all (so dictated equations are never captured). Quantities
 * may be digits ("2.5 kg") or words ("two kilograms", "minus six newtons",
 * "two point five seconds").
 */
export function parseSpokenPhysicsUtterance(raw: string): SpokenPhysicsRequest | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const tokens = tokenise(raw);
  if (!tokens.length) return null;
  let mass: number | null = null;
  let force: number | null = null;
  let seconds: number | null = null;
  tokens.forEach((tok, index) => {
    const before = numberBefore(tokens, index);
    if (before === null) return;
    if (KG_UNITS.has(tok)) mass = before;
    else if (NEWTON_UNITS.has(tok)) force = before;
    else if (SECOND_UNITS.has(tok)) seconds = before;
  });
  const text = ` ${tokens.join(" ")} `;
  const asksHowFar =
    /\bhow far\b/.test(text) || /\bhow fast\b/.test(text) ||
    /\bdisplacement\b/.test(text) || /\bvelocity\b/.test(text) ||
    text.includes(" how long ");
  if (mass === null && force === null && seconds === null && !asksHowFar) return null;
  return { mass, force, seconds, asksHowFar };
}

/** Parses one plain number answer (digits or words, optional metre unit). */
export function parseSpokenNumber(raw: string): number | null {
  if (typeof raw !== "string") return null;
  const tokens = tokenise(raw).filter(
    (t) => !["metre", "metres", "meter", "meters", "m", "and"].includes(t),
  );
  if (!tokens.length) return null;
  const parsed = parseNumberAt(tokens, 0);
  if (!parsed || parsed.next !== tokens.length) return null;
  return Number.isFinite(parsed.value) ? parsed.value : null;
}

/** Refusal sentence for a time outside the stage window, or null when in range. */
export function spokenSecondsRefusal(seconds: number): string | null {
  if (!Number.isFinite(seconds)) {
    return "I could not read that time. Say a number of seconds, such as 2 seconds. Nothing moved.";
  }
  if (seconds < 0) {
    return `Time ${formatNumber(seconds)} seconds is negative, and this stage starts at rest at t = 0. Ask for a time from 0 to ${MOTION_LIMITS.durationSeconds} seconds. Nothing moved.`;
  }
  if (seconds > MOTION_LIMITS.durationSeconds) {
    return `This stage shows up to ${formatNumber(MOTION_LIMITS.durationSeconds)} seconds, so t = ${formatNumber(seconds)} seconds is outside the window. Try a time up to ${formatNumber(MOTION_LIMITS.durationSeconds)} seconds, such as 2 seconds. Nothing moved.`;
  }
  return null;
}

/**
 * The value to write into the document's mass node: replace only the number
 * and keep whatever unit suffix the node already carries, so a single Term
 * holding "0 kg" becomes "3 kg" (still one mass the studio can read) while
 * the pair shape (Term "2" followed by a kg Unit node) just rewrites "2".
 */
export function massValueForNode(currentValue: string, mass: number): string {
  const text = formatNumber(mass);
  const match = /^\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)([\s\S]*)$/.exec(currentValue ?? "");
  const tail = match ? match[1] : "";
  const unitSuffix = /(kg\s*)$/i.exec(tail.trim());
  return unitSuffix ? `${text} ${unitSuffix[1].trim()}` : text;
}

/** One numeric line; the spoken explanation below uses these same figures. */
export function spokenPhysicsNumericLine(state: MotionState): string {
  return `t = ${formatNumber(state.t)} s, displacement = ${formatNumber(state.displacement)} m, position x = ${formatNumber(state.x)} m, velocity v = ${formatNumber(state.v)} m/s.`;
}

/**
 * Explains displacement, velocity and units from one analytic state, with
 * the numeric substitution spelled out. Every figure comes from
 * `motionStateAt`, so the words and the stage readout always agree.
 */
export function spokenPhysicsExplanation(params: MotionParams, state: MotionState): string {
  const a = formatNumber(params.acceleration);
  const t = formatNumber(state.t);
  return [
    `Displacement is how far the block has moved from where it started: x minus x0. Starting from rest at x0 = ${formatNumber(params.x0)} metres, after ${t} seconds the displacement is ${formatNumber(state.displacement)} metres, so the position x is ${formatNumber(state.x)} metres.`,
    `Velocity is how fast the position is changing, in metres per second. At t = ${t} seconds the velocity is ${formatNumber(state.v)} metres per second.`,
    `Units, all SI: mass in kilograms (kg), force in newtons (N = kg·m/s²), time in seconds (s), velocity in metres per second (m/s), displacement and position in metres (m).`,
    `Step by step: acceleration a = F ÷ m = ${formatNumber(params.force)} N ÷ ${formatNumber(params.mass)} kg = ${a} m/s². Velocity: v = v0 + a×t = ${formatNumber(params.v0)} + ${a}×${t} = ${formatNumber(state.v)} m/s. Displacement: ½×a×t² = 0.5×${a}×${t}² = ${formatNumber(state.displacement)} m.`,
    spokenPhysicsNumericLine(state),
  ].join(" ");
}

/** A practice time different from the one just shown, inside the window. */
export function choosePracticeSeconds(currentSeconds: number): number {
  const candidates = [3, 1, 4, 2, 5, 0.5, 6];
  return candidates.find((c) => Math.abs(c - currentSeconds) > 1e-9) ?? 1;
}

export type SpokenPractice = {
  seconds: number;
  /** Expected displacement in metres, from motionStateAt. */
  expectedDisplacement: number;
  prompt: string;
};

export function buildPracticeQuestion(params: MotionParams, currentSeconds: number): SpokenPractice {
  const seconds = choosePracticeSeconds(currentSeconds);
  const state = motionStateAt(params, seconds);
  return {
    seconds,
    expectedDisplacement: state.displacement,
    prompt: `Practice question: using this same force, how far does the block travel in ${formatNumber(seconds)} seconds? Reply with the displacement in metres.`,
  };
}

export type PracticeCheck =
  | { status: "correct"; value: number; message: string }
  | { status: "close"; value: number; message: string }
  | { status: "wrong"; value: number; expected: number; message: string }
  | { status: "unreadable"; message: string };

/**
 * Checks a spoken/typed answer tolerantly. An unreadable answer is never
 * marked wrong: speech recognition may have misheard, so the learner is
 * asked to try again instead of being graded on a guess.
 */
export function checkPracticeAnswer(raw: string, expected: number): PracticeCheck {
  const value = parseSpokenNumber(raw);
  if (value === null) {
    return {
      status: "unreadable",
      message: "I could not read that as a number of metres, so I have not marked it wrong. Try saying a number, such as 6 or six metres.",
    };
  }
  const diff = Math.abs(value - expected);
  const expectedText = formatNumber(expected);
  if (diff <= 0.011) {
    return {
      status: "correct",
      value,
      message: `Correct. The displacement is ${expectedText} metres.`,
    };
  }
  if (diff <= 0.06) {
    return {
      status: "close",
      value,
      message: `Very close. The displacement is ${expectedText} metres, so your ${formatNumber(value)} is within rounding.`,
    };
  }
  return {
    status: "wrong",
    value,
    expected,
    message: `Not quite. Hint: displacement = ½ × a × t², and it works out to ${expectedText} metres. Try the next one, or press Ask with a new time.`,
  };
}

/* ------------------------------------------------------------------ */
/* DOM binding (stub-friendly minimal element types, like motion.ts)   */
/* ------------------------------------------------------------------ */

type InputLike = {
  value: string;
  disabled: boolean;
  addEventListener(type: string, listener: (event: never) => void): void;
  removeEventListener(type: string, listener: (event: never) => void): void;
};
type ButtonLike = {
  disabled: boolean;
  addEventListener(type: string, listener: (event: never) => void): void;
  removeEventListener(type: string, listener: (event: never) => void): void;
};

export type SpokenPhysicsControls = {
  askInput: InputLike;
  askButton: ButtonLike;
  answerInput: InputLike;
  checkButton: ButtonLike;
  onAsk(text: string): void;
  onCheck(text: string): void;
};

/**
 * Wires the Ask / Check inputs and buttons. Enter in either field acts like
 * its button; nothing here moves focus, announces, or touches the document —
 * `onAsk`/`onCheck` (owned by main.ts) do that through the one speech path.
 */
export function bindSpokenPhysicsControls(opts: SpokenPhysicsControls): { destroy(): void } {
  const { askInput, askButton, answerInput, checkButton, onAsk, onCheck } = opts;
  const onAskClick = (): void => onAsk(askInput.value);
  const onCheckClick = (): void => onCheck(answerInput.value);
  const onAskKey = (event: KeyboardEvent): void => {
    if (event.key === "Enter") { event.preventDefault(); onAsk(askInput.value); }
  };
  const onAnswerKey = (event: KeyboardEvent): void => {
    if (event.key === "Enter") { event.preventDefault(); onCheck(answerInput.value); }
  };
  askButton.addEventListener("click", onAskClick as never);
  checkButton.addEventListener("click", onCheckClick as never);
  askInput.addEventListener("keydown", onAskKey as never);
  answerInput.addEventListener("keydown", onAnswerKey as never);
  return {
    destroy(): void {
      askButton.removeEventListener("click", onAskClick as never);
      checkButton.removeEventListener("click", onCheckClick as never);
      askInput.removeEventListener("keydown", onAskKey as never);
      answerInput.removeEventListener("keydown", onAnswerKey as never);
    },
  };
}
