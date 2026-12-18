/**
 * Pass 3560: typed-turn resilience (marker: typed-turn-resilient).
 *
 * Measured (lab 01:15:23, build 356983e): a typed turn failed with the panel's
 * "I could not reach the tutor just now..." line while the gateway had already
 * answered 200. Root cause: model-router ask() calls cancelAll() at the top, so
 * a typed turn submitted while the boot/explanation ask is in flight aborts the
 * earlier controller; that earlier promise rejects with RouterCancelledError and
 * the rejection raced out of brain.ask() into the panel catch.
 *
 * The contract proven here:
 * (a) brain.ask never rejects: it resolves to the intent-appropriate local
 *     grounded sentence when the router rejects (cancelled or generic error),
 *     and when the router throws synchronously.
 * (b) tutor-panel.askQuestion never writes or speaks "I could not reach the
 *     tutor just now" for those rejections.
 * (c) pending/busy accounting ends false.
 */
import { describe, expect, it } from "vitest";
import { createTutorBrain, type TutorContext } from "../src/ui/tutor-agent";
import { createTutorController, type TutorView } from "../src/ui/tutor-panel";
import { RouterCancelledError } from "../src/ui/model-router";

const CONTEXT: TutorContext = {
  display: "2x^2 + 3x - 5 = 0",
  summary: "It opens up because the coefficient 2 is positive.",
  subject: "math",
};

const UNREACHABLE = "I could not reach the tutor just now";

function failingRouter(error: unknown) {
  return {
    ask: async () => {
      throw error;
    },
  };
}

function throwingRouter(error: unknown) {
  return {
    ask: () => {
      throw error;
    },
  };
}

async function askWithRouter(router: { ask: (...args: never[]) => Promise<never> | never }) {
  const brain = createTutorBrain({ router: router as never });
  return brain.ask("question", "why does it open up", CONTEXT);
}

describe("typed-turn-resilient: brain.ask never rejects", () => {
  it("resolves to a grounded local sentence when the router rejects with RouterCancelledError", async () => {
    const answer = await askWithRouter(failingRouter(new RouterCancelledError()));
    expect(answer.source).toBe("local");
    expect(answer.say.length).toBeGreaterThan(0);
    expect(answer.say).not.toContain(UNREACHABLE);
  });

  it("resolves to a grounded local sentence when the router rejects with a generic Error", async () => {
    const answer = await askWithRouter(failingRouter(new Error("socket hang up")));
    expect(answer.source).toBe("local");
    expect(answer.say.length).toBeGreaterThan(0);
  });

  it("resolves when the router throws synchronously", async () => {
    const answer = await askWithRouter(throwingRouter(new Error("boom")));
    expect(answer.source).toBe("local");
    expect(answer.say.length).toBeGreaterThan(0);
  });

  it("resolves when the router rejects with a non-Error value", async () => {
    const answer = await askWithRouter(failingRouter("cancelled"));
    expect(answer.source).toBe("local");
    expect(answer.say.length).toBeGreaterThan(0);
  });

  it("keeps the resulting sentence intent-appropriate (why vs question)", async () => {
    const cancelled = new RouterCancelledError();
    const why = await createTutorBrain({ router: failingRouter(cancelled) as never }).ask("why", "", CONTEXT);
    const question = await createTutorBrain({ router: failingRouter(cancelled) as never }).ask("question", "why?", CONTEXT);
    expect(why.say).not.toContain(UNREACHABLE);
    expect(question.say).not.toContain(UNREACHABLE);
    expect(why.say).not.toBe(question.say);
  });
});

describe("typed-turn-resilient: tutor panel never says it could not reach the tutor", () => {
  function harness(router: unknown) {
    const written: string[] = [];
    const spoken: string[] = [];
    const busy: boolean[] = [];
    const view: TutorView = {
      write: (line) => written.push(line),
      question: () => {},
      result: () => {},
      busy: (on) => busy.push(on),
    };
    const brain = createTutorBrain({ router: router as never });
    const controller = createTutorController({
      brain,
      context: () => CONTEXT,
      speak: (line) => spoken.push(line),
      view,
    });
    return { controller, written, spoken, busy };
  }

  it("does not emit the unreachable fallback when the router rejects with RouterCancelledError", async () => {
    const { controller, written, spoken, busy } = harness(failingRouter(new RouterCancelledError()));
    const answer = await controller.askQuestion("why does it open up");
    expect(answer).not.toBeNull();
    expect(written.join(" ")).not.toContain(UNREACHABLE);
    expect(spoken.join(" ")).not.toContain(UNREACHABLE);
    expect(written).toEqual(spoken);
    expect(busy.at(-1)).toBe(false);
  });

  it("does not emit the unreachable fallback on a generic transport error, and ends not busy", async () => {
    const { controller, written, spoken, busy } = harness(failingRouter(new Error("ECONNRESET")));
    await controller.askQuestion("why does it open up");
    expect(written.join(" ")).not.toContain(UNREACHABLE);
    expect(spoken.join(" ")).not.toContain(UNREACHABLE);
    expect(busy.at(-1)).toBe(false);
  });

  it("keeps busy/pending accounting correct for a superseded in-flight turn", async () => {
    const written: string[] = [];
    const busy: boolean[] = [];
    let release: (() => void) | undefined;
    const view: TutorView = {
      write: (line) => written.push(line),
      question: () => {},
      result: () => {},
      busy: (on) => busy.push(on),
    };
    let calls = 0;
    const brain = createTutorBrain({
      router: {
        ask: () => {
          calls += 1;
          if (calls > 1) return Promise.resolve({ text: JSON.stringify({ say: "It opens up because the 2 is positive." }) });
          return new Promise((_, reject) => {
            release = () => reject(new RouterCancelledError());
          });
        },
      } as never,
    });
    const controller = createTutorController({ brain, context: () => CONTEXT, speak: () => {}, view });
    const first = controller.askQuestion("first typed turn");
    const second = controller.askQuestion("second typed turn");
    await Promise.resolve();
    await Promise.resolve();
    release?.();
    await Promise.all([first, second]);
    expect(written.join(" ")).not.toContain(UNREACHABLE);
    expect(busy.at(-1)).toBe(false);
  });
});
