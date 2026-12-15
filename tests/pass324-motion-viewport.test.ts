import { afterEach, describe, expect, test } from "vitest";
import { buildMechanicsExample } from "../src/core/tree";
import { physicsStudioFor } from "../src/core/physics-studio";
import { createMotionStage } from "../src/ui/motion";

/**
 * Pass 324: the physics motion stage must pause when it scrolls out of the
 * viewport, not only when its panel is hidden or the document is hidden.
 * Live probe (Playwright, 1280x820): started Play on-screen (t=0.48s),
 * scrolled the stage fully below the fold with the document still visible,
 * and t kept advancing to 3.73s while `playing` stayed true — burning rAF
 * frames on an unseen canvas, unlike the globe (#earth) and molecule
 * viewer which already observe viewport presence. Leaving the viewport
 * must pause and freeze t; returning must never auto-resume (Play is
 * always an explicit act, as in pass 296).
 */

type IOEntry = { isIntersecting: boolean };

class FakeIO {
  static last: FakeIO | null = null;
  cb: (entries: IOEntry[]) => void;
  observed: unknown = null;
  disconnected = false;
  constructor(cb: (entries: IOEntry[]) => void) {
    this.cb = cb;
    FakeIO.last = this;
  }
  observe(el: unknown) {
    this.observed = el;
  }
  disconnect() {
    this.disconnected = true;
  }
  fire(isIntersecting: boolean) {
    this.cb([{ isIntersecting }]);
  }
}

const g = globalThis as unknown as Record<string, unknown>;

afterEach(() => {
  delete g.IntersectionObserver;
  delete g.requestAnimationFrame;
  delete g.cancelAnimationFrame;
  FakeIO.last = null;
});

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

const solved = () => physicsStudioFor(buildMechanicsExample(), "force", "3") as never;

describe("pass324 motion viewport pause", () => {
  test("scrolling out of the viewport pauses and freezes t; returning never auto-resumes", () => {
    g.IntersectionObserver = FakeIO;
    const h = makeStage();
    const io = FakeIO.last;
    expect(io).not.toBeNull();
    expect(io!.observed).toBe(h.stage);

    h.api.setSolution(solved());
    h.api.play();
    expect(h.api.snapshot().playing).toBe(true);
    h.api.advance(500);
    expect(h.api.snapshot().t).toBeCloseTo(0.5, 9);

    // Panel still visible, document still unhidden: only the viewport
    // changed, exactly as in the live probe.
    io!.fire(false);
    expect(h.api.snapshot().playing).toBe(false);
    expect(h.api.snapshot().t).toBeCloseTo(0.5, 9);
    // Readout/datasets stay current at the frozen moment, not stale.
    expect(h.readout.textContent).toContain("t = 0.5 s");
    expect(h.stage.dataset.motionPlaying).toBe("false");

    h.api.advance(1000);
    expect(h.api.snapshot().t).toBeCloseTo(0.5, 9);

    io!.fire(true);
    expect(h.api.snapshot().playing).toBe(false); // never auto-resumes
    h.api.advance(1000);
    expect(h.api.snapshot().t).toBeCloseTo(0.5, 9);

    h.api.play(); // explicit Play is the only way back
    expect(h.api.snapshot().playing).toBe(true);
    h.api.advance(500);
    expect(h.api.snapshot().t).toBeCloseTo(1, 9);
  });

  test("a tick that finds the stage off-screen stops playback instead of advancing", () => {
    g.IntersectionObserver = FakeIO;
    let rafCb: ((ts: number) => void) | null = null;
    g.requestAnimationFrame = (cb: (ts: number) => void) => {
      rafCb = cb;
      return 1;
    };
    g.cancelAnimationFrame = () => {};

    const h = makeStage();
    h.api.setSolution(solved());

    // Scroll away before Play ever starts a loop.
    FakeIO.last!.fire(false);
    h.api.play();
    expect(rafCb).not.toBeNull();
    const tick = rafCb!;
    rafCb = null;
    tick(16);
    expect(h.api.snapshot().playing).toBe(false);
    expect(h.api.snapshot().t).toBe(0);
    expect(rafCb).toBeNull(); // no further frame was scheduled
  });

  test("destroy disconnects the viewport observer", () => {
    g.IntersectionObserver = FakeIO;
    const h = makeStage();
    const io = FakeIO.last!;
    expect(io.disconnected).toBe(false);
    h.api.destroy();
    expect(io.disconnected).toBe(true);
  });

  test("without IntersectionObserver the panel rule still pauses (fallback unchanged)", () => {
    delete g.IntersectionObserver;
    const h = makeStage();
    h.api.setSolution(solved());
    h.api.play();
    expect(h.api.snapshot().playing).toBe(true);
    h.api.setVisible(false);
    expect(h.api.snapshot().playing).toBe(false);
    h.api.destroy(); // must not throw with no observer to disconnect
  });
});
