/**
 * Pass 389: STAVE's teaching brain (marker: tutor-agent).
 *
 * Owner order, 16 Dec 2026: "everything in stave done by its agent should be
 * backed by an LLM". Before this module the tutor panel was static text and its
 * Why / Hint / Quiz controls were inert. Now every one of them asks a model,
 * and the model is grounded in facts the app already computed.
 *
 * Pass 169: the tutor is a warm, caring voice — like a patient parent — and the
 * learner's actual question always outranks whatever happens to be on screen.
 *
 * The model never speaks unchecked:
 * - It must return one JSON object: {say, question?, answer?}.
 * - `say` is one or two sentences, no markdown, no provider name.
 * - For screen-grounded intents (explain, why, hint, quiz) every digit it says
 *   must already appear in the learner's question or the app's own description
 *   of the document; an invented number is rejected and the deterministic local
 *   sentence answers instead. Free-form `question` turns may compute freely.
 * - A quiz only ships if it has a question and an expected answer; the answer is
 *   compared in code, never judged by the model.
 *
 * The brain holds the last few turns so "why?" and "and that?" refer to the
 * conversation, not to a blank slate. History resets when the screen changes so
 * a previous equation never hijacks the next question.
 */
import type { ModelReply, ModelRequest, ModelRouter } from "./model-router";

export type TutorIntent = "explain" | "why" | "hint" | "quiz" | "question";

export interface TutorContext {
  /** What the app shows the learner, e.g. "2x² + 3x − 5 = 0". */
  display: string;
  /** The app's own sentence about the document, already computed locally. */
  summary: string;
  /** "math" | "chemistry" | "physics" | "unknown" */
  subject: string;
}

export interface TutorTurn {
  role: "user" | "assistant";
  text: string;
}

export interface TutorAnswer {
  say: string;
  question?: string;
  expected?: string;
  source: "model" | "local";
}

export interface TutorBrain {
  ask(intent: TutorIntent, utterance: string, context: TutorContext): Promise<TutorAnswer>;
  history(): readonly TutorTurn[];
  reset(): void;
}

export interface TutorBrainOptions {
  router: Pick<ModelRouter, "ask">;
  /** Deterministic sentence used when the model is down or unchecked. */
  local?: (intent: TutorIntent, context: TutorContext) => string;
  maxHistory?: number;
}

const MAX_HISTORY = 8;
const MAX_SAY = 320;
const PROVIDER_NAME = /\b(?:opencode|ember|nemotron|gemini|groq|openrouter|noesis|minimax|deepseek)\b/i;
const MARKDOWN = /[*_`#>]|\n/;

/** Intents that must stay grounded in the numbers already on screen. */
const DOC_GROUNDED: ReadonlySet<TutorIntent> = new Set(["explain", "why", "hint", "quiz"]);

const SUBJECT_LABEL: Record<string, string> = {
  algebra: "maths",
  math: "maths",
  maths: "maths",
  mathematics: "maths",
  chem: "chemistry",
  chemistry: "chemistry",
  mech: "physics",
  mechanics: "physics",
  physics: "physics",
};

/** Maps the app's short pack ids to the subject names the prompt promises. */
export function subjectLabel(raw: string): string {
  return SUBJECT_LABEL[(raw ?? "").trim().toLowerCase()] ?? "general";
}

export const TUTOR_SYSTEM_PROMPT = [
  "You are STAVE, a warm, caring voice tutor for a blind learner. You care about this learner like a patient parent: steady, encouraging, honest, never condescending.",
  'Output ONE JSON object and nothing else, no code fence: {"say":"...","question":"...","answer":"..."}',
  "How to answer:",
  "- Answer the learner's actual question first, in your first sentence. LEARNER is the priority. FACTS and APP SUMMARY describe the screen and may be stale or unrelated; use them only when they help the question, and never let them replace the answer.",
  "- TASK tells you what is needed: question means anything the learner asks, including general knowledge and study advice. explain, why, hint and quiz are about the line on screen.",
  "- If asked how to learn, revise, focus or cope, give one or two practical, specific tips. If the learner says I don't know, is frustrated or discouraged, reassure them warmly and offer one small next step.",
  "- Never lecture, moralise or add unrequested tips. Say only what the question needs.",
  '- say: at most two short spoken sentences, under 40 words. No markdown, bullet lists, emoji, symbols or dashes. Write maths plainly, like "x squared" or "2x".',
  "- Use the learner's name only if the learner wrote it in this conversation.",
  "- For explain, why, hint and quiz, use only numbers already present in FACTS, APP SUMMARY or LEARNER. For question you may compute freely and must give the correct answer.",
  "- Ask at most one short check question, at most once, and only when it helps. Leave question and answer empty unless TASK is quiz.",
  "- For quiz, question must end with ? and answer must be one number or word.",
  "- Never name a model, provider or server. Never say you are an AI.",
].join("\n");

/** Extracts the first balanced JSON object, tolerating fences and prose. */
export function parseModelJson(raw: string): Record<string, unknown> | null {
  if (typeof raw !== "string") return null;
  const start = raw.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < raw.length; index += 1) {
    const char = raw[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          const value = JSON.parse(raw.slice(start, index + 1));
          return value && typeof value === "object" && !Array.isArray(value)
            ? (value as Record<string, unknown>)
            : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function sentence(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value
    .replace(/```/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:stave|tutor|assistant)\s*[:,-]\s*/i, "");
  if (text === "") return null;
  if (MARKDOWN.test(text)) return null;
  if (PROVIDER_NAME.test(text)) return null;
  return text.length > MAX_SAY ? text.slice(0, MAX_SAY).replace(/[,;:\s]+\S*$/, "") + "." : text;
}

