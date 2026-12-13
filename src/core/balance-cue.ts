import type { StaveTree } from "./types";
import type { ReactionBalance } from "./reaction";
import { balanceReaction } from "./reaction";
import type { Tone } from "./sonify";
import { SONIFY_LIMITS, clampFrequency } from "./sonify";

/**
 * Audible atom-count check for a reaction (Pass 101, F053-1 minimal).
 *
 * F053-1 asks for a rhythmic, non-visual verification of a balanced equation.
 * Until now a balanced reaction was only *silent*: validation speaks when atoms
 * differ (src/core/validate.ts, chem-reaction-unbalanced) and says nothing when
 * they agree, so "no warning" was the only evidence of balance, and per-element
 * counts had to be read off the tree. This module compiles one deterministic
 * cue: per element, `n` low pulses for the left count, then `n` high pulses for
 * the right count, then one short marker (a high note for balanced, two low
 * notes for not balanced). Equal counts therefore sound equal, a mismatch is
 * audible as two different pulse counts, and the exact numbers are always
 * spoken and shown as well, never only implied by rhythm.
 *
 * Pulse counts are capped: a rhythm that claims 8 pulses for 12 atoms would be
 * worse than no rhythm, so when any per-side count exceeds `maxPulses` the
 * tones are withheld and the speech line says so. The cue is a supplement to
 * exact numbers, not a replacement; the frequencies are engineering defaults,
 * not validated optima.
 */

export const BALANCE_CUE = {
  /** Left-hand (reactant) pulse pitch. */
  leftHz: 620,
  /** Right-hand (product) pulse pitch; higher so the side is audible. */
  rightHz: 880,
  /** One high note closes a balanced set. */
  balancedMarkerHz: 1320,
  /** Two low notes close an unbalanced set; both under the pulse band. */
  unbalancedMarkerHz: 440,
  /** Gap between pulses inside one side's count. */
  pulseGapMs: 130,
  /** Gap between the left count and the right count of one element. */
  sideGapMs: 320,
  /** Gap between two elements. */
  elementGapMs: 520,
  /** Gap before the closing marker. */
  markerGapMs: 380,
  /**
   * Largest per-side count the rhythm represents. Above this the tones are
   * withheld rather than under-counting; the numbers are still spoken.
   */
  maxPulses: 8,
  pulseGain: 0.7,
  markerGain: 0.9,
} as const;

export type BalanceCue = {
  /** Ordered tone schedule; empty when the rhythm is withheld. */
  tones: Tone[];
  /** One spoken sentence: verdict, every element's two counts, then detail. */
  speech: string;
  /** Compact visible form for the status line and mirror. */
  readout: string;
  balanced: boolean;
  /** Element symbols compared, sorted. */
  elements: string[];
  /** False when a count exceeded `maxPulses`, so no rhythm is played. */
  rhythmPlayed: boolean;
};

/** Elements present on either side, sorted; never mutates the input. */
function symbolsOf(balance: ReactionBalance): string[] {
  return [...new Set([...Object.keys(balance.left), ...Object.keys(balance.right)])].sort();
}

function countOf(counts: Record<string, number>, symbol: string): number {
  const value = counts[symbol];
  return Number.isFinite(value) ? (value as number) : 0;
}

function pulse(frequencyHz: number, startMs: number, gain: number, index: number): Tone {
  return {
    index,
    startMs,
    frequencyHz: clampFrequency(frequencyHz),
    pan: 0,
    gain,
  };
}

/**
 * Builds the cue for an already-computed balance. Pure and deterministic: the
 * same balance always yields the same speech and the same millisecond schedule.
 */
