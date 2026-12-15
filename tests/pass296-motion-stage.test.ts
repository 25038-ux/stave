import { describe, expect, test } from "vitest";
// @ts-expect-error node built-ins are untyped in this project tsconfig (see pass295)
import { readFileSync } from "node:fs";
import { buildMechanicsExample } from "../src/core/tree";
import { physicsStudioFor } from "../src/core/physics-studio";
import {
  MOTION_LIMITS,
  advanceMotionTime,
  clampMotionTime,
  createMotionStage,
  motionBlockFraction,
  motionHalfExtentM,
  motionParamsFromSolution,
  motionSpeech,
  motionStateAt,
  motionVelocityZeroAt,
  stepMotionTime,
} from "../src/ui/motion";

/**
 * Pass 296: the physics motion stage must be live, time-based motion fed by
 * the real F = m a calculator — not a decorative animation. These tests pin
 * the analytic results (the 2 kg / 6 N anchor: after 2 s, v = 6 m/s and
 * x = 6 m), prove frame-rate independence (time comes from the wall clock,
 * never a frame count), pin play/pause/step/reset/scrub semantics, and refuse
 * to invent motion for a missing or non-positive mass.
 */

const paramsFor = (input: string, mode: "force" | "acceleration" = "force") =>
  motionParamsFromSolution(physicsStudioFor(buildMechanicsExample(), mode, input));

const stubEl = () => {
  const listeners = new Map<string, Array<(e: never) => void>>();
  const el = {
    textContent: "",
    value: "0",
    disabled: false,
    dataset: {} as Record<string, string>,
    attrs: new Map<string, string>(),
    setAttribute(name: string, value: string) {
      this.attrs.set(name, value);
    },
    addEventListener(type: string, fn: (e: never) => void) {
      listeners.set(type, [...(listeners.get(type) ?? []), fn]);
    },
    removeEventListener(type: string, fn: (e: never) => void) {
      listeners.set(type, (listeners.get(type) ?? []).filter((f) => f !== fn));
    },
    dispatch(type: string, event: unknown = {}) {
      for (const fn of listeners.get(type) ?? []) fn(event as never);
    },
  };
  return el;
};

function makeStage() {
  const stage = stubEl();
  const canvas = {
    ...stubEl(),
    width: 640,
    height: 220,
    getContext: () => null,
  };
  const readout = stubEl();
  const model = stubEl();
  const status = stubEl();
  const time = stubEl();
  const play = stubEl();
  const pause = stubEl();
  const step = stubEl();
  const reset = stubEl();
  const scrub = stubEl();
  const announced: string[] = [];
  const api = createMotionStage({
    stage: stage as never,
    canvas: canvas as never,
    readoutEl: readout as never,
    modelEl: model as never,
    statusEl: status as never,
    timeEl: time as never,
    playEl: play as never,
    pauseEl: pause as never,
    stepEl: step as never,
    resetEl: reset as never,
    scrubEl: scrub as never,
    onAnnounce: (text) => announced.push(text),
  });
  return { api, stage, canvas, readout, model, status, time, play, pause, step, reset, scrub, announced };
}

