import { describe, expect, it, vi } from "vitest";
import {
  allowedNumbers,
  checkAnswer,
  createTutorBrain,
  inventedNumbers,
  parseModelJson,
  TUTOR_SYSTEM_PROMPT,
  type TutorContext,
} from "../src/ui/tutor-agent";
import type { ModelReply, ModelRequest } from "../src/ui/model-router";

const CONTEXT: TutorContext = {
  display: "2x^2 + 3x - 5 = 0",
  summary: "It opens up because the coefficient 2 is positive, with roots 1 and -2.5.",
  subject: "math",
};

function reply(text: string): ModelReply {
  return { text, provider: "proxy", ms: 12, local: false };
}

function fakeRouter(answer: (request: ModelRequest) => ModelReply | Promise<ModelReply>) {
  const requests: ModelRequest[] = [];
  return {
    requests,
    async ask(request: ModelRequest) {
      requests.push(request);
      return answer(request);
    },
  };
}

const good = JSON.stringify({ say: "It opens up because the 2 in front of x squared is positive." });

describe("tutor-agent: model answer", () => {
  it("speaks the model sentence when every number is grounded", async () => {
    const router = fakeRouter(() => reply(good));
    const brain = createTutorBrain({ router });
    const answer = await brain.ask("why", "why does it open up?", CONTEXT);
    expect(answer.source).toBe("model");
    expect(answer.say).toContain("opens up");
    expect(answer.question).toBeUndefined();
  });

  it("sends the document facts and the learner's words to the model", async () => {
    const router = fakeRouter(() => reply(good));
    const brain = createTutorBrain({ router });
    await brain.ask("why", "why does it open up?", CONTEXT);
    const text = router.requests[0].messages.map((message) => message.text).join("\n");
    expect(router.requests[0].messages[0].text).toBe(TUTOR_SYSTEM_PROMPT);
    expect(text).toContain("2x^2 + 3x - 5 = 0");
    expect(text).toContain("why does it open up?");
    expect(text).toContain("TASK: why");
  });

  it("keeps the last turns so a follow-up has a referent", async () => {
    const router = fakeRouter(() => reply(good));
    const brain = createTutorBrain({ router });
    await brain.ask("why", "why does it open up?", CONTEXT);
    await brain.ask("question", "and what does that mean?", CONTEXT);
    const second = router.requests[1].messages.map((message) => message.text).join("\n");
    expect(second).toContain("why does it open up?");
    expect(brain.history().length).toBe(4);
  });
});

describe("tutor-agent: verification", () => {
  it("rejects an invented number and answers locally", async () => {
    const router = fakeRouter(() => reply(JSON.stringify({ say: "The vertex sits at 4.75 on the axis." })));
    const brain = createTutorBrain({ router, local: () => "Look at the sign of the x squared term." });
    const answer = await brain.ask("explain", "", CONTEXT);
    expect(answer.source).toBe("local");
    expect(answer.say).toBe("Look at the sign of the x squared term.");
  });

  it("allows a number the learner already said", async () => {
    const router = fakeRouter(() => reply(JSON.stringify({ say: "Yes: at 3 the curve is above the axis." })));
    const brain = createTutorBrain({ router });
    const answer = await brain.ask("question", "what happens at 3?", { ...CONTEXT, summary: "" });
    expect(answer.source).toBe("model");
  });

  it("rejects markdown and provider names", async () => {
    const local = () => "Local sentence.";
    const markdown = fakeRouter(() => reply(JSON.stringify({ say: "**It** opens up." })));
    const named = fakeRouter(() => reply(JSON.stringify({ say: "Ember says it opens up." })));
    expect((await createTutorBrain({ router: markdown, local }).ask("why", "", CONTEXT)).source).toBe("local");
    expect((await createTutorBrain({ router: named, local }).ask("why", "", CONTEXT)).source).toBe("local");
  });

  it("rejects a reply that is not the JSON contract", async () => {
    const router = fakeRouter(() => reply("Sure! It opens up because the coefficient is positive."));
    const brain = createTutorBrain({ router, local: () => "One step at a time." });
    const answer = await brain.ask("why", "why?", CONTEXT);
    expect(answer.source).toBe("local");
  });

  it("falls back locally when the router throws or times out", async () => {
    const router = fakeRouter(() => {
      throw new Error("no healthy route");
    });
    const brain = createTutorBrain({ router, local: () => "The local teacher is still here." });
    const answer = await brain.ask("hint", "", CONTEXT);
    expect(answer.source).toBe("local");
    expect(answer.say).toBe("The local teacher is still here.");
  });

  it("survives a local teacher that throws", async () => {
    const router = fakeRouter(() => {
      throw new Error("down");
    });
    const brain = createTutorBrain({
      router,
      local: () => {
        throw new Error("bug");
      },
    });
    const answer = await brain.ask("quiz", "", CONTEXT);
    expect(answer.say.length).toBeGreaterThan(10);
  });
});

