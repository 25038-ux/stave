import { describe, expect, it, vi } from "vitest";
import { createTutorController, type TutorView } from "../src/ui/tutor-panel";
import type { TutorAnswer, TutorBrain, TutorContext } from "../src/ui/tutor-agent";

const CONTEXT: TutorContext = {
  display: "2x^2 + 3x - 5 = 0",
  summary: "It opens up because the coefficient 2 is positive.",
  subject: "math",
};

function fakeView() {
  const written: string[] = [];
  const spoken: string[] = [];
  const questions: (string | null)[] = [];
  const results: string[] = [];
  const busy: boolean[] = [];
  const view: TutorView = {
    write: (line) => written.push(line),
    question: (text) => questions.push(text),
    result: (text) => results.push(text),
    busy: (on) => busy.push(on),
  };
  return { view, written, spoken, questions, results, busy };
}

function fakeBrain(answer: Partial<TutorAnswer> | Error) {
  const calls: { intent: string; utterance: string }[] = [];
  const brain: TutorBrain = {
    async ask(intent, utterance) {
      calls.push({ intent, utterance });
      if (answer instanceof Error) throw answer;
      return { say: "Because the coefficient is positive.", source: "model", ...answer } as TutorAnswer;
    },
    history: () => [],
    reset: () => {},
  };
  return { brain, calls };
}

describe("tutor panel: speech and text synergy", () => {
  it("writes and speaks the exact same sentence for Why", async () => {
    const { view, written, spoken } = fakeView();
    const { brain } = fakeBrain({ say: "It opens up because the 2 is positive." });
    const controller = createTutorController({ brain, context: () => CONTEXT, speak: (line) => spoken.push(line), view });

    await controller.why();

    expect(written).toEqual(["It opens up because the 2 is positive."]);
    expect(spoken).toEqual(written);
  });

  it("sends a free question to the model with the learner's words", async () => {
    const { view } = fakeView();
    const { brain, calls } = fakeBrain({ say: "One step at a time." });
    const controller = createTutorController({ brain, context: () => CONTEXT, speak: () => {}, view });

    await controller.askQuestion("why does it open up?");

    expect(calls).toEqual([{ intent: "question", utterance: "why does it open up?" }]);
  });

  it("marks the panel busy while waiting and idle afterwards", async () => {
    const { view, busy } = fakeView();
    const { brain } = fakeBrain({ say: "A sentence." });
    const controller = createTutorController({ brain, context: () => CONTEXT, speak: () => {}, view });

    await controller.hint();

    expect(busy).toEqual([true, false]);
  });

  it("never shows a provider or an error banner when the model fails", async () => {
    const { view, written, spoken } = fakeView();
    const { brain } = fakeBrain(new Error("no healthy route"));
    const controller = createTutorController({ brain, context: () => CONTEXT, speak: (line) => spoken.push(line), view });

    await controller.why();

    expect(written).toHaveLength(1);
    expect(written[0]).not.toMatch(/no healthy route|ember|provider|error/i);
    expect(spoken).toEqual(written);
  });
});

describe("tutor panel: quiz", () => {
  it("shows the question, keeps the expected answer in code and clears on success", async () => {
    const { view, questions, results, written, spoken } = fakeView();
    const { brain } = fakeBrain({
      say: "Try this one.",
      question: "What is the coefficient of x squared?",
      expected: "2",
    });
    const controller = createTutorController({ brain, context: () => CONTEXT, speak: (line) => spoken.push(line), view });

    await controller.quiz();
    expect(questions).toEqual(["What is the coefficient of x squared?"]);
    expect(controller.expected()).toBe("2");

    const verdict = await controller.check("2.0");
    expect(verdict).toBe(true);
    expect(results.at(-1)).toContain("Yes");
    expect(questions.at(-1)).toBeNull();
    expect(spoken.at(-1)).toBe(results.at(-1));
    expect(written.length).toBeGreaterThan(0);
  });

  it("keeps the quiz open after a wrong answer", async () => {
    const { view, results } = fakeView();
    const { brain } = fakeBrain({ say: "Try this.", question: "What is 2 plus 2?", expected: "4" });
    const controller = createTutorController({ brain, context: () => CONTEXT, speak: () => {}, view });

    await controller.quiz();
    expect(await controller.check("5")).toBe(false);
    expect(results.at(-1)).toContain("Not yet");
    expect(controller.expected()).toBe("4");
  });

  it("asks for a quiz before checking, and for an answer before checking", async () => {
    const { view, results } = fakeView();
    const { brain } = fakeBrain({ say: "No quiz." });
    const controller = createTutorController({ brain, context: () => CONTEXT, speak: () => {}, view });

    expect(await controller.check("2")).toBeNull();
    expect(results.at(-1)).toContain("Quiz me");

    await controller.quiz();
    expect(await controller.check("   ")).toBeNull();
    expect(results.at(-1)).toContain("Type an answer");
  });
});
