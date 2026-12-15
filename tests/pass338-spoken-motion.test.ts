import { describe, expect, test } from "vitest";
// @ts-expect-error node built-ins are untyped in this project tsconfig (see pass295)
import { readFileSync } from "node:fs";
import { buildMechanicsExample } from "../src/core/tree";
import { physicsStudioFor } from "../src/core/physics-studio";
import { motionParamsFromSolution, motionStateAt } from "../src/ui/motion";
import {
  bindSpokenPhysicsControls,
  buildPracticeQuestion,
  checkPracticeAnswer,
  massValueForNode,
  parseSpokenPhysicsUtterance,
  spokenSecondsRefusal,
} from "../src/ui/spoken-physics";

/**
 * Pass 338: the motion stage already animated the solved F=m*a model, but
 * its spoken Ask/Check controls were shipped markup bound to nothing.
 * These tests pin the parser/refusals that guard every edit, the analytic
 * practice answer, the stub-DOM binding, and (by source pin) that main.ts
 * validates before editing and speaks through the single announceVisible.
 */

const paramsFor = (input: string, mode: "force" | "acceleration" = "acceleration") =>
  motionParamsFromSolution(physicsStudioFor(buildMechanicsExample(), mode, input));

describe("pass338 spoken ask parsing (2kg/6N/2s anchor)", () => {
  test("words: push two kilograms with six newtons for two seconds", () => {
    expect(
      parseSpokenPhysicsUtterance("push two kilograms with six newtons for two seconds"),
    ).toEqual({ mass: 2, force: 6, seconds: 2, asksHowFar: false });
  });
  test("digits and how-far cue parse; no physics cue is null", () => {
    expect(parseSpokenPhysicsUtterance("how far after 2 seconds?")).toMatchObject({ seconds: 2, asksHowFar: true });
    expect(parseSpokenPhysicsUtterance("x plus two")).toBeNull();
    expect(parseSpokenPhysicsUtterance("")).toBeNull();
  });
  test("negative spoken force keeps its sign", () => {
    expect(parseSpokenPhysicsUtterance("push with minus six newtons")?.force).toBe(-6);
  });
});

describe("pass338 refusals never move anything", () => {
  test("negative and >6s times are refused with 'Nothing moved.'", () => {
    expect(spokenSecondsRefusal(-1)).toContain("negative");
    expect(spokenSecondsRefusal(-1)).toContain("Nothing moved.");
    expect(spokenSecondsRefusal(9)).toContain("outside the window");
    expect(spokenSecondsRefusal(9)).toContain("Nothing moved.");
    expect(spokenSecondsRefusal(2)).toBeNull();
    expect(spokenSecondsRefusal(6)).toBeNull();
  });
  test("mass node rewrite keeps a kg suffix, drops it for the pair shape", () => {
    expect(massValueForNode("2", 3)).toBe("3");
    expect(massValueForNode("0 kg", 3)).toBe("3 kg");
    expect(massValueForNode("2.5 kg", 4)).toBe("4 kg");
  });
});

describe("pass338 practice uses the same analytic equations", () => {
  test("at t=2s practice asks t=3s and expects 13.5 m (a=3)", () => {
    const params = paramsFor("6")!;
    expect(params.acceleration).toBe(3);
    expect(motionStateAt(params, 2).x).toBeCloseTo(6, 9);
    const practice = buildPracticeQuestion(params, 2);
    expect(practice.seconds).toBe(3);
    expect(practice.expectedDisplacement).toBeCloseTo(13.5, 9);
    expect(practice.prompt).toContain("3 seconds");
    expect(checkPracticeAnswer("13.5", 13.5).status).toBe("correct");
    expect(checkPracticeAnswer("thirteen point five metres", 13.5).status).toBe("correct");
    expect(checkPracticeAnswer("yes", 13.5).status).toBe("unreadable");
    expect(checkPracticeAnswer("6", 13.5).status).toBe("wrong");
  });
});

const stubInput = (value = "") => {
  const listeners = new Map<string, Array<(e: never) => void>>();
  return {
    value, disabled: false,
    addEventListener(t: string, f: (e: never) => void) { listeners.set(t, [...(listeners.get(t) ?? []), f]); },
    removeEventListener(t: string, f: (e: never) => void) { listeners.set(t, (listeners.get(t) ?? []).filter((x) => x !== f)); },
    dispatch(t: string, ev: unknown = {}) { for (const f of listeners.get(t) ?? []) f(ev as never); },
  };
};

describe("pass338 bindSpokenPhysicsControls", () => {
  test("click and Enter fire ask/check once; destroy unbinds", () => {
    const askInput = stubInput("how far after 2 seconds?"), answerInput = stubInput("13.5");
    const askButton = stubInput(), checkButton = stubInput();
    const asked: string[] = [], checked: string[] = [];
    const binding = bindSpokenPhysicsControls({
      askInput: askInput as never, askButton: askButton as never,
      answerInput: answerInput as never, checkButton: checkButton as never,
      onAsk: (t) => asked.push(t), onCheck: (t) => checked.push(t),
    });
    askButton.dispatch("click");
    askInput.dispatch("keydown", { key: "Enter", preventDefault: () => {} });
    answerInput.dispatch("keydown", { key: "a", preventDefault: () => {} });
    checkButton.dispatch("click");
    binding.destroy();
    askButton.dispatch("click");
    expect(asked).toEqual(["how far after 2 seconds?", "how far after 2 seconds?"]);
    expect(checked).toEqual(["13.5"]);
  });
});

describe("pass338 main.ts wiring is refusal-before-edit on the one speech path", () => {
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  test("binds the shipped ids and the shared helpers", () => {
    for (const needle of [
      "bindSpokenPhysicsControls", "motion-ask-input", "motion-ask-button",
      "motion-answer-input", "motion-answer-button", "motion-practice-status",
      "parseSpokenPhysicsUtterance", "spokenSecondsRefusal", "authoredMassQuantities",
      "massValueForNode", "buildPracticeQuestion", "checkPracticeAnswer", "seekSilent",
    ]) expect(main).toContain(needle);
  });
  test("every refusal is validated before the first set-value apply", () => {
    const ask = main.slice(main.indexOf("function runMotionAsk")); // pass342: runner extracted for the main voice field
    const firstApply = ask.indexOf('type: "set-value"');
    expect(firstApply).toBeGreaterThan(ask.indexOf("spokenSecondsRefusal(request.seconds)"));
    expect(firstApply).toBeGreaterThan(ask.indexOf("mass must be greater than zero"));
    expect(firstApply).toBeGreaterThan(ask.indexOf("PHYSICS_STUDIO.maxMagnitude"));
    expect(ask.slice(0, firstApply)).toContain("Nothing moved.");
  });
  test("success speaks once via announceVisible after seekSilent; check-before-ask is not marked wrong", () => {
    expect(main).toContain("announceVisible(`${spokenPhysicsExplanation(snap.params, snap)} ${practice.prompt}`)");
    expect(main).toContain("Ask a motion question first");
    expect(main).toContain("I have not marked anything wrong");
  });
});