/** Every number the learner or the app has already stated. */
export function allowedNumbers(context: TutorContext, utterance: string): Set<string> {
  const source = `${context.display} ${context.summary} ${utterance}`;
  const out = new Set<string>();
  for (const match of source.matchAll(/-?\d+(?:\.\d+)?/g)) out.add(normaliseNumber(match[0]));
  return out;
}

function normaliseNumber(value: string): string {
  const number = Number(value.replace("−", "-"));
  if (!Number.isFinite(number)) return value;
  return String(number);
}

/** Numbers the model would state that the app did not supply. */
export function inventedNumbers(say: string, allowed: Set<string>): string[] {
  const bad: string[] = [];
  for (const match of say.matchAll(/-?\d+(?:\.\d+)?/g)) {
    if (!allowed.has(normaliseNumber(match[0]))) bad.push(match[0]);
  }
  return bad;
}

/** Deterministic answer comparison for a quiz. Accepts "−2", "-2", "2.0", "2". */
export function checkAnswer(expected: string, given: string): boolean | null {
  const clean = (value: string) => value.replace(/[−–—]/g, "-").replace(/\s+/g, "").toLowerCase();
  const left = clean(expected);
  const right = clean(given);
  if (left === "" || right === "") return null;
  const leftNumber = Number(left);
  const rightNumber = Number(right);
  if (Number.isFinite(leftNumber) && Number.isFinite(rightNumber)) {
    return Math.abs(leftNumber - rightNumber) <= 1e-9;
  }
  return left === right;
}

/** Local fallback lines shared with the tutor panel and the model router. */
export const TUTOR_LOCAL_LINES = {
  hint: "Take it one small step at a time. Read the line on screen, then tell me which part feels unclear.",
  quiz: "I couldn't build a quiz from this line yet. Ask me to explain it first, then say quiz me.",
  explain: "Show me an equation and ask why it behaves that way. I'll walk through it with you, one short step at a time.",
  why: "Show me an equation and ask why it behaves that way. I'll walk through it with you, one short step at a time.",
  question: "I'm sorry, I didn't quite catch that. Say it once more, or ask me another way. I'm right here.",
} as const;

function defaultLocal(intent: TutorIntent, context: TutorContext): string {
  const summary = context.summary.trim();
  if ((intent === "explain" || intent === "why") && summary !== "") return summary;
  return TUTOR_LOCAL_LINES[intent] ?? TUTOR_LOCAL_LINES.question;
}

