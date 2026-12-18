/**
 * Pass 389: tutor panel controller (marker: tutor-panel).
 *
 * The same sentence is written and spoken, always: `view.write` and `speak`
 * receive one string, so a blind learner and a sighted one cannot be told two
 * different things. This is the synergy contract the owner asked for.
 *
 * The controller is DOM-free so it can be tested with a fake view and a fake
 * brain. `bindTutorPanel` is the only DOM code, and it is a thin shell.
 */
import { checkAnswer, type TutorAnswer, type TutorBrain, type TutorContext } from "./tutor-agent";

export interface TutorView {
  /** Writes the spoken line into the panel. */
  write(line: string): void;
  /** Shows a quiz question, or clears it with null. */
  question(text: string | null): void;
  /** Shows a short verdict or status under the panel. */
  result(text: string): void;
  /** Marks the panel busy while a model answers. */
  busy(on: boolean): void;
}

export interface TutorController {
  askQuestion(text: string): Promise<TutorAnswer | null>;
  why(): Promise<TutorAnswer | null>;
  hint(): Promise<TutorAnswer | null>;
  quiz(): Promise<TutorAnswer | null>;
  check(given: string): Promise<boolean | null>;
  /** Stop path: cancels the router and clears the pending quiz. */
  cancel(): void;
  expected(): string | null;
}

export interface TutorControllerOptions {
  brain: TutorBrain;
  context: () => TutorContext;
  speak: (text: string) => void;
  view: TutorView;
}

function localLine(intent: "why" | "hint" | "quiz" | "question"): string {
  switch (intent) {
    case "hint":
      return "Change one thing at a time. Read the line on screen, then tell me which part is unclear.";
    case "quiz":
      return "I could not build a quiz from this line yet. Ask me to explain it first, then say quiz me.";
    case "why":
      return "Put an equation on screen and ask me why it behaves that way. I will explain it in short sentences.";
    default:
      return "I did not catch that. Ask again, or say repeat.";
  }
}

const NOTHING_TO_QUIZ = "There is no quiz open. Choose Quiz me first.";
const NO_ANSWER = "Type an answer first, then choose Check answer.";

export function createTutorController(options: TutorControllerOptions): TutorController {
  const { brain, context, speak, view } = options;
  let expected: string | null = null;
  let pending = 0;

  function say(line: string): void {
    view.write(line);
    speak(line);
  }

  async function run(intent: "why" | "hint" | "quiz" | "question", utterance: string): Promise<TutorAnswer | null> {
    pending += 1;
    view.busy(true);
    try {
      const answer = await brain.ask(intent, utterance, context());
      if (intent === "quiz") {
        expected = answer.expected ?? null;
        view.question(answer.question ?? null);
        if (!answer.question) expected = null;
      }
      say(answer.say);
      return answer;
    } catch (error) {
      // typed-turn-resilient: a cancellation/abort is a superseded turn, not an
      // unreachable tutor. Never claim the tutor is unreachable for it; speak a
      // local line only when the turn was not superseded by a newer one.
      const name = error instanceof Error ? error.name : "";
      const cancelled = /cancel|abort/i.test(name) || (error instanceof Error && /cancel|abort/i.test(error.message));
      if (cancelled) {
        if (pending > 1) return null;
        const line = localLine(intent);
        say(line);
        return { say: line, source: "local" };
      }
      const fallback = "I could not reach the tutor just now. The line on screen is unchanged; ask again.";
      say(fallback);
      return null;
    } finally {
      pending -= 1;
      if (pending === 0) view.busy(false);
    }
  }

  async function check(given: string): Promise<boolean | null> {
    const value = typeof given === "string" ? given.trim() : "";
    if (value === "") {
      view.result(NO_ANSWER);
      speak(NO_ANSWER);
      return null;
    }
    if (expected === null) {
      view.result(NOTHING_TO_QUIZ);
      speak(NOTHING_TO_QUIZ);
      return null;
    }
    const verdict = checkAnswer(expected, value);
    if (verdict === null) {
      const line = "I could not read that as an answer. Type a number or a word.";
      view.result(line);
      speak(line);
      return null;
    }
    const line = verdict ? `Yes. ${expected} is right.` : "Not yet. Read the line again, then try once more.";
    view.result(line);
    speak(line);
    if (verdict) {
      expected = null;
      view.question(null);
    }
    return verdict;
  }

  return {
    askQuestion: (text) => run("question", text),
    why: () => run("why", ""),
    hint: () => run("hint", ""),
    quiz: () => run("quiz", ""),
    check,
    cancel: () => {
      expected = null;
      view.question(null);
      view.busy(false);
    },
    expected: () => expected,
  };
}

export interface TutorPanelOptions extends Omit<TutorControllerOptions, "view"> {
  root?: Document;
}

export interface TutorPanel {
  controller: TutorController;
  destroy(): void;
}

/** Thin DOM shell. Returns null when the page has no tutor panel. */
export function bindTutorPanel(options: TutorPanelOptions): TutorPanel | null {
  const doc = options.root ?? (typeof document === "undefined" ? null : document);
  if (!doc) return null;
  const byId = (id: string) => doc.getElementById(id);
  const explanation = byId("tutor-explanation");
  const question = byId("tutor-question");
  const result = byId("tutor-result");
  const answer = byId("tutor-answer") as HTMLInputElement | null;
  const why = byId("tutor-why");
  const hint = byId("tutor-hint");
  const quiz = byId("tutor-quiz");
  const checkButton = byId("tutor-check");
  const askInput = byId("tutor-ask-input") as HTMLInputElement | null;
  const askButton = byId("tutor-ask");
  if (!explanation || !question || !result || !answer || !checkButton) return null;

  const controller = createTutorController({
    ...options,
    view: {
      write: (line) => {
        explanation.textContent = line;
      },
      question: (text) => {
        question.textContent = text ?? "";
        question.hidden = text === null;
      },
      result: (text) => {
        result.textContent = text;
      },
      busy: (on) => {
        for (const item of [why, hint, quiz, checkButton, askButton]) {
          if (item instanceof HTMLButtonElement) item.disabled = on;
        }
        explanation.setAttribute("aria-busy", on ? "true" : "false");
      },
    },
  });

  const listeners: { element: EventTarget; type: string; run: EventListener }[] = [];
  const on = (element: Element | null, type: string, run: (event: Event) => void) => {
    if (!element) return;
    const listener: EventListener = (event) => run(event);
    element.addEventListener(type, listener);
    listeners.push({ element, type, run: listener });
  };

  on(why, "click", () => void controller.why());
  on(hint, "click", () => void controller.hint());
  on(quiz, "click", () => void controller.quiz());
  on(checkButton, "click", () => void controller.check(answer.value));
  on(answer, "keydown", (event) => {
    if ((event as KeyboardEvent).key !== "Enter") return;
    event.preventDefault();
    void controller.check(answer.value);
  });
  // hardening-0: Enter in the ask field submits the typed turn, exactly like
  // pressing Ask. Before this, Enter was swallowed and the learner got no answer.
  const submitAsk = () => {
    if (!askInput) return;
    const text = askInput.value.trim();
    if (text === "") return;
    askInput.value = "";
    void controller.askQuestion(text);
  };
  on(askButton, "click", submitAsk);
  on(askInput, "keydown", (event) => {
    if ((event as KeyboardEvent).key !== "Enter") return;
    event.preventDefault();
    submitAsk();
  });

  return {
    controller,
    destroy() {
      for (const { element, type, run } of listeners) element.removeEventListener(type, run);
    },
  };
}
