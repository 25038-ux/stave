import { afterEach, describe, expect, test } from "vitest";
import { sky, toolsOpenCoversHero } from "../src/ui/sky";

/**
 * Pass 328: the hero globe/orb must not keep painting while the open Tools
 * sheet covers them. Live Playwright probe before the fix (1280x820 and
 * 390x844): with Tools open and focus retained in #expression — the CSS
 * park rule's :focus-within guard keeps .equation-sheet rendered behind
 * the fixed opaque sheet so focus is never dropped — clearRect counted
 * 24 draws/1.2s on each canvas, entirely unseen. With focus outside the
 * sheet the park rule hid it and IO already paused (0 draws). Coverage is
 * geometric: a short panel that never reaches the canvas must not freeze
 * a still-visible globe.
 */

type Rect = { top: number; bottom: number; left: number; right: number; width: number; height: number };
const rect = (top: number, bottom: number, left: number, right: number): Rect => ({
  top, bottom, left, right, width: right - left, height: bottom - top,
});
const HERO = rect(102, 627, 436, 756);
const COVERING = rect(83, 807, 13, 1267); // measured desktop panel rect
const SHORT = rect(700, 790, 13, 1267); // open but below the hero: no overlap

const g = globalThis as unknown as Record<string, unknown>;

function makeCtx(counter: () => void) {
  const gradient = { addColorStop: () => {} };
  const noop = () => {};
  return {
    setTransform: noop, translate: noop, save: noop, restore: noop, rotate: noop,
    beginPath: noop, ellipse: noop, arc: noop, fill: noop, stroke: noop,
    fillRect: noop, lineTo: noop, drawImage: noop, fillText: noop, moveTo: noop,
    createRadialGradient: () => gradient, createLinearGradient: () => gradient,
    clearRect: () => counter(),
    fillStyle: "", strokeStyle: "", lineWidth: 0, globalAlpha: 1,
  };
}

function setup(initialPanel: Rect) {
  const draws = { earth: 0, orb: 0 };
  let panelRect: Rect = initialPanel;
  let toolsOpen = false;
  const docListeners = new Map<string, Array<(e: never) => void>>();
  const winListeners = new Map<string, Array<(e: never) => void>>();
  const toggleListeners: Array<(e: never) => void> = [];
  const pending = new Map<number, (ts: number) => void>();
  let nextId = 0;
  let now = 1000;

  const sheet = { id: "equation-sheet" };
  const earthCtx = makeCtx(() => { draws.earth++; });
  const orbCtx = makeCtx(() => { draws.orb++; });
  const atlasCtx = makeCtx(() => {});

  const earthEl = {
    id: "earth", parentElement: sheet,
    getContext: () => earthCtx,
    getBoundingClientRect: () => ({ ...HERO }),
  };
  const orbEl = {
    id: "orb", parentElement: sheet,
    getContext: () => orbCtx,
    getBoundingClientRect: () => ({ ...HERO }),
  };
  const button = { textContent: "", onclick: null as unknown };
  const disclosure = {
    id: "tools-disclosure",
    get open() { return toolsOpen; },
    set open(v: boolean) { toolsOpen = v; },
    addEventListener: (_t: string, fn: (e: never) => void) => { toggleListeners.push(fn); },
  };
  const panel = {
    id: "tools-panel",
    getBoundingClientRect: () => ({ ...panelRect }),
  };
  const bySelector: Record<string, unknown> = {
    "#earth": earthEl, "#orb": orbEl, "#motion-toggle": button,
    "#tools-disclosure": disclosure, "#tools-panel": panel,
  };

  g.document = {
    hidden: false,
    querySelector: (sel: string) => bySelector[sel] ?? null,
    createElement: () => ({ width: 0, height: 0, getContext: () => atlasCtx }),
    addEventListener: (type: string, fn: (e: never) => void) => {
      docListeners.set(type, [...(docListeners.get(type) ?? []), fn]);
    },
  };
  g.matchMedia = () => ({ matches: false, onchange: null });
  g.IntersectionObserver = class {
    observe() {}
    disconnect() {}
  };
  g.requestAnimationFrame = (cb: (ts: number) => void) => {
    const id = ++nextId; pending.set(id, cb); return id;
  };
  g.cancelAnimationFrame = (id: number) => { pending.delete(id); };
  g.addEventListener = (type: string, fn: (e: never) => void) => {
    winListeners.set(type, [...(winListeners.get(type) ?? []), fn]);
  };

  const fireToggle = () => { for (const fn of [...toggleListeners]) fn({} as never); };
  const fireFocusIn = () => { for (const fn of docListeners.get("focusin") ?? []) fn({} as never); };
  const runFrames = (n: number) => {
    for (let i = 0; i < n; i++) {
      const cbs = [...pending.values()];
      pending.clear();
      if (!cbs.length) break;
      now += 50;
      for (const cb of cbs) cb(now);
    }
  };

  return {
    draws, button,
    get toolsOpen() { return toolsOpen; },
    setPanel(r: Rect) { panelRect = r; },
    setOpen(v: boolean) { toolsOpen = v; },
    fireToggle, fireFocusIn, runFrames,
    pendingCount: () => pending.size,
  };
}

