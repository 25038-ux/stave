/**
 * Pass 389: STAVE's teaching brain (marker: tutor-agent).
 *
 * Owner order, 16 Dec 2026: "everything in stave done by its agent should be
 * backed by an LLM". Before this module the tutor panel was static text and its
 * Why / Hint / Quiz controls were inert. Now every one of them asks a model,
 * and the model is grounded in facts the app already computed.
 *
 * The model never speaks unchecked:
 * - It must return one JSON object: {say, question?, answer?}.
 * - `say` is one or two sentences, no markdown, no provider name.
 * - Every digit it says must already appear in the learner's question or in the
 *   app's own description of the document. A model that invents a number is
 *   rejected and the deterministic local sentence answers instead.
 * - A quiz only ships if it has a question and an expected answer; the answer is
 *   compared in code, never judged by the model.
 *
 * The brain holds the last few turns so "why?" and "and that?" refer to the
 * conversation, not to a blank slate.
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

export const TUTOR_SYSTEM_PROMPT = [
  "You are STAVE, a voice-first tutor for a blind learner in maths, chemistry and physics.",
  "Reply with ONE JSON object and nothing else, no code fence:",
  '{"say": "...", "question": "...", "answer": "..."}',
  "Rules:",
  "- say: one or two short sentences, spoken aloud. No markdown, no bullet lists, no emoji.",
  "- Say only numbers that appear in FACTS or in the learner's own words. Never compute a new number.",
  "- question and answer are required only for a quiz. answer must be a single number or word.",
  "- Never name a model, provider or server. Never apologise for being an AI.",
  "- Ask at most one check question, and only when it helps.",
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

function defaultLocal(intent: TutorIntent, context: TutorContext): string {
  const summary = context.summary.trim();
  if ((intent === "explain" || intent === "why") && summary !== "") return summary;
  switch (intent) {
    case "hint":
      return "Change one thing at a time. Read the line on screen, then tell me which part is unclear.";
    case "quiz":
      return "I could not build a quiz from this line yet. Ask me to explain it first, then say quiz me.";
    case "why":
    case "explain":
      return "Put an equation on screen and ask me why it behaves that way. I will explain it in short sentences.";
    default:
      return "I did not catch that. Ask again, or say repeat.";
  }
}

export function createTutorBrain(options: TutorBrainOptions): TutorBrain {
  const maxHistory = Math.max(2, options.maxHistory ?? MAX_HISTORY);
  const local = options.local ?? defaultLocal;
  let turns: TutorTurn[] = [];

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
    const allowed = allowedNumbers(context, spoken);
    const request: ModelRequest = {
      messages: [
        { role: "system", text: TUTOR_SYSTEM_PROMPT },
        ...turns.map((turn) => ({ role: turn.role, text: turn.text })),
        {
          role: "user",
          text: [
            `TASK: ${intent}`,
            `FACTS: ${context.display}`,
            `APP SUMMARY: ${context.summary}`,
            `SUBJECT: ${context.subject}`,
            `LEARNER: ${spoken === "" ? "(silence)" : spoken}`,
          ].join("\n"),
        },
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
    if (inventedNumbers(say, allowed).length > 0) return localAnswer(intent, context);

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