describe("tutor-agent: quiz", () => {
  const quiz = JSON.stringify({
    say: "Try this one.",
    question: "What is the coefficient of x squared in 2x^2 + 3x - 5 = 0?",
    answer: "2",
  });

  it("ships a grounded quiz with its expected answer", async () => {
    const router = fakeRouter(() => reply(quiz));
    const brain = createTutorBrain({ router });
    const answer = await brain.ask("quiz", "", CONTEXT);
    expect(answer.source).toBe("model");
    expect(answer.question).toContain("coefficient");
    expect(answer.expected).toBe("2");
  });

  it("refuses a quiz without an answer", async () => {
    const router = fakeRouter(() => reply(JSON.stringify({ say: "Try this.", question: "What is the vertex?" })));
    const brain = createTutorBrain({ router, local: () => "Ask me to explain the line first." });
    const answer = await brain.ask("quiz", "", CONTEXT);
    expect(answer.question).toBeUndefined();
    expect(answer.source).toBe("local");
  });

  it("refuses a quiz answer with an invented number", async () => {
    const router = fakeRouter(() =>
      reply(JSON.stringify({ say: "Try this.", question: "What is the vertex?", answer: "9.25" })),
    );
    const brain = createTutorBrain({ router, local: () => "No quiz yet." });
    expect((await brain.ask("quiz", "", CONTEXT)).expected).toBeUndefined();
  });

  it("compares answers in code, tolerating unicode minus and decimals", () => {
    expect(checkAnswer("−2", "-2")).toBe(true);
    expect(checkAnswer("2", "2.0")).toBe(true);
    expect(checkAnswer("2", "3")).toBe(false);
    expect(checkAnswer("positive", "Positive")).toBe(true);
    expect(checkAnswer("", "2")).toBeNull();
  });
});

describe("tutor-agent: parsers", () => {
  it("extracts the first balanced object from prose or a fence", () => {
    expect(parseModelJson('Here you go:\n```json\n{"say":"hi"}\n```')).toEqual({ say: "hi" });
    expect(parseModelJson('{"say":"a {brace} inside"}')).toEqual({ say: "a {brace} inside" });
    expect(parseModelJson("no json here")).toBeNull();
    expect(parseModelJson("[1,2,3]")).toBeNull();
  });

  it("collects every number the app or learner already stated", () => {
    const allowed = allowedNumbers(CONTEXT, "is -2 a root?");
    expect(allowed.has("2")).toBe(true);
    expect(allowed.has("-2")).toBe(true);
    expect(allowed.has("5")).toBe(true);
    expect(allowed.has("-2.5")).toBe(true);
    expect(inventedNumbers("the vertex is 7", allowed)).toEqual(["7"]);
    expect(inventedNumbers("the roots are 1 and -2.5", allowed)).toEqual([]);
  });
});