afterEach(() => {
  delete g.document;
  delete g.matchMedia;
  delete g.IntersectionObserver;
  delete g.requestAnimationFrame;
  delete g.cancelAnimationFrame;
  delete g.addEventListener;
});

describe("pass328 toolsOpenCoversHero (pure geometry)", () => {
  test("closed Tools never covers, even when rects overlap", () => {
    expect(toolsOpenCoversHero(false, COVERING, HERO)).toBe(false);
  });
  test("open Tools covering the hero covers", () => {
    expect(toolsOpenCoversHero(true, COVERING, HERO)).toBe(true);
  });
  test("open short panel below the hero does not cover", () => {
    expect(toolsOpenCoversHero(true, SHORT, HERO)).toBe(false);
  });
  test("open panel beside the hero does not cover", () => {
    expect(toolsOpenCoversHero(true, rect(83, 807, 0, 100), HERO)).toBe(false);
  });
  test("touching edges do not cover", () => {
    expect(toolsOpenCoversHero(true, rect(627, 800, 13, 1267), HERO)).toBe(false);
  });
  test("unknown geometry with Tools open fails covered (opaque sheet)", () => {
    expect(toolsOpenCoversHero(true, null, HERO)).toBe(true);
    expect(toolsOpenCoversHero(true, undefined, HERO)).toBe(true);
    expect(toolsOpenCoversHero(true, { ...COVERING, width: 0 }, HERO)).toBe(true);
    expect(toolsOpenCoversHero(true, COVERING, { ...HERO, width: 0 })).toBe(true);
  });
});

describe("pass328 sky tick under the open Tools sheet", () => {
  test("setup sanity: visible hero draws and keeps scheduling", () => {
    const h = setup(COVERING);
    sky(() => 0, () => false);
    const afterInit = { ...h.draws };
    expect(afterInit.earth).toBeGreaterThan(0);
    expect(afterInit.orb).toBe(afterInit.earth);
    h.runFrames(3);
    expect(h.draws.earth).toBeGreaterThan(afterInit.earth);
    expect(h.pendingCount()).toBe(1);
  });

  test("focus retained in the sheet while Tools covers it: no draws, nothing scheduled; closing redraws once and resumes", () => {
    const h = setup(COVERING);
    sky(() => 0, () => false);
    h.runFrames(2);
    const before = { ...h.draws };

    // Tools opened by voice/keyboard mid-edit: focus stays in #expression.
    h.setOpen(true);
    h.fireToggle();
    h.fireFocusIn();
    expect(h.draws).toEqual(before); // sync drew nothing while covered
    expect(h.pendingCount()).toBe(0);
    h.runFrames(5);
    expect(h.draws).toEqual(before); // still nothing painted behind the sheet

    // Collapse Tools: exactly one redraw, then the tick resumes.
    h.setOpen(false);
    h.fireToggle();
    expect(h.draws.earth).toBe(before.earth + 1);
    expect(h.draws.orb).toBe(before.orb + 1);
    expect(h.pendingCount()).toBe(1);
    h.runFrames(3);
    expect(h.draws.earth).toBeGreaterThan(before.earth + 1);
  });

  test("a tick queued before the sheet opened draws nothing (live re-check)", () => {
    const h = setup(COVERING);
    sky(() => 0, () => false);
    h.runFrames(1);
    const before = { ...h.draws };
    expect(h.pendingCount()).toBe(1);

    // Coverage changes without any toggle event reaching sky yet.
    h.setOpen(true);
    h.runFrames(1);
    expect(h.draws).toEqual(before);
    expect(h.pendingCount()).toBe(0); // loop stopped, not spinning

    h.setOpen(false);
    h.fireToggle();
    expect(h.draws.earth).toBe(before.earth + 1);
    h.runFrames(2);
    expect(h.draws.earth).toBeGreaterThan(before.earth + 1);
  });

  test("open Tools whose short panel does not reach the hero leaves the globe animating", () => {
    const h = setup(SHORT);
    sky(() => 0, () => false);
    const afterInit = { ...h.draws };
    h.setOpen(true);
    h.fireToggle();
    expect(h.draws.earth).toBeGreaterThan(afterInit.earth); // sync redrew once
    expect(h.pendingCount()).toBe(1);
    h.runFrames(3);
    expect(h.draws.earth).toBeGreaterThan(afterInit.earth + 1);
  });

  test("motion toggle label/pause behaviour is unchanged while uncovered", () => {
    const h = setup(COVERING);
    sky(() => 0, () => false);
    expect(h.button.textContent).toBe("Pause motion");
    (h.button.onclick as () => void)();
    expect(h.button.textContent).toBe("Resume motion");
    const pausedDraws = { ...h.draws };
    h.runFrames(3);
    expect(h.draws).toEqual(pausedDraws);
    (h.button.onclick as () => void)();
    expect(h.button.textContent).toBe("Pause motion");
    h.runFrames(2);
    expect(h.draws.earth).toBeGreaterThan(pausedDraws.earth);
  });
});