describe("pass296 analytic motion from the real calculator", () => {
  test("2 kg with 6 N (a = 3 m/s²): after 2 s, v = 6 m/s and x = 6 m from rest", () => {
    const params = paramsFor("3"); // acceleration mode input: a = 3, F = 6 N
    expect(params).not.toBeNull();
    expect(params!.mass).toBe(2);
    expect(params!.force).toBe(6);
    expect(params!.acceleration).toBe(3);
    expect(params!.x0).toBe(0);
    expect(params!.v0).toBe(0);
    const at2 = motionStateAt(params!, 2);
    expect(at2.t).toBeCloseTo(2, 9);
    expect(at2.v).toBeCloseTo(6, 9);
    expect(at2.x).toBeCloseTo(6, 9);
    expect(at2.displacement).toBeCloseTo(6, 9);
    expect(at2.velocityDirection).toBe("right");
    expect(at2.forceDirection).toBe("right");
  });

  test("force mode is the same physics: F = 6 N on 2 kg gives a = 3 m/s²", () => {
    const params = paramsFor("6", "acceleration");
    expect(params!.acceleration).toBe(3);
    expect(motionStateAt(params!, 2).x).toBeCloseTo(6, 9);
    expect(motionStateAt(params!, 2).v).toBeCloseTo(6, 9);
  });

  test("negative force mirrors the motion: x and v go negative, directions read left", () => {
    const params = paramsFor("-4"); // a = -4 on 2 kg → F = -8 N
    expect(params!.force).toBe(-8);
    expect(params!.acceleration).toBe(-4);
    const at1 = motionStateAt(params!, 1);
    expect(at1.x).toBeCloseTo(-2, 9);
    expect(at1.v).toBeCloseTo(-4, 9);
    expect(at1.velocityDirection).toBe("left");
    expect(at1.forceDirection).toBe("left");
  });

  test("zero force: the block stays at rest for the whole window", () => {
    const params = paramsFor("0");
    expect(params!.force).toBe(0);
    for (const t of [0, 1.5, 3, 6]) {
      const s = motionStateAt(params!, t);
      expect(s.x).toBe(0);
      expect(s.v).toBe(0);
      expect(s.velocityDirection).toBe("none");
      expect(s.forceDirection).toBe("none");
    }
  });

  test("general x0/v0 follow x = x0 + v0 t + ½ a t² exactly", () => {
    const params = { mass: 2, force: 6, acceleration: 3, x0: 5, v0: -2 };
    const s = motionStateAt(params, 2);
    expect(s.x).toBeCloseTo(5 - 4 + 6, 9);
    expect(s.v).toBeCloseTo(-2 + 6, 9);
    expect(s.displacement).toBeCloseTo(2, 9);
  });

  test("refusals never become motion: bad input gives no params", () => {
    expect(paramsFor("not a number")).toBeNull();
    expect(paramsFor("")).toBeNull();
    expect(motionParamsFromSolution(null)).toBeNull();
    expect(motionParamsFromSolution(undefined)).toBeNull();
  });

  test("velocity zero crossing: from rest there is none; with v0 it is exact", () => {
    const rest = { mass: 2, force: -6, acceleration: -3, x0: 0, v0: 0 };
    expect(motionVelocityZeroAt(rest)).toBeNull();
    const moving = { mass: 2, force: -4, acceleration: -2, x0: 0, v0: 6 };
    expect(motionVelocityZeroAt(moving)).toBeCloseTo(3, 9);
    expect(motionStateAt(moving, 3).v).toBeCloseTo(0, 9);
    expect(motionStateAt(moving, 3).x).toBeCloseTo(9, 9);
  });

  test("time clamps to the 0..6 s window and steps land exactly", () => {
    expect(clampMotionTime(-1)).toBe(0);
    expect(clampMotionTime(99)).toBe(6);
    expect(clampMotionTime(Number.NaN)).toBe(0);
    expect(stepMotionTime(1, 0.1)).toBeCloseTo(1.1, 9);
    expect(stepMotionTime(5.95, 0.1)).toBe(6);
    expect(stepMotionTime(0.05, -0.1)).toBe(0);
    expect(MOTION_LIMITS.durationSeconds).toBe(6);
    expect(MOTION_LIMITS.stepSeconds).toBe(0.1);
  });

  test("frame-rate independence: 1 s split 30/60/120 ways lands on the same second", () => {
    const run = (frames: number) => {
      let t = 0;
      const dt = 1000 / frames;
      for (let i = 0; i < frames; i += 1) t = advanceMotionTime(t, dt);
      return t;
    };
    expect(run(30)).toBeCloseTo(1, 9);
    expect(run(60)).toBeCloseTo(1, 9);
    expect(run(120)).toBeCloseTo(1, 9);
    expect(run(7)).toBeCloseTo(1, 9);
    // And the analytic state at that second is the same however it was reached.
    const params = paramsFor("3")!;
    expect(motionStateAt(params, run(60)).x).toBeCloseTo(1.5, 9);
  });

  test("axis mapping: origin centres, extents clamp, quiet motions keep the minimum extent", () => {
    expect(motionBlockFraction(0, 8)).toBe(0);
    expect(motionBlockFraction(8, 8)).toBe(1);
    expect(motionBlockFraction(-16, 8)).toBe(-1);
    expect(motionBlockFraction(Number.NaN, 8)).toBe(0);
    const quiet = { mass: 2, force: 0.4, acceleration: 0.2, x0: 0, v0: 0 }; // x(6) = 3.6 m, inside the 8 m floor
    expect(motionHalfExtentM(quiet)).toBe(MOTION_LIMITS.minHalfExtentM);
    const loud = paramsFor("3")!; // x(6) = 54 m
    expect(motionHalfExtentM(loud)).toBeGreaterThan(54);
  });

  test("speech carries values, direction and the numeric substitution", () => {
    const params = paramsFor("3")!;
    const line = motionSpeech(params, motionStateAt(params, 2));
    expect(line).toContain("t equals 2 seconds");
    expect(line).toContain("x equals 6 metres");
    expect(line).toContain("v equals 6 metres per second");
    expect(line).toContain("moving right");
    expect(line).toContain("Force 6 newtons on mass 2 kilograms");
    expect(line).toContain("0 plus 3 times 2 equals 6");
    expect(line).toContain("1.5 times 2 squared equals 6 metres");
  });
});

