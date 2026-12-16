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
    ["fractions", "math", "known information"],
    ["balancing reactions", "chemistry", "atom counts"],
    ["kinematics", "physics", "known quantities"],
  ] as const)("teaches %s, checks an answer, hints when wrong, then clears", async (topic, subject, correctAnswer) => {
    const spoken: string[] = [];
    const visuals: Array<unknown> = [];
    const loop = createTeachingLoop({ onSpeech: r => spoken.push(r.say), onVisual: v => visuals.push(v) });
    const start = await loop.start(topic);
    expect(start.say).toContain(topic);
    expect(start.text).toBe(start.say);
    expect(loop.subject).toBe(subject);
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