export function compileBalanceCue(balance: ReactionBalance): BalanceCue {
  const elements = symbolsOf(balance);
  const balanced = balance.mismatched.length === 0;
  const counts = elements.map((symbol) => ({
    symbol,
    left: countOf(balance.left, symbol),
    right: countOf(balance.right, symbol),
  }));
  const largest = counts.reduce((max, entry) => Math.max(max, entry.left, entry.right), 0);
  const rhythmPlayed = counts.length > 0 && largest <= BALANCE_CUE.maxPulses;

  let detail = "";
  if (!balanced) {
    detail = ` ${balance.mismatched
      .map((symbol) => `Element ${symbol} is not balanced.`)
      .join(" ")}`;
  }
  const withheld = rhythmPlayed
    ? ""
    : largest > BALANCE_CUE.maxPulses
      ? ` The pulse rhythm is skipped because a count is above ${BALANCE_CUE.maxPulses}.`
      : "";

  const numbers = counts.map((entry) => `${entry.symbol}: left ${entry.left}, right ${entry.right}`).join(". ");
  const speech = counts.length === 0
    ? "This reaction has no atoms to compare, so there is no atom-count cue."
    : `Atom counts ${balanced ? "balance" : "do not balance"}. ${numbers}.${detail}${withheld}`;

  const readout = counts.length === 0
    ? "no atom counts · not a readable reaction"
    : `${counts
        .map((entry) => `${entry.symbol} ${entry.left} ${entry.left === entry.right ? "=" : "≠"} ${entry.right}`)
        .join(" · ")} · ${balanced ? "balanced" : "not balanced"}${
        rhythmPlayed ? "" : ` · rhythm skipped (count above ${BALANCE_CUE.maxPulses})`
      }`;

  if (!rhythmPlayed) {
    return { tones: [], speech, readout, balanced, elements, rhythmPlayed };
  }

  const tones: Tone[] = [];
  let cursor = 0;
  let index = 0;
  for (const entry of counts) {
    for (let pulseIndex = 0; pulseIndex < entry.left; pulseIndex += 1) {
      tones.push(pulse(BALANCE_CUE.leftHz, cursor, BALANCE_CUE.pulseGain, index++));
      cursor += BALANCE_CUE.pulseGapMs;
    }
    cursor += BALANCE_CUE.sideGapMs;
    for (let pulseIndex = 0; pulseIndex < entry.right; pulseIndex += 1) {
      tones.push(pulse(BALANCE_CUE.rightHz, cursor, BALANCE_CUE.pulseGain, index++));
      cursor += BALANCE_CUE.pulseGapMs;
    }
    cursor += BALANCE_CUE.elementGapMs;
  }

  // The last element already paid the element gap; the marker only needs its
  // own shorter lead-in so the closing verdict is clearly separated.
  cursor = cursor - BALANCE_CUE.elementGapMs + BALANCE_CUE.markerGapMs;
  if (balanced) {
    tones.push(pulse(BALANCE_CUE.balancedMarkerHz, cursor, BALANCE_CUE.markerGain, index++));
  } else {
    tones.push(pulse(BALANCE_CUE.unbalancedMarkerHz, cursor, BALANCE_CUE.markerGain, index++));
    tones.push(
      pulse(
        BALANCE_CUE.unbalancedMarkerHz,
        cursor + BALANCE_CUE.pulseGapMs,
        BALANCE_CUE.markerGain,
        index++,
      ),
    );
  }

  return { tones, speech, readout, balanced, elements, rhythmPlayed };
}

/**
 * Cue for a whole document, or null when it is not a readable one-arrow
 * reaction (the same refusal rule as validation, so the cue can never claim a
 * balance the warning would deny).
 */
export function balanceCueFor(tree: StaveTree): BalanceCue | null {
  const balance = balanceReaction(tree);
  return balance ? compileBalanceCue(balance) : null;
}

/**
 * Visible ledger line for a document the parser cannot read as a one-arrow
 * reaction. Shared with the click path so the two can never disagree.
 */
export const BALANCE_CUE_UNREADABLE = "no atom counts · not a one-arrow reaction";

/**
 * Pass 179: the ledger line for a document, whether or not a cue is sounding.
 *
 * The click path used to be the only writer of `#balance-readout`, so after an
 * edit the line kept the counts of the document B was pressed on. Computing the
 * sentence from the tree makes the visible tally a function of the current
 * document instead of a snapshot, and a document that stops being a reaction
 * says so rather than keeping the last numbers.
 */
export function balanceReadoutFor(tree: StaveTree): string {
  const cue = balanceCueFor(tree);
  return cue ? cue.readout : BALANCE_CUE_UNREADABLE;
}

/** Deliberate refusal for documents the parser cannot read as a reaction. */
export const BALANCE_CUE_REFUSAL =
  "No atom counts to compare: this document is not a one-arrow reaction. Put reactants, an arrow, then products, or load the chemistry example.";

/** Every pitch the cue can sound stays inside the shared sonification band. */
export const BALANCE_CUE_FREQUENCIES = [
  BALANCE_CUE.leftHz,
  BALANCE_CUE.rightHz,
  BALANCE_CUE.balancedMarkerHz,
  BALANCE_CUE.unbalancedMarkerHz,
].every(
  (hz) => hz >= SONIFY_LIMITS.minHz && hz <= SONIFY_LIMITS.maxHz,
);