describe("pass296 stage controls (stub DOM)", () => {
  test("starts refused-safe: no params, controls disabled, refusal shown", () => {
    const h = makeStage();
    h.api.setSolution(physicsStudioFor(buildMechanicsExample(), "force", "junk") as never);
    const snap = h.api.snapshot();
    expect(snap.params).toBeNull();
    expect(h.play.disabled).toBe(true);
    expect(h.scrub.disabled).toBe(true);
    expect(h.stage.dataset.motionState).toBe("refused");
    expect(h.status.textContent).toMatch(/readable|number|value/i);
  });

  test("play advances by wall-clock milliseconds; pause freezes exactly", () => {
    const h = makeStage();
    h.api.setSolution(physicsStudioFor(buildMechanicsExample(), "force", "3") as never);
    expect(h.stage.dataset.motionState).toBe("ready");
    expect(h.play.disabled).toBe(false);
    h.api.play();
    expect(h.api.snapshot().playing).toBe(true);
    h.api.advance(1000);
    let snap = h.api.snapshot();
    expect(snap.t).toBeCloseTo(1, 9);
    expect(snap.x).toBeCloseTo(1.5, 9);
    expect(snap.v).toBeCloseTo(3, 9);
    h.api.pause();
    expect(h.api.snapshot().playing).toBe(false);
    h.api.advance(1000); // paused: wall-clock time must not move the block
    snap = h.api.snapshot();
    expect(snap.t).toBeCloseTo(1, 9);
    expect(h.canvas.dataset.motionX).toBe("1.5");
    expect(h.canvas.dataset.motionV).toBe("3");
    expect(h.canvas.dataset.motionPlaying).toBe("false");
  });

  test("step, scrub and reset move to exact times and announce the numbers", () => {
    const h = makeStage();
    h.api.setSolution(physicsStudioFor(buildMechanicsExample(), "force", "3") as never);
    h.api.step(0.1);
    expect(h.api.snapshot().t).toBeCloseTo(0.1, 9);
    h.api.step(0.1);
    expect(h.api.snapshot().t).toBeCloseTo(0.2, 9);
    // Scrub through the range input the way the browser fires it.
    h.scrub.value = "200";
    h.scrub.dispatch("input");
    expect(h.api.snapshot().t).toBeCloseTo(2, 9);
    h.scrub.dispatch("change");
    expect(h.announced.join(" ")).toContain("x equals 6 metres");
    h.api.reset();
    const snap = h.api.snapshot();
    expect(snap.t).toBe(0);
    expect(snap.x).toBe(0);
    expect(snap.v).toBe(0);
    expect(h.time.textContent).toBe("0 s");
  });

  test("a new model resets the clock; the same model keeps the moment", () => {
    const h = makeStage();
    h.api.setSolution(physicsStudioFor(buildMechanicsExample(), "force", "3") as never);
    h.api.seek(2);
    expect(h.api.snapshot().t).toBe(2);
    h.api.setSolution(physicsStudioFor(buildMechanicsExample(), "force", "3") as never);
    expect(h.api.snapshot().t).toBe(2);
    h.api.setSolution(physicsStudioFor(buildMechanicsExample(), "force", "-4") as never);
    expect(h.api.snapshot().t).toBe(0);
    expect(h.api.snapshot().params!.acceleration).toBe(-4);
  });

  test("reaching the end stops playback and announces the final state", () => {
    const h = makeStage();
    h.api.setSolution(physicsStudioFor(buildMechanicsExample(), "force", "3") as never);
    h.api.play();
    h.api.advance(10_000);
    const snap = h.api.snapshot();
    expect(snap.t).toBe(6);
    expect(snap.playing).toBe(false);
    expect(snap.x).toBeCloseTo(54, 9);
    expect(h.announced.join(" ")).toContain("Motion finished");
  });

  test("hidden panel and reduced motion pause; nothing autoplays", () => {
    const h = makeStage();
    h.api.setSolution(physicsStudioFor(buildMechanicsExample(), "force", "3") as never);
    expect(h.api.snapshot().playing).toBe(false); // feeding a model never starts it
    h.api.play();
    h.api.setVisible(false);
    expect(h.api.snapshot().playing).toBe(false);
    h.api.play();
    expect(h.api.snapshot().playing).toBe(true); // explicit Play still works
    h.api.setReducedMotion(true);
    expect(h.api.snapshot().playing).toBe(false);
    h.api.setVisible(true);
    expect(h.api.snapshot().playing).toBe(false); // becoming visible never resumes
  });

  test("keyboard on the canvas: Space toggles, arrows step, R resets", () => {
    const h = makeStage();
    h.api.setSolution(physicsStudioFor(buildMechanicsExample(), "force", "3") as never);
    const key = (k: string, shiftKey = false) =>
      h.canvas.dispatch("keydown", {
        key: k,
        shiftKey,
        preventDefault() {},
      });
    key(" ");
    expect(h.api.snapshot().playing).toBe(true);
    key(" ");
    expect(h.api.snapshot().playing).toBe(false);
    key("ArrowRight");
    expect(h.api.snapshot().t).toBeCloseTo(0.1, 9);
    key("ArrowRight", true);
    expect(h.api.snapshot().t).toBeCloseTo(1.1, 9);
    key("ArrowLeft");
    expect(h.api.snapshot().t).toBeCloseTo(1, 9);
    key("r");
    expect(h.api.snapshot().t).toBe(0);
  });

  test("readout and model lines always show live numbers with units", () => {
    const h = makeStage();
    h.api.setSolution(physicsStudioFor(buildMechanicsExample(), "force", "3") as never);
    expect(h.model.textContent).toContain("F = 6 N");
    expect(h.model.textContent).toContain("m = 2 kg");
    expect(h.model.textContent).toContain("x₀ = 0 m");
    h.api.seek(2);
    expect(h.readout.textContent).toContain("t = 2 s");
    expect(h.readout.textContent).toContain("x = 6 m");
    expect(h.readout.textContent).toContain("v = 6 m/s");
    expect(h.readout.textContent).toContain("moving right (+x)");
    expect(h.canvas.attrs.get("aria-label")).toContain("x equals 6 metres");
  });
});

