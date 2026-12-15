import { afterEach, describe, expect, test } from "vitest";
import mainSource from "../src/main.ts?raw";
import { buildMechanicsExample } from "../src/core/tree";
import { physicsStudioFor } from "../src/core/physics-studio";
import { createMotionStage } from "../src/ui/motion";

/**
 * Pass 344: two measured defects in the collapsed-Tools redesign.
 * 1) F (edit-value) and Q (solve-height) opened #tools-panel but focused
 *    their fields with preventScroll:true while the page stayed put, leaving
 *    the caret far below the fold (live probe: F at top 950px/1280x800 and
 *    3054px/320x700; Q at 1897px in an 800px viewport). Reveal-then-focus
 *    must end visible — coordinate-table already scrolls into view.
 * 2) Hiding the tab stopped motion playback without redrawing, so the
 *    stage/canvas datasets and Play/Pause buttons kept reporting
 *    playing=true while t was frozen (live probe: playing "true" at
 *    t=0.75 after the hidden event). The viewport and panel pause paths
 *    already redraw; the visibility path must too. Never auto-resumes.
 */

describe("pass344: F and Q land visible after opening collapsed Tools", () => {
  const caseBody = (name: string, next: string) => {
    const start = mainSource.indexOf(`case "${name}"`);
    expect(start, `main.ts must handle ${name}`).toBeGreaterThan(-1);
    const rest = mainSource.slice(start + 1);
    return rest.slice(0, rest.indexOf(`case "${next}"`));
  };

  test("edit-value reveals, focuses, scrolls nearest, then selects", () => {
    const body = caseBody("edit-value", "solve-height");
    expect(body.indexOf("toolsDisclosure.revealFor(valueInput)")).toBeLessThan(
      body.indexOf("valueInput.focus({ preventScroll: true })"),
    );
    expect(body).toContain('valueInput.scrollIntoView({ block: "nearest" })');
    const scrollAt = body.indexOf("valueInput.scrollIntoView");
    expect(scrollAt).toBeGreaterThan(body.indexOf("valueInput.focus({ preventScroll: true })"));
    expect(scrollAt).toBeLessThan(body.indexOf("valueInput.select()"));
    // Only the F route scrolls the value field; the commit route (caret
    // already in the field) must not yank the page on every Enter.
    expect(mainSource.match(/valueInput\.scrollIntoView/g)).toHaveLength(1);
  });

  test("solve-height reveals, focuses, scrolls nearest, then selects", () => {
    const body = caseBody("solve-height", "remove-part");
    expect(body.indexOf("toolsDisclosure.revealFor(heightInput)")).toBeLessThan(
      body.indexOf("heightInput.focus({ preventScroll: true })"),
    );
    expect(body).toContain('heightInput.scrollIntoView({ block: "nearest" })');
    const scrollAt = body.indexOf("heightInput.scrollIntoView");
    expect(scrollAt).toBeGreaterThan(body.indexOf("heightInput.focus({ preventScroll: true })"));
    expect(scrollAt).toBeLessThan(body.indexOf("heightInput.select()"));
  });
});

const g = globalThis as unknown as Record<string, unknown>;

afterEach(() => {
  delete g.document;
  delete g.requestAnimationFrame;
  delete g.cancelAnimationFrame;
});

const stubEl = () => {
  const listeners = new Map<string, Array<(e: never) => void>>();
  const el = {
    textContent: "",
    value: "0",
    disabled: false,
    dataset: {} as Record<string, string>,
    attrs: new Map<string, string>(),
    setAttribute(name: string, value: string) { this.attrs.set(name, value); },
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
  const docListeners = new Map<string, Array<(e: never) => void>>();
  const fakeDocument = {
    hidden: false,
    addEventListener(type: string, fn: (e: never) => void) {
      docListeners.set(type, [...(docListeners.get(type) ?? []), fn]);
    },
    removeEventListener(type: string, fn: (e: never) => void) {
      docListeners.set(type, (docListeners.get(type) ?? []).filter((f) => f !== fn));
    },
  };
  g.document = fakeDocument;
  const stage = stubEl();
  const canvas = { ...stubEl(), width: 640, height: 220, getContext: () => null };
  const readout = stubEl(); const model = stubEl(); const status = stubEl(); const time = stubEl();
  const play = stubEl(); const pause = stubEl(); const step = stubEl(); const reset = stubEl(); const scrub = stubEl();
  const announced: string[] = [];
  const api = createMotionStage({
    stage: stage as never, canvas: canvas as never, readoutEl: readout as never,
    modelEl: model as never, statusEl: status as never, timeEl: time as never,
    playEl: play as never, pauseEl: pause as never, stepEl: step as never,
    resetEl: reset as never, scrubEl: scrub as never,
    onAnnounce: (text) => announced.push(text),
  });
  const fireVisibility = (hidden: boolean) => {
    fakeDocument.hidden = hidden;
    for (const fn of docListeners.get("visibilitychange") ?? []) fn({} as never);
  };
  return { api, stage, canvas, play, pause, fireVisibility };
}

describe("pass344: hidden tab pauses motion truthfully and never auto-resumes", () => {
  test("datasets and buttons redraw to paused at the frozen t", () => {
    const h = makeStage();
    h.api.setSolution(physicsStudioFor(buildMechanicsExample(), "force", "3") as never);
    h.api.play();
    h.api.advance(500);
    expect(h.api.snapshot().playing).toBe(true);
    expect(h.stage.dataset.motionPlaying).toBe("true");
    expect(h.play.disabled).toBe(true);

    h.fireVisibility(true);
    expect(h.api.snapshot().playing).toBe(false);
    expect(h.api.snapshot().t).toBeCloseTo(0.5, 9);
    // The defect: these stayed "true"/disabled while t was frozen.
    expect(h.stage.dataset.motionPlaying).toBe("false");
    expect(h.canvas.dataset.motionPlaying).toBe("false");
    expect(h.play.dataset.motionPlaying).toBe("false");
    expect(h.play.disabled).toBe(false);
    expect(h.pause.disabled).toBe(true);

    h.api.advance(1000);
    expect(h.api.snapshot().t).toBeCloseTo(0.5, 9);

    h.fireVisibility(false);
    expect(h.api.snapshot().playing).toBe(false); // never auto-resumes
    h.api.advance(1000);
    expect(h.api.snapshot().t).toBeCloseTo(0.5, 9);

    h.api.play(); // explicit Play is the only way back
    expect(h.api.snapshot().playing).toBe(true);
    h.api.destroy();
  });
});
