import { elementNameFor } from "../core/elements";
import {
  CHEMISTRY_STUDIO_REFUSAL,
  speciesPhrase,
  type ChemistryStudio,
} from "../core/chemistry-studio";
import { moleculeForFormula, moleculeRefusal, type MoleculeModel } from "./molecule";

/**
 * Pass 353: spoken chemistry against the real reaction studio and molecule
 * viewer. A learner who cannot see the canvas can still show water, hear its
 * bent shape, walk its atoms, balance the reaction, ask for a hint and take a
 * quiz — every sentence here is derived from `chemistryStudioFor` (the same
 * reader the studio panel renders) or from `moleculeForFormula` (the same
 * modelled structures the viewer draws), so the spoken answer can never drift
 * from what the panel counts or the canvas shows. Unknown species are refused
 * in words; nothing is invented. This module binds controls only: it never
 * focuses, announces or edits — the caller in main.ts owns the single speech
 * path, exactly as the spoken-physics module does for the motion stage.
 */

export type SpokenChemistryAction =
  | "show"
  | "describe"
  | "next-atom"
  | "previous-atom"
  | "selected-atom"
  | "rotate"
  | "balance"
  | "hint"
  | "quiz";

export type SpokenChemistryRequest = {
  action: SpokenChemistryAction;
  /** Normalised formula ("H2O"), or null when the phrase names none. */
  formula: string | null;
  direction?: "left" | "right" | "up" | "down";
};

const NAME_FORMULAS: ReadonlyArray<{ words: string; formula: string }> = [
  { words: "carbon dioxide", formula: "CO2" },
  { words: "water", formula: "H2O" },
  { words: "hydrogen", formula: "H2" },
  { words: "oxygen", formula: "O2" },
  { words: "methane", formula: "CH4" },
];

/** "co2" -> "CO2" when every symbol is a real element; otherwise null. */
function formulaFromToken(token: string): string | null {
  const upper = token.toUpperCase();
  if (!/^(?:[A-Z][a-z]?\d+)+$/.test(upper)) return null;
  const parts = [...upper.matchAll(/([A-Z][a-z]?)(\d+)/g)];
  if (parts.length === 0) return null;
  for (const part of parts) {
    if (!elementNameFor(part[1]!)) return null;
  }
  return parts.map((part) => `${part[1]}${part[2]}`).join("");
}

function formulaIn(text: string): string | null {
  for (const { words, formula } of NAME_FORMULAS) {
    if (new RegExp(`\\b${words}\\b`).test(text)) return formula;
  }
  for (const token of text.split(/\s+/)) {
    const formula = formulaFromToken(token);
    if (formula) return formula;
  }
  return null;
}

/**
 * Parses one typed or spoken chemistry utterance. Whole-phrase anchored
 * action words only, so a dictated equation is never captured; unknown
 * actions return null and the caller refuses without touching the document.
 */
export function parseSpokenChemistryUtterance(raw: string): SpokenChemistryRequest | null {
  const s = raw
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[–—−]/g, "-")
    .replace(/[.,!?;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:(?:hey|ok|okay)\s+)?stave(?:,\s*|\s+)/, "")
    .replace(/^(?:please\s+)+/, "")
    .replace(/\s+please$/, "")
    .trim();
  if (!s) return null;
  const formula = formulaIn(s);

  if (/\bselected atom\b/.test(s) || /^what atom/.test(s) || /^which atom/.test(s)) {
    return { action: "selected-atom", formula };
  }
  if (/\b(previous|prev|last)\b[^.]{0,24}\batoms?\b/.test(s) || /\bgo back\b[^.]{0,16}\batom\b/.test(s)) {
    return { action: "previous-atom", formula };
  }
  if (
    /\b(next|following|traverse|walk through|step through|move through)\b[^.]{0,24}\batoms?\b/.test(s) ||
    /^traverse atoms?$/.test(s)
  ) {
    return { action: "next-atom", formula };
  }
  if (/\bhint\b/.test(s) || /help me balance/.test(s) || /how do i balance/.test(s)) {
    return { action: "hint", formula };
  }
  if (/\bbalanced\b/.test(s)) {
    return { action: "hint", formula };
  }
  if (/\bquiz\b/.test(s) || /ask me a question/.test(s) || /test me/.test(s) || /practice question/.test(s)) {
    return { action: "quiz", formula };
  }
  if (/\bbalance\b/.test(s)) {
    return { action: "balance", formula };
  }
  if (/^(?:rotate|turn|spin|tilt)\b/.test(s)) {
    const direction = /\b(left|right|up|down)\b/.exec(s)?.[1] as
      | "left"
      | "right"
      | "up"
      | "down"
      | undefined;
    return { action: "rotate", formula, direction: direction ?? "right" };
  }
  if (/describe|shape|explain|tell me about/.test(s) || /^what (?:is )?(?:the )?molecule/.test(s)) {
    return { action: "describe", formula };
  }
  if (/\b(show|display|load|open|select|look at|draw|build|make)\b/.test(s)) {
    return { action: "show", formula };
  }
  if (formula) {
    return { action: "show", formula };
  }
  return null;
}