export function createTutorBrain(options: TutorBrainOptions): TutorBrain {
  const maxHistory = Math.max(2, options.maxHistory ?? MAX_HISTORY);
  const local = options.local ?? defaultLocal;
  let turns: TutorTurn[] = [];
  let lastDisplay: string | null = null;

  function localAnswer(intent: TutorIntent, context: TutorContext): TutorAnswer {
    let text = "";
    try {
      text = local(intent, context);
    } catch {
      text = "";
    }
    const say = sentence(text) ?? defaultLocal(intent, context);
    return { say, source: "local" };
  }

  // typed-turn-resilient: the router aborts an in-flight ask when a newer turn
  // starts (cancelAll at the top of ask()), so a superseded turn can reject with
  // RouterCancelledError. The whole body is wrapped so brain.ask never rejects
  // and always yields an intent-appropriate grounded sentence instead of the
  // panel's "could not reach the tutor" fallback.
  async function ask(intent: TutorIntent, utterance: string, context: TutorContext): Promise<TutorAnswer> {
    try {
      return await askInner(intent, utterance, context);
    } catch {
      return localAnswer(intent, context);
    }
  }

  async function askInner(intent: TutorIntent, utterance: string, context: TutorContext): Promise<TutorAnswer> {
    const spoken = typeof utterance === "string" ? utterance.trim() : "";
    // A new equation starts a new conversation: the previous line's history
    // must not leak into the next question. Empty display (cold start) keeps
    // whatever is already there.
    const display = (context.display ?? "").trim();
    if (lastDisplay !== null && display !== lastDisplay) turns = [];
    if (display !== "") lastDisplay = display;
    const summary = (context.summary ?? "").trim();
    const allowed = allowedNumbers(context, spoken);
    const lines = [`TASK: ${intent}`, `SUBJECT: ${subjectLabel(context.subject)}`];
    if (display !== "") lines.push(`FACTS (screen, may be stale): ${display}`);
    if (summary !== "") lines.push(`APP SUMMARY (screen, may be stale): ${summary}`);
    lines.push(`LEARNER: ${spoken === "" ? "(silence)" : spoken}`);
    const request: ModelRequest = {
      messages: [
        { role: "system", text: TUTOR_SYSTEM_PROMPT },
        ...turns.map((turn) => ({ role: turn.role, text: turn.text })),
        { role: "user", text: lines.join("\n") },
      ],
      maxTokens: intent === "quiz" ? 260 : 180,
    };

    let reply: ModelReply;
    try {
      reply = await options.router.ask(request);
    } catch {
      return localAnswer(intent, context);
    }
    // The router falls back to its own neutral sentence; the brain's local
    // answer is written for this intent and this document, so prefer it.
    if (reply.local) return localAnswer(intent, context);

    const parsed = parseModelJson(reply.text);
    if (!parsed) return localAnswer(intent, context);
    const say = sentence(parsed.say);
    if (!say) return localAnswer(intent, context);
    // Screen-grounded intents must not invent numbers. Free-form questions may
    // compute ("the derivative of x squared is 2x") and keep their answer.
    if (DOC_GROUNDED.has(intent) && inventedNumbers(say, allowed).length > 0) return localAnswer(intent, context);

    let question: string | undefined;
    let expected: string | undefined;
    if (intent === "quiz") {
      question = sentence(parsed.question) ?? undefined;
      if (!question || !question.endsWith("?")) return localAnswer(intent, context);
      const rawAnswer = typeof parsed.answer === "number" ? String(parsed.answer) : parsed.answer;
      if (typeof rawAnswer !== "string" || rawAnswer.trim() === "") return localAnswer(intent, context);
      expected = rawAnswer.trim();
      if (inventedNumbers(expected, allowed).length > 0) return localAnswer(intent, context);
    }

    const answer: TutorAnswer = { say, source: reply.local ? "local" : "model" };
    if (question) answer.question = question;
    if (expected) answer.expected = expected;

    const next: TutorTurn[] = [
      { role: "user", text: spoken === "" ? intent : spoken },
      { role: "assistant", text: say },
    ];
    turns = [...turns, ...next].slice(-maxHistory);
    return answer;
  }

  return {
    ask,
    history: () => turns.slice(),
    reset: () => {
      turns = [];
    },
  };
}
