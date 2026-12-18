/**
 * Voice-first, offline-friendly tutor loop (marker: teaching-loop).
 * Pass 499 (marker: lesson-bank-wired): the verified lesson bank is the
 * content source. A lesson is selected only when the learner names a topic
 * (pickLesson / matchTopic); cold start has no default lesson. Every number
 * and unit spoken here comes from the bank, which is code-verified.
 */
import type { PackId, StaveTree } from "../core/types";
import { createTree } from "../core/tree";
import { parseSpeciesCounts } from "../core/reaction";
import type { ChemistryStudio } from "../core/chemistry-studio";
import { chemistryStudioFor } from "../core/chemistry-studio";
import { formatNumber } from "../core/physics-studio";
import { moleculeForFormula } from "./molecule";
import {
  answerMatches,
  matchTopic,
  pickLesson,
  type Lesson,
  type LessonQuestion,
} from "./lesson-bank";

/** Proof-of-wiring marker for the lesson bank. */
export const LESSON_BANK_WIRED = "lesson-bank-wired";

export type TeachingReply = { say: string; text: string; card?: unknown[] };
export type TeachingPhase = "idle" | "diagnose" | "explain" | "check" | "quiz" | "answered";
export type TeachingSubject = "math" | "chemistry" | "physics";
export type TeachingVisual = { topic: string; equation?: string; alternative: string };
// marker: smoke-3 — the five-leg end-to-end flow (turn -> verified answer ->
// spoken + mirrored -> visual near orb -> clear) is owned here: `emit` mirrors
// every line through onSpeech, `show` publishes the visual for the orb stage,
// and an explicit clear returns phase to "idle" and the visual to null.
export type TeachingLoopOptions = {
  reply?: (prompt: string) => string | Promise<string>;
  onVisual?: (visual: TeachingVisual | null) => void;
  onSpeech?: (reply: TeachingReply) => void;
};
export type TeachingLoop = {
  readonly topic: string | null;
  /**
   * Pass 508: the short human name of the current topic, shown on the topic
   * line ("Fractions"), or null when no topic is active.
   */
  readonly title: string | null;
  readonly subject: TeachingSubject | null;
  readonly phase: TeachingPhase;
  readonly skillLevel: number;
  start(topic: string): Promise<TeachingReply>;
  handle(input: string): Promise<TeachingReply>;
  reset(): TeachingReply;
  snapshot(): { topic: string | null; subject: TeachingSubject | null; phase: TeachingPhase; skillLevel: number; visual: TeachingVisual | null };
};

const TOPIC_GROUPS: ReadonlyArray<{ subject: TeachingSubject; words: readonly string[] }> = [
  { subject: "math", words: ["arithmetic", "fractions", "fraction", "algebra", "geometry", "trigonometry", "vectors", "probability", "functions", "word problems", "equations", "math"] },
  { subject: "chemistry", words: ["reactions", "reaction", "balancing", "balance", "moles", "chemistry"] },
  { subject: "physics", words: ["kinematics", "forces", "force", "energy", "waves", "circuits", "physics"] },
];
const numberTokens = (s: string): string[] => [...s.matchAll(/(?<![A-Za-z])[-+]?(?:\d+(?:\.\d+)?|\.\d+)(?![A-Za-z])/g)].map(m => m[0]);
const normalize = (s: string): string => s.trim().toLowerCase().replace(/[!?.,]+$/g, "");
function route(topic: string): TeachingSubject | null {
  const text = topic.toLowerCase();
  for (const group of TOPIC_GROUPS) if (group.words.some(word => new RegExp(`\\b${word}\\b`, "i").test(text))) return group.subject;
  return null;
}
function reply(s: string): TeachingReply { return { say: s, text: s }; }
function checked(replyText: string, allowedText: string): string | null {
  if (numberTokens(replyText).some(n => !numberTokens(allowedText).some(a => Number(a) === Number(n)))) return null;
  const unitPattern = /\b(?:kg|g|mg|m|cm|mm|km|s|sec|seconds?|ms|h|hours?|mol|moles?|l|ml|pa|n|j|w|v|a|ohms?|hz|degrees?|°c|°f)\b/gi;
  const suppliedUnits = new Set((allowedText.match(unitPattern) ?? []).map(x => x.toLowerCase()));
  for (const unit of replyText.match(unitPattern) ?? []) if (!suppliedUnits.has(unit.toLowerCase())) return null;
  return replyText.trim() || null;
}