/** One sentence naming a species' atoms in one molecule, e.g. "2 hydrogen, 1 oxygen". */
function atomsSentence(species: ChemistryStudio["species"][number]): string {
  return species.atoms
    .map((atom) => `${atom.count} ${elementNameFor(atom.symbol) ?? atom.symbol}`)
    .join(", ");
}

/**
 * The spoken description of one species in the current reaction: its modelled
 * shape where this viewer knows one, plus how it appears in the equation. A
 * formula that is not a species, or a species with no known structure, is
 * refused in words instead of being described from a guessed geometry.
 */
export function describeSpeciesSentence(
  studio: ChemistryStudio | null,
  formula: string | null,
  current?: MoleculeModel | null,
): string {
  if (!studio) return `${CHEMISTRY_STUDIO_REFUSAL} Nothing changed.`;
  if (formula) {
    const key = formula.trim().toUpperCase();
    const species = studio.species.find((entry) => entry.formula === key);
    if (!species) {
      return `${key} is not a species in this reaction (${studio.equation}), so there is no ${key} molecule to show. Nothing changed.`;
    }
    const model = moleculeForFormula(key);
    if (!model) return moleculeRefusal(key);
    return `${model.display}: ${model.speech} In this reaction it is ${speciesPhrase(species)}, coefficient ${species.coefficient}: one molecule holds ${atomsSentence(species)}.`;
  }
  const model = current ?? null;
  if (model) {
    const species = studio.species.find((entry) => entry.formula === model.formula);
    const where = species
      ? ` In this reaction it is ${speciesPhrase(species)}, coefficient ${species.coefficient}.`
      : "";
    return `${model.display}: ${model.speech}${where}`;
  }
  const modelled = studio.species.find((entry) => moleculeForFormula(entry.formula));
  if (modelled) return describeSpeciesSentence(studio, modelled.formula);
  return `No species in this reaction (${studio.equation}) has a 3D model here. ${moleculeRefusal(studio.species[0]?.formula ?? "this species")}`;
}

/** The shape sentence for a modelled molecule, built only from its constants. */
export function describeShapeSentence(model: MoleculeModel): string {
  const angle =
    model.bondAngleDeg !== null
      ? ` The angle at the centre atom is ${model.bondAngleDeg} degrees, which is what makes it ${model.shape} rather than linear.`
      : "";
  const bonds = model.bonds
    .map(
      (bond) =>
        `${model.atoms[bond.a - 1]?.symbol ?? bond.a}-${model.atoms[bond.b - 1]?.symbol ?? bond.b} ${bond.order === 2 ? "double bond" : "bond"} ${bond.lengthAngstrom} angstroms`,
    )
    .join(", ");
  return `${model.commonName}, ${model.formula}, is ${model.shape}: ${bonds}.${angle}`;
}

/** Sentence for one atom position (1-based) of a modelled molecule. */
export function describeAtomAt(model: MoleculeModel, position: number): string {
  const total = model.atoms.length;
  const atom = model.atoms[position - 1];
  if (!atom) {
    return `Atom ${position} does not exist: ${model.display} has ${total} atom${total === 1 ? "" : "s"}. Nothing changed.`;
  }
  const name = elementNameFor(atom.symbol) ?? atom.symbol;
  const bonds = model.bonds.filter((bond) => bond.a === position || bond.b === position);
  const bondText =
    bonds.length === 0
      ? " It has no bond in this model."
      : ` ${bonds
          .map((bond) => {
            const other = model.atoms[(bond.a === position ? bond.b : bond.a) - 1];
            return `bonded to ${other ? (elementNameFor(other.symbol) ?? other.symbol) : "an atom"} by a ${bond.order === 2 ? "double" : "single"} bond, ${bond.lengthAngstrom} angstroms`;
          })
          .join("; ")}.`;
  return `Atom ${position} of ${total} in ${model.display}: ${name} (${atom.symbol}).${bondText}`;
}

/** Next atom position when stepping, wrapping at both ends as the viewer does. */
export function nextAtomPosition(model: MoleculeModel, current: number, delta: 1 | -1): number {
  const total = Math.max(1, model.atoms.length);
  return ((((current - 1 + delta) % total) + total) % total) + 1;
}