describe("pass296 wiring in the built shell", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

  test("#motion-stage is the marker, inside the physics studio, with every control", () => {
    const studio = html.indexOf('id="phys-studio"');
    const stage = html.indexOf('id="motion-stage"');
    expect(studio).toBeGreaterThan(-1);
    expect(stage).toBeGreaterThan(studio);
    for (const id of [
      'id="motion-canvas"',
      'id="motion-readout"',
      'id="motion-model"',
      'id="motion-status"',
      'id="motion-time"',
      'id="motion-play"',
      'id="motion-pause"',
      'id="motion-step"',
      'id="motion-reset"',
      'id="motion-scrub"',
    ]) {
      expect(html, id).toContain(id);
    }
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('for="motion-scrub"');
    expect(html).toContain('aria-live="off"');
  });

  test("main.ts feeds the stage from the calculator and the one live path", () => {
    expect(main).toContain("createMotionStage");
    expect(main).toContain('el<HTMLElement>("motion-stage")');
    expect(main).toContain("motionStage.setSolution(model)");
    expect(main).toContain("motionStage.setRefusal(model.message)");
    expect(main).toContain("motionStage.setVisible");
    expect(main).toContain("motionStage.setReducedMotion");
    expect(main).toContain("onAnnounce: (text) => announceVisible(text)");
  });

  test("motion styles ship, with a visible canvas focus ring and forced-colours cover", () => {
    expect(css).toContain(".motion-stage");
    expect(css).toMatch(/\.motion-canvas:focus-visible/);
    expect(css).toMatch(/\.motion-canvas\{[^}]*touch-action:none/);
    const forced = css.slice(css.indexOf("@media(forced-colors:active){#phys-studio"));
    expect(forced).toContain(".motion-canvas{border:1px solid CanvasText}");
    expect(forced).toContain(".motion-stage{border-color:CanvasText}");
    // The single global forced-colors block count stays exactly one (review-68).
    expect(css.match(/@media \(forced-colors: active\)/g)).toHaveLength(1);
  });
});