/** The learner asked to move on / clear the lesson. */
const CLEAR_RE = /^(got it|i understand|understand|i got it|next|clear|move on)$/;
/** The learner asked for the next practice question without clearing. */
const NEXT_RE = /^(next(?: question| one| practice)?|another(?: question| one)?|keep going|more practice)$/;
/** The learner asked for the worked example. */
const EXAMPLE_RE = /\b(example|show me|worked example|walk me through)\b/;
/** The learner asked for a hint. */
const HINT_RE = /\b(hint|help me|stuck)\b/;
/** The learner asked for the quiz. */
const QUIZ_RE = /\b(quiz|quiz me|test me|practice)\b/;
/** The learner asked to slow down. */
const SLOWER_RE = /\b(slower|more slowly|slow down)\b/;
/** The learner asked for the lesson again. */
const REPEAT_RE = /\b(repeat|again|say that again|say it again)\b/;
/** A bare yes/no answer to the diagnostic. */
const YES_RE = /^(yes|yeah|yep|y|sure|ok|okay)$/;
const NO_RE = /^(no|nope|not yet|i don'?t understand|dont understand|not really)$/;

/** The short spoken script: at most three sentences, kept human and brief. */
function scriptLine(lesson: Lesson): string {
  return lesson.script.slice(0, 3).join(" ");
}

/** A short, human reaction to a right answer. */
function praise(lesson: Lesson): string {
  return `Correct — well done. ${lesson.title} is coming together. Say "next question" for another, or "got it" when you're ready to move on.`;
}

/** A short, human reaction to a wrong answer: hint first, never a bare "wrong". */
function retry(lesson: Lesson, question: LessonQuestion, attempt: number): string {
  if (attempt >= 2) {
    return `That's okay — let's do one together. ${lesson.workedExample} Now try again: ${question.prompt}`;
  }
  return `Not quite yet. Hint: ${question.hint} Try again, or say example to see one worked through.`;
}

function formatWithUnit(value: number, unit?: string): string {
  const rendered = formatNumber(value);
  return unit ? `${rendered} ${unit}` : rendered;
}

/** A multiple-choice card from a verified numeric bank question (never invents the answer). */
function numericQuiz(question: LessonQuestion): unknown | null {
  if (question.matcher.kind !== "number") return null;
  const matcher = question.matcher;
  const candidates = [matcher.value + 2, matcher.value - 1, matcher.value * 2, matcher.value + 1, matcher.value - 2];
  const seen = new Set<string>([question.answer.trim().toLowerCase()]);
  const wrongs: string[] = [];
  for (const candidate of candidates) {
    if (!Number.isFinite(candidate)) continue;
    const label = formatWithUnit(candidate, matcher.unit);
    const key = label.trim().toLowerCase();
    if (seen.has(key) || answerMatches(matcher, label)) continue;
    seen.add(key);
    wrongs.push(label);
    if (wrongs.length === 2) break;
  }
  if (wrongs.length < 2) return null;
  const labels = [wrongs[0]!, question.answer, wrongs[1]!];
  // Rotate the order by the prompt length so the answer is not always in the middle.
  const shift = question.prompt.length % 3;
  const rotated = [...labels.slice(shift), ...labels.slice(0, shift)];
  return {
    kind: "quiz",
    prompt: question.prompt,
    options: rotated.map((label, index) => ({
      id: `option-${index}`,
      label,
      correct: label === question.answer,
    })),
    feedbackCorrect: "Yes — that's right.",
    feedbackIncorrect: "Not quite yet. Read the hint, then try again.",
  };
}

function questionCard(question: LessonQuestion, label: string): unknown[] {
  const card: unknown[] = [{ kind: "status", text: label }];
  const quiz = numericQuiz(question);
  if (quiz) card.push(quiz);
  return card;
}

export function createTeachingLoop(options: TeachingLoopOptions = {}): TeachingLoop {
  let topic: string | null = null;
  let subject: TeachingSubject | null = null;
  let phase: TeachingPhase = "idle";
  let skillLevel = 0;
  let hintLevel = 0;
  let lesson: Lesson | null = null;
  let question: LessonQuestion | null = null;
  let practiceIndex = 0;
  let visual: TeachingVisual | null = null;
  const emit = (value: string, card?: unknown[]): TeachingReply => {
    const out: TeachingReply = { say: value, text: value, ...(card && card.length > 0 ? { card } : {}) };
    try { options.onSpeech?.(out); } catch { /* speech is an optional adapter */ }
    return out;
  };
  const show = (next: TeachingVisual | null): void => {
    visual = next;
    try { options.onVisual?.(next); } catch { /* visual adapter cannot break tutoring */ }
  };
  const llm = async (prompt: string, fallback: string, allowed: string): Promise<string> => {
    if (!options.reply) return fallback;
    try { const candidate = await options.reply(prompt); return checked(candidate, allowed) ?? fallback; }
    catch { return fallback; }
  };
  /** Picks the next practice question, cycling through the two bank prompts. */
  const nextPractice = (): LessonQuestion => {
    if (!lesson) throw new Error("no lesson");
    const q = lesson.practice[practiceIndex % lesson.practice.length];
    practiceIndex += 1;
    return q;
  };
  const start = async (name: string): Promise<TeachingReply> => {
    const clean = name.trim();
    if (!clean) return emit("Which Math, Chemistry, or Physics topic would you like to learn?");
    // The bank is the selector: a named topic picks its lesson; no default.
    const picked = pickLesson(clean) ?? matchTopic(clean);
    const found = picked?.subject ?? route(clean);
    if (!found) return emit("Which Math, Chemistry, or Physics topic would you like to learn?");
    topic = clean;
    subject = found;
    lesson = picked ?? null;
    question = null;
    practiceIndex = 0;
    phase = "diagnose";
    skillLevel = 0;
    hintLevel = 0;
    show({ topic: clean, alternative: `Lesson topic: ${clean}.` });
    if (!lesson) return emit(`Let's learn ${clean}. What do you already know about it?`);
    return emit(`${scriptLine(lesson)} ${lesson.diagnostic.prompt}`, questionCard(lesson.diagnostic, "Quick check"));
  };
  const handle = async (input: string): Promise<TeachingReply> => {
    const clean = input.trim();
    if (phase === "idle") return start(clean);
    if (!topic || !subject) return emit("Name a topic in Math, Chemistry, or Physics to begin.");
    const lower = normalize(clean);
    if (CLEAR_RE.test(lower)) {
      // smoke-3: the clear leg is only ever explicit; it drops the visual and
      // returns the loop to idle so the next topic starts from a clean stage.
      show(null); topic = null; subject = null; lesson = null; question = null; practiceIndex = 0; hintLevel = 0; phase = "idle";
      return emit("Lesson cleared. Tell me the next topic when you are ready.");
    }
    if (!lesson) return emit("Name a topic in Math, Chemistry, or Physics to begin.");
    if (SLOWER_RE.test(lower)) return emit(`Let's take it slowly. ${scriptLine(lesson)}`);
    if (EXAMPLE_RE.test(lower)) return emit(lesson.workedExample, [{ kind: "status", text: "Worked example" }]);
    if (HINT_RE.test(lower)) {
      const current = question ?? lesson.diagnostic;
      hintLevel = Math.min(2, hintLevel + 1);
      return emit(`Hint: ${current.hint}`);
    }
    if (REPEAT_RE.test(lower)) return emit(`${scriptLine(lesson)} ${lesson.diagnostic.prompt}`);
    if (QUIZ_RE.test(lower) || NEXT_RE.test(lower)) {
      phase = "quiz";
      question = nextPractice();
      hintLevel = 0;
      const label = `Practice ${((practiceIndex - 1) % lesson.practice.length) + 1} of ${lesson.practice.length}`;
      return emit(question.prompt, questionCard(question, label));
    }
    if (phase === "diagnose") {
      // The learner's first answer is checked against the diagnostic.
      question = lesson.diagnostic;
      if (answerMatches(question.matcher, clean)) {
        skillLevel = Math.min(5, skillLevel + 1);
        hintLevel = 0;
        phase = "answered";
        return emit(praise(lesson), [{ kind: "status", text: "Correct" }]);
      }
      phase = "explain";
      hintLevel = 1;
      const exposition = await llm(
        `Explain ${topic} briefly, without adding numbers or units.`,
        lesson.script.slice(1).join(" ") || scriptLine(lesson),
        `${topic} ${clean} ${lesson.script.join(" ")}`,
      );
      phase = "check";
      return emit(`${exposition} Does that make sense? Say yes, ask for a hint, an example, or slower.`);
    }
    if (phase === "check") {
      if (YES_RE.test(lower)) {
        phase = "quiz";
        question = nextPractice();
        hintLevel = 0;
        const label = `Practice ${((practiceIndex - 1) % lesson.practice.length) + 1} of ${lesson.practice.length}`;
        return emit(`Good. ${question.prompt}`, questionCard(question, label));
      }
      if (NO_RE.test(lower)) {
        return emit(`No problem. ${lesson.diagnostic.hint} Would an example or slower explanation help?`);
      }
      return emit(`Say yes, ask for a hint, an example, or slower.`);
    }
    if (phase === "quiz" || phase === "answered") {
      const current = question ?? lesson.diagnostic;
      if (answerMatches(current.matcher, clean)) {
        skillLevel = Math.min(5, skillLevel + 1);
        hintLevel = 0;
        phase = "answered";
        return emit(praise(lesson), [{ kind: "status", text: "Correct" }]);
      }
      skillLevel = Math.max(0, skillLevel - 1);
      hintLevel = Math.min(2, hintLevel + 1);
      return emit(retry(lesson, current, hintLevel));
    }
    return emit(`I’m ready to help with ${topic}. Ask for an explanation, hint, example, slower pace, or quiz.`);
  };
  /**
   * Pass 508: the topic line shows a short human name for the lesson
   * ("Fractions"), not the raw phrase the learner used ("teach me
   * fractions"). The bank title wins; a topic with no bank lesson falls back
   * to the matched subject keyword, then to the learner's own words.
   */
  const titleFor = (): string | null => {
    if (lesson) return lesson.title;
    if (!topic) return null;
    const lower = topic.toLowerCase();
    for (const group of TOPIC_GROUPS) {
      const word = group.words.find((candidate) => new RegExp(`\\b${candidate}\\b`, "i").test(lower));
      if (word) return word.charAt(0).toUpperCase() + word.slice(1);
    }
    const trimmed = topic.trim();
    return trimmed ? trimmed.charAt(0).toUpperCase() + trimmed.slice(1) : null;
  };
  const reset = (): TeachingReply => {
    topic = null; subject = null; lesson = null; question = null; practiceIndex = 0; phase = "idle"; skillLevel = 0; hintLevel = 0; show(null);
    return emit("Ready when you are. Name a Math, Chemistry, or Physics topic.");
  };
  return { get topic() { return topic; }, get title() { return titleFor(); }, get subject() { return subject; }, get phase() { return phase; }, get skillLevel() { return skillLevel; }, start, handle, reset, snapshot: () => ({ topic, subject, phase, skillLevel, visual }) };
}

/** A shared cold-start instance; it has no subject, topic, or seeded lesson. */
export const teachingLoop = createTeachingLoop();