/** Balance verdict plus guidance for the current reaction, or the refusal. */
export function balanceSentence(studio: ChemistryStudio | null): string {
  if (!studio) return `${CHEMISTRY_STUDIO_REFUSAL} Nothing changed.`;
  return `${studio.verdict}. ${studio.guidance.join(" ")}`.trim();
}

/** The actionable hint line(s) for the current reaction, or the refusal. */
export function hintSentence(studio: ChemistryStudio | null): string {
  if (!studio) return CHEMISTRY_STUDIO_REFUSAL;
  if (studio.balanced) {
    return `This reaction already balances: ${studio.equation}. Try "quiz me" to test the counts, or change a coefficient and ask for a hint again.`;
  }
  return studio.guidance.join(" ");
}

export type SpokenChemistryQuiz = {
  kind: "element-count";
  element: string;
  elementName: string;
  side: "left";
  expected: number;
  equation: string;
  prompt: string;
};

/**
 * Deterministic quiz from the live studio: the first element alphabetically,
 * counted on the left side. No randomness, so the same reaction always asks
 * the same question and the answer is the studio's own count.
 */
export function buildChemistryQuiz(studio: ChemistryStudio | null): SpokenChemistryQuiz | null {
  if (!studio) return null;
  const row = studio.atoms[0];
  if (!row) return null;
  const elementName = elementNameFor(row.symbol) ?? row.symbol;
  return {
    kind: "element-count",
    element: row.symbol,
    elementName,
    side: "left",
    expected: row.left,
    equation: studio.equation,
    prompt: `Quiz: in ${studio.equation}, how many ${elementName} atoms are on the left? Answer with a number, then use Check answer.`,
  };
}

const ONES: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, a: 1, an: 1,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90,
};

/** Reads a typed or spoken quiz answer as a number, or null when unreadable. */
export function parseChemistryAnswer(raw: string): number | null {
  const tokens = raw
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[.,!?;:]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return null;
  const first = tokens[0]!;
  if (/^-?\d+(?:\.\d+)?$/.test(first)) return Number(first);
  if (first === "minus" || first === "negative") {
    const rest = parseChemistryAnswer(tokens.slice(1).join(" "));
    return rest === null ? null : -rest;
  }
  if (first in TENS) {
    const rest = tokens[1] && tokens[1] in ONES ? ONES[tokens[1]]! : 0;
    return TENS[first]! + rest;
  }
  if (first in ONES) return ONES[first]!;
  return null;
}

export type ChemistryCheck = {
  ok: "correct" | "wrong" | "unreadable";
  message: string;
};

/**
 * Marks a quiz answer. An unreadable answer — or checking before any question
 * was asked — is never marked wrong: the learner is invited to answer again
 * with just the number.
 */
export function checkChemistryAnswer(raw: string, quiz: SpokenChemistryQuiz | null): ChemistryCheck {
  if (!quiz) {
    return {
      ok: "unreadable",
      message: "Ask for a quiz question first, then check your answer. I have not marked anything wrong.",
    };
  }
  const value = parseChemistryAnswer(raw);
  if (value === null) {
    return {
      ok: "unreadable",
      message: `I could not hear a number in "${raw.trim()}", so I have not marked it wrong. Answer with just the number of ${quiz.elementName} atoms on the left.`,
    };
  }
  if (value === quiz.expected) {
    return {
      ok: "correct",
      message: `Correct: there are ${quiz.expected} ${quiz.elementName} atoms on the left. Ask for another quiz, or change a coefficient and try again.`,
    };
  }
  return {
    ok: "wrong",
    message: `Not correct: there are ${quiz.expected} ${quiz.elementName} atoms on the left, and you answered ${value}. Listen to the hint, then try "quiz me" again.`,
  };
}

export interface SpokenChemistryControls {
  askInput: HTMLInputElement;
  askButton: HTMLButtonElement;
  answerInput: HTMLInputElement;
  checkButton: HTMLButtonElement;
  onAsk: (text: string) => void;
  onCheck: (text: string) => void;
}

/**
 * Binds Ask/Check buttons and Enter in either field, mirroring the spoken
 * physics binder: Enter acts exactly like the button and is prevented from
 * submitting anything else. It never focuses or announces — main.ts does.
 */
export function bindSpokenChemistryControls(opts: SpokenChemistryControls): { destroy(): void } {
  const { askInput, askButton, answerInput, checkButton, onAsk, onCheck } = opts;
  const onAskClick = (): void => onAsk(askInput.value);
  const onCheckClick = (): void => onCheck(answerInput.value);
  const onAskKey = (event: KeyboardEvent): void => {
    if (event.key === "Enter") {
      event.preventDefault();
      onAsk(askInput.value);
    }
  };
  const onAnswerKey = (event: KeyboardEvent): void => {
    if (event.key === "Enter") {
      event.preventDefault();
      onCheck(answerInput.value);
    }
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
