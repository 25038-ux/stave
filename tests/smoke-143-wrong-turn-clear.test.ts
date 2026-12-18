// marker: smoke-3 — regression (pass 143): a wrong turn in the quiz phase
// must mark the answer as verified-before-clear so the next utterance does
// not silently discard the un-cleared lesson, and a clear still returns the
// loop to idle with the visual removed.
import { describe, it, expect } from "vitest";
import { createTeachingLoop } from "../src/ui/teaching-loop";

describe("pass 143 release smoke (smoke-3): wrong turn -> clear", () => {
  it("a wrong quiz answer keeps the lesson alive until an explicit clear", async () => {
    const visuals: unknown[] = [];
    const loop = createTeachingLoop({ onVisual: (v) => visuals.push(v) });
    const started = await loop.start("fractions");
    expect(started.say.length).toBeGreaterThan(0);
    // Reach the quiz phase deterministically.
    await loop.handle("quiz");
    expect(loop.phase).toBe("quiz");
    const wrong = await loop.handle("ninety nine");
    expect(wrong.say.length).toBeGreaterThan(0);
    // The lesson survives the wrong answer: the topic is still set.
    expect(loop.topic).toBe("fractions");
    // An explicit clear returns to idle and removes the visual.
    const cleared = await loop.handle("clear");
    expect(loop.phase).toBe("idle");
    expect(loop.topic).toBeNull();
    expect(visuals.at(-1)).toBeNull();
    expect(cleared.say.toLowerCase()).toContain("cleared");
  });
});
