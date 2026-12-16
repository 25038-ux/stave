/** Voice-first, offline-friendly tutor loop (marker: teaching-loop). */
import type { PackId, StaveTree } from "../core/types";
import { createTree } from "../core/tree";
import { parseSpeciesCounts } from "../core/reaction";
import type { ChemistryStudio } from "../core/chemistry-studio";
import { chemistryStudioFor } from "../core/chemistry-studio";
import { moleculeForFormula } from "./molecule";

export type TeachingReply = { say: string; text: string };
export type TeachingPhase = "idle" | "diagnose" | "explain" | "check" | "quiz" | "answered";
export type TeachingSubject = "math" | "chemistry" | "physics";
export type TeachingVisual = { topic: string; equation?: string; alternative: string };
export type TeachingLoopOptions = {
  reply?: (prompt: string) => string | Promise<string>;
  onVisual?: (visual: TeachingVisual | null) => void;
  onSpeech?: (reply: TeachingReply) => void;
};
export type TeachingLoop = {
  readonly topic: string | null;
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
function localLesson(topic: string, subject: TeachingSubject): { explanation: string; quiz: string; answer: string; hint: string } {
  if (subject === "chemistry") {
    return { explanation: `A chemical reaction rearranges atoms. In ${topic}, each element must have the same atom count on both sides.`, quiz: `What must stay the same on both sides of a reaction?`, answer: "atom counts", hint: "Count each element on each side." };
  }
  if (subject === "physics") {
    return { explanation: `${topic} describes how physical quantities relate. Start by naming what is known and what you need to find.`, quiz: `In ${topic}, what should you identify before choosing a relationship?`, answer: "known quantities", hint: "List the information given and the quantity you seek." };
  }
  return { explanation: `${topic} is easier when you identify what is known and apply one rule at a time.`, quiz: `For ${topic}, what should you identify before working?`, answer: "known information", hint: "Name what you know and what you need to find." };
}
export function createTeachingLoop(options: TeachingLoopOptions = {}): TeachingLoop {
  let topic: string | null = null;
  let subject: TeachingSubject | null = null;
  let phase: TeachingPhase = "idle";
  let skillLevel = 0;
  let local: ReturnType<typeof localLesson> | null = null;
  let visual: TeachingVisual | null = null;
  const emit = (value: string): TeachingReply => {
    const out = reply(value);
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
  const start = async (name: string): Promise<TeachingReply> => {
    const clean = name.trim();
    const found = route(clean);
    if (!clean || !found) return emit("Which Math, Chemistry, or Physics topic would you like to learn?");
    topic = clean;
    subject = found;
    local = localLesson(clean, found);
    phase = "diagnose";
    skillLevel = 0;
    show({ topic: clean, alternative: `Lesson topic: ${clean}.` });
    return emit(`Let's learn ${clean}. What do you already know about it?`);
  };
  const handle = async (input: string): Promise<TeachingReply> => {
    const clean = input.trim();
    if (phase === "idle") return start(clean);
    if (!topic || !subject || !local) return emit("Name a topic in Math, Chemistry, or Physics to begin.");
    const lower = normalize(clean);
    if (/^(got it|i understand|understand|i got it|next|clear|move on)$/.test(lower)) {
      show(null); topic = null; subject = null; local = null; phase = "idle";
      return emit("Lesson cleared. Tell me the next topic when you are ready.");
    }
    if (/\b(slower|more slowly)\b/.test(lower)) return emit(`Let's take it slowly. ${local.explanation}`);
    if (/\b(example|show me)\b/.test(lower)) return emit(`Use a case from your own work on ${topic}. Tell me the values or equation you want to explore.`);
    if (/\bhint\b/.test(lower)) return emit(local.hint);
    if (/\b(quiz|quiz me|test me)\b/.test(lower)) { phase = "quiz"; return emit(local.quiz); }
    if (phase === "diagnose") {
      phase = "explain";
      const exposition = await llm(`Explain ${topic} briefly, without adding numbers or units.`, local.explanation, `${topic} ${clean}`);
      phase = "check";
      return emit(`${exposition} Does that make sense? Say yes, ask for a hint, an example, or slower.`);
    }
    if (phase === "quiz") {
      const answer = normalize(clean);
      const correct = answer.includes(local.answer) || (subject === "chemistry" && /atoms|atom count/.test(answer)) || (subject === "physics" && /known|given/.test(answer)) || (subject === "math" && /know|information/.test(answer));
      if (correct) { skillLevel = Math.min(5, skillLevel + 1); phase = "answered"; return emit("Correct. You identified the key idea. Say got it to clear this visual and move on."); }
      skillLevel = Math.max(0, skillLevel - 1);
      return emit(`Not quite. Hint: ${local.hint} Try the answer again.`);
    }
    if (phase === "answered") return emit("Say got it to move on, or ask for another quiz.");
    if (/^(yes|yeah|yep|no|not yet|i don't understand|dont understand)$/.test(lower)) {
      if (lower.startsWith("y") ) { phase = "quiz"; return emit(`Good. ${local.quiz}`); }
      return emit(`No problem. ${local.hint} Would an example or slower explanation help?`);
    }
    return emit(`I’m ready to help with ${topic}. Ask for an explanation, hint, example, slower pace, or quiz.`);
  };
  const reset = (): TeachingReply => { topic = null; subject = null; local = null; phase = "idle"; skillLevel = 0; show(null); return emit("Ready when you are. Name a Math, Chemistry, or Physics topic."); };
  return { get topic() { return topic; }, get subject() { return subject; }, get phase() { return phase; }, get skillLevel() { return skillLevel; }, start, handle, reset, snapshot: () => ({ topic, subject, phase, skillLevel, visual }) };
}

/** A shared cold-start instance; it has no subject, topic, or seeded lesson. */
export const teachingLoop = createTeachingLoop();
