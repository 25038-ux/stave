import { describe, expect, test } from "vitest";
import { buildMechanicsExample } from "../src/core/tree";
import { physicsStudioFor } from "../src/core/physics-studio";
import { createMotionStage, motionStateAt } from "../src/ui/motion";

/**
 * Pass 346: physics motion was already implemented (passes 296–344), so this
 * pass verified it end-to-end live and fixed the one barrier the probes
 * proved: pressing R on the focused #motion-canvas reset the clock AND
 * bubbled to the document handler, where R means "repeat-announcement" —
 * the reset sentence was spoken twice (two SPEAK + two STATUS writes in the
 * instrumented Playwright probe). Every other canvas key already called
 * preventDefault(); R did not. These tests pin that every handled canvas
 * key is consumed, R included, in both cases, and that the analytic anchor
 * (2 kg, 6 N, 2 s -> v = 6 m/s, x = 6 m) still holds through the stage.
 */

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
  const canvas = { ...stubEl(), width: 640, height: 220, getContext: () => null };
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

type KeyResult = { defaultPrevented: boolean };

function key(h: ReturnType<typeof makeStage>, k: string, shiftKey = false): KeyResult {
  const event = {
    key: k,
    shiftKey,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
  };
  h.canvas.dispatch("keydown", event);
  return event;
}

describe("pass346 canvas keys are consumed, R included", () => {
  test("r and R both preventDefault and reset to t=0 with exactly one announcement", () => {
    for (const k of ["r", "R"]) {
      const h = makeStage();
      h.api.setSolution(physicsStudioFor(buildMechanicsExample(), "force", "3") as never);
      h.api.step(0.5);
      h.announced.length = 0;
      const ev = key(h, k);
      // The document handler (main.ts) ignores defaultPrevented events, so
      // this is what stops the global "repeat-announcement" double-speak.
      expect(ev.defaultPrevented, k).toBe(true);
      expect(h.api.snapshot().t).toBe(0);
      expect(h.api.snapshot().playing).toBe(false);
      const resets = h.announced.filter((a) => a.startsWith("Reset to the start."));
      expect(resets, k).toHaveLength(1);
    }
  });

  test("Space, k, arrows and Home stay consumed; an unhandled key is left alone", () => {
    const h = makeStage();
    h.api.setSolution(physicsStudioFor(buildMechanicsExample(), "force", "3") as never);
    expect(key(h, " ").defaultPrevented).toBe(true);
    expect(h.api.snapshot().playing).toBe(true);
    expect(key(h, "k").defaultPrevented).toBe(true);
    expect(h.api.snapshot().playing).toBe(false);
    expect(key(h, "ArrowRight").defaultPrevented).toBe(true);
    expect(h.api.snapshot().t).toBeCloseTo(0.1, 9);
    expect(key(h, "ArrowLeft", true).defaultPrevented).toBe(true);
    expect(h.api.snapshot().t).toBe(0);
    h.api.step(0.3);
    expect(key(h, "Home").defaultPrevented).toBe(true);
    expect(h.api.snapshot().t).toBe(0);
    // Not a canvas key: must not be swallowed, so global shortcuts still work.
    expect(key(h, "x").defaultPrevented).toBe(false);
  });

  test("analytic anchor through the stage params: 2 kg, 6 N, t=2 s -> v=6 m/s, x=6 m", () => {
    const h = makeStage();
    h.api.setSolution(physicsStudioFor(buildMechanicsExample(), "force", "3") as never);
    const params = h.api.snapshot().params!;
    expect(params.mass).toBe(2);
    expect(params.force).toBe(6);
    expect(params.acceleration).toBe(3);
    const at2 = motionStateAt(params, 2);
    expect(at2.v).toBeCloseTo(6, 9);
    expect(at2.x).toBeCloseTo(6, 9);
    expect(at2.velocityDirection).toBe("right");
    expect(at2.forceDirection).toBe("right");
  });
});
