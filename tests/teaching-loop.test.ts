import { describe, expect, it, vi } from "vitest";
import { createTeachingLoop, teachingLoop } from "../src/ui/teaching-loop";

describe("teaching loop", () => {
  it("starts idle without a topic", () => {
    expect(teachingLoop.topic).toBeNull();
    expect(teachingLoop.subject).toBeNull();
    expect(teachingLoop.phase).toBe("idle");
    expect(teachingLoop.snapshot().visual).toBeNull();
  });

  it.each([
    ["fractions", "math", "0.75"],
    ["balancing reactions", "chemistry", "CH₄ + 2O₂ → CO₂ + 2H₂O"],
    ["kinematics", "physics", "10 m/s"],
  ] as const)("teaches %s from the verified bank, checks an answer, hints when wrong, then clears", async (topic, subject, correctAnswer) => {
    const spoken: string[] = [];
    const visuals: Array<unknown> = [];
    const loop = createTeachingLoop({ onSpeech: r => spoken.push(r.say), onVisual: v => visuals.push(v) });
    const start = await loop.start(topic);
    expect(start.say.toLowerCase()).toContain(topic.split(" ")[0]);
    expect(start.text).toBe(start.say);
    expect(loop.subject).toBe(subject);
    // The diagnostic is asked, not a generic "what do you know" question.
    expect(start.say).toContain("?");
    await loop.handle("I know nothing yet");
    expect(loop.phase).toBe("check");
    await loop.handle("yes");
    expect(loop.phase).toBe("quiz");
    const wrong = await loop.handle("wrong answer");
    expect(wrong.say.toLowerCase()).toContain("hint");
    const right = await loop.handle(correctAnswer);
    expect(right.say).toContain("Correct");
    expect(loop.phase).toBe("answered");
    await loop.handle("got it");
    expect(loop.topic).toBeNull();
    expect(loop.phase).toBe("idle");
    expect(visuals.at(-1)).toBeNull();
    expect(spoken.length).toBeGreaterThan(0);
  });

  it("rejects an LLM number not verified by supplied context", async () => {
    const loop = createTeachingLoop({ reply: vi.fn().mockResolvedValue("The answer is 42 units.") });
    await loop.start("algebra");
    const out = await loop.handle("I am new");
    expect(out.say).not.toContain("42");
    expect(out.text).toBe(out.say);
  });
});

describe("teaching loop wired to the verified lesson bank (marker: lesson-bank-wired)", () => {
  it("keeps cold start blank: no lesson is selected until a topic is named", async () => {
    const loop = createTeachingLoop();
    expect(loop.topic).toBeNull();
    expect(loop.subject).toBeNull();
    expect(loop.phase).toBe("idle");
    const blank = await loop.handle("   ");
    expect(loop.topic).toBeNull();
    expect(blank.say).toMatch(/topic/i);
  });

  it("math: fractions lesson speaks the bank script, asks the diagnostic, checks with answerMatches, offers the worked example", async () => {
    const loop = createTeachingLoop();
    const start = await loop.start("fractions");
    expect(loop.subject).toBe("math");
    expect(start.say).toContain("A fraction names part of a whole.");
    expect(start.say).toContain("What is one half plus one quarter, as a decimal?");
    // The diagnostic answer is checked by the bank matcher (0.75), not a generic phrase.
    const right = await loop.handle("0.75");
    expect(right.say).toContain("Correct");
    expect(loop.skillLevel).toBe(1);
    const example = await loop.handle("example");
    expect(example.say).toContain("0.75");
    const hint = await loop.handle("hint");
    expect(hint.say.toLowerCase()).toContain("hint");
  });

  it("chemistry: balancing lesson uses the code-verified equation and a text matcher", async () => {
    const loop = createTeachingLoop();
    const start = await loop.start("balancing equations");
    expect(loop.subject).toBe("chemistry");
    expect(start.say).toContain("Balancing an equation changes coefficients, not chemical formulas.");
    expect(start.say).toContain("What is the balanced equation for methane combustion?");
    // A wrong diagnostic answer is refused by the bank matcher, then the loop explains.
    const wrong = await loop.handle("CH4 + O2 makes CO2 and H2O");
    expect(wrong.say).not.toContain("Correct");
    expect(loop.phase).toBe("check");
    await loop.handle("yes");
    expect(loop.phase).toBe("quiz");
    const right = await loop.handle("CH₄ + 2O₂ → CO₂ + 2H₂O");
    expect(right.say).toContain("Correct");
    const example = await loop.handle("show me an example");
    expect(example.say).toContain("CH₄ + 2O₂ → CO₂ + 2H₂O");
  });

  it("physics: kinematics lesson checks a unit-bearing numeric answer and refuses a wrong unit", async () => {
    const loop = createTeachingLoop();
    const start = await loop.start("kinematics");
    expect(loop.subject).toBe("physics");
    expect(start.say).toContain("Kinematics describes motion without asking what caused it.");
    expect(start.say).toContain("What is its final speed?");
    // A wrong unit is refused by the bank matcher: the diagnostic is not accepted.
    const wrongUnit = await loop.handle("10 km/h");
    expect(wrongUnit.say).not.toContain("Correct");
    expect(loop.phase).toBe("check");
    await loop.handle("yes");
    expect(loop.phase).toBe("quiz");
    const right = await loop.handle("10 m/s");
    expect(right.say).toContain("Correct");
    const example = await loop.handle("example");
    expect(example.say).toContain("21 metres");
  });

  it("exports the literal wiring marker", async () => {
    const mod = await import("../src/ui/teaching-loop");
    expect(mod.LESSON_BANK_WIRED).toBe("lesson-bank-wired");
  });

  // Pass 508: Directive v9 gives the learner one small topic line, and it
  // must show a human topic name once a topic is named and clear again.
  it("exposes a human title for the topic line, and clears it with the lesson", async () => {
    const loop = createTeachingLoop();
    expect(loop.title).toBeNull();
    await loop.handle("teach me fractions");
    expect(loop.title).toBe("Fractions");
    await loop.handle("got it");
    expect(loop.title).toBeNull();
    expect(loop.topic).toBeNull();
  });

  it("titles a topic that has no bank lesson with the subject keyword", async () => {
    const loop = createTeachingLoop();
    await loop.start("teach me vectors");
    expect(loop.title).toBe("Vectors");
  });
});
