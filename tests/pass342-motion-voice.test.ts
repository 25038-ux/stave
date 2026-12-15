import { describe, expect, test } from "vitest";
// @ts-expect-error node built-ins are untyped in this project tsconfig (see pass295)
import { readFileSync } from "node:fs";
import { buildMechanicsExample } from "../src/core/tree";
import { physicsStudioFor } from "../src/core/physics-studio";
import { motionParamsFromSolution, motionStateAt } from "../src/ui/motion";
import { commandLabel, parseVoiceInput } from "../src/ui/commands";
import { parseSpokenPhysicsUtterance } from "../src/ui/spoken-physics";

/**
 * Pass 342: physics simulation was already live on #motion-stage and its
 * dedicated Ask field worked, but the MAIN voice field (the one the learner
 * speaks into first) answered "I did not catch a command or a quadratic" to
 * "push two kilograms with six newtons for two seconds" and to "how far
 * after 2 seconds?". These tests pin the bridge: parseVoiceInput claims
 * recognised physics utterances as a physics command without capturing
 * dictation or existing commands, decimals survive, the analytic anchor
 * (2 kg, 6 N, 2 s -> 6 m/s, 6 m) holds through the same equations the stage
 * draws, and (by source pin) main.ts validates before loading/editing and
 * reveals #motion-canvas only on success.
 */

describe("pass342 main voice field parses spoken physics", () => {
  test("full push in words becomes a physics command with the exact request", () => {
    const parsed = parseVoiceInput("push two kilograms with six newtons for two seconds");
    if (parsed.status !== "command") throw new Error("expected a command");
    expect(parsed.command).toMatchObject({
      kind: "physics",
      request: { mass: 2, force: 6, seconds: 2 },
    });
    expect(parsed.label).toBe("Ask the motion stage");
    expect(commandLabel(parsed.command)).toBe(parsed.label);
  });
  test("decimal digits survive: the parser sees the original text, not plainWords", () => {
    const parsed = parseVoiceInput("push 2.5 kilograms with 6 newtons for 1.5 seconds");
    if (parsed.status !== "command") throw new Error("expected a command");
    expect(parsed.command).toMatchObject({
      kind: "physics",
      request: { mass: 2.5, force: 6, seconds: 1.5 },
    });
  });
  test("how-far question and negative spoken force parse", () => {
    const howFar = parseVoiceInput("how far after 2 seconds?");
    if (howFar.status !== "command") throw new Error("expected a command");
    expect(howFar.command).toMatchObject({
      kind: "physics",
      request: { seconds: 2, asksHowFar: true },
    });
    const neg = parseVoiceInput("push with minus six newtons for two seconds");
    if (neg.status !== "command") throw new Error("expected a command");
    expect(neg.command).toMatchObject({ kind: "physics", request: { force: -6, seconds: 2 } });
  });
  test("dictation and existing exact commands are never captured as physics", () => {
    const dict = parseVoiceInput("x squared minus four");
    expect(dict.status === "command" && dict.command.kind === "physics").toBe(false);
    const subject = parseVoiceInput("switch to physics");
    if (subject.status !== "command") throw new Error("expected a command");
    expect(subject.command).toEqual({ kind: "subject", subject: "phys" });
    const read = parseVoiceInput("read equation");
    if (read.status !== "command") throw new Error("expected a command");
    expect(read.command).toEqual({ kind: "read", scope: "equation" });
  });
});

describe("pass342 analytic anchor through the voiced request", () => {
  test("2 kg / 6 N / 2 s -> a=3, v=6 m/s, x=6 m; negative and zero forces stay exact", () => {
    const req = parseSpokenPhysicsUtterance("push two kilograms with six newtons for two seconds")!;
    const params = motionParamsFromSolution(
      physicsStudioFor(buildMechanicsExample(), "acceleration", String(req.force)),
    )!;
    expect(params.mass).toBe(2);
    expect(params.acceleration).toBe(3);
    const at2 = motionStateAt(params, req.seconds ?? 0);
    expect(at2.v).toBeCloseTo(6, 9);
    expect(at2.x).toBeCloseTo(6, 9);
    const negParams = motionParamsFromSolution(
      physicsStudioFor(buildMechanicsExample(), "acceleration", "-6"),
    )!;
    expect(motionStateAt(negParams, 2).v).toBeCloseTo(-6, 9);
    expect(motionStateAt(negParams, 2).x).toBeCloseTo(-6, 9);
    const zeroParams = motionParamsFromSolution(
      physicsStudioFor(buildMechanicsExample(), "acceleration", "0"),
    )!;
    expect(motionStateAt(zeroParams, 2).x).toBeCloseTo(0, 9);
    expect(motionStateAt(zeroParams, 2).v).toBeCloseTo(0, 9);
  });
});

describe("pass342 wiring pins: validate, maybe load, then edit; reveal only on success", () => {
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  const commands = readFileSync(new URL("../src/ui/commands.ts", import.meta.url), "utf8");
  test("commands.ts parses the original utterance as physics before dictation", () => {
    expect(commands).toContain("parseSpokenPhysicsUtterance(original)");
    expect(commands).toContain('kind: "physics"');
  });
  test("one shared runner; voice branch delegates and reveals the canvas", () => {
    expect(main).toContain("function runMotionAsk");
    expect(main).toContain("runMotionAsk(command.text, true)");
    expect(main).toContain("function revealMotion");
    expect(main).toContain('el<HTMLCanvasElement>("motion-canvas")');
    expect(main).toContain("canvas.focus({ preventScroll: true })");
  });
  test("refusals precede the mechanics load, and the load precedes the first edit", () => {
    const start = main.indexOf("function runMotionAsk");
    const runner = main.slice(start, main.indexOf("bindSpokenPhysicsControls({", start));
    const load = runner.indexOf("loadMechanicsExample()");
    expect(load).toBeGreaterThan(runner.indexOf("spokenSecondsRefusal(request.seconds)"));
    expect(load).toBeGreaterThan(runner.indexOf("PHYSICS_STUDIO.maxMagnitude"));
    expect(load).toBeGreaterThan(runner.indexOf("mass must be greater than zero"));
    expect(runner.indexOf('type: "set-value"')).toBeGreaterThan(load);
    expect(runner.slice(0, load)).toContain("Nothing moved.");
    expect(runner).toContain("return true;");
  });
});
