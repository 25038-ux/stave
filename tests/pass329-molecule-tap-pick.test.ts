import { afterEach, describe, expect, test, vi } from "vitest";
// @ts-expect-error node built-ins are untyped in this project tsconfig (see pass295)
import { readFileSync } from "node:fs";
import {
  createMoleculeViewer,
  moleculeForFormula,
  pickMoleculeAtom,
  projectMolecule,
  type MoleculeSpeciesRef,
  type ProjectedAtom,
} from "../src/ui/molecule";

/**
 * Pass 329: the Chemistry 3D canvas is primarily a touch/mouse surface, but
 * before this pass every sub-threshold press was treated as a tiny drag and
 * announced an (almost) unchanged orientation. A tap should instead inspect
 * the atom under the finger - the pointer equivalent of `[` / `]` - while a
 * real drag or pinch keeps its one-summary-per-gesture behaviour. Wheel zoom
 * was also silent, unlike the zoom buttons and +/- keys.
 */

class StubButton {
  type = "button";
  className = "";
  textContent = "";
  disabled = false;
  dataset: Record<string, string> = {};
  attributes: Record<string, string> = {};
  listeners = new Map<string, (e: never) => void>();
  setAttribute(name: string, value: string) { this.attributes[name] = value; }
  addEventListener(type: string, fn: (e: never) => void) { this.listeners.set(type, fn); }
  removeEventListener(type: string) { this.listeners.delete(type); }
  click() { this.listeners.get("click")?.({} as never); }
}

class StubEl {
  textContent = "";
  disabled = false;
  dataset: Record<string, string> = {};
  children: StubButton[] = [];
  listeners = new Map<string, (e: never) => void>();
  setAttribute(_name: string, _value: string) {}
  addEventListener(type: string, fn: (e: never) => void) { this.listeners.set(type, fn); }
  removeEventListener(type: string) { this.listeners.delete(type); }
  replaceChildren() { this.children = []; }
  append(child: StubButton) { this.children.push(child); }
}

type Rect = { left: number; top: number; width: number; height: number };

class StubCanvas {
  width = 640;
  height = 400;
  tabIndex = 0;
  dataset: Record<string, string> = {};
  listeners = new Map<string, (e: never) => void>();
  getBoundingClientRect: (() => Rect) | undefined;

  constructor(rect?: Rect) {
    if (rect) this.getBoundingClientRect = () => ({ ...rect });
  }

  getContext(_kind: string) { return null; }
  addEventListener(type: string, fn: (e: never) => void) { this.listeners.set(type, fn); }
  removeEventListener(type: string) { this.listeners.delete(type); }
  setPointerCapture(_id: number) {}

  pointer(type: string, pointerId: number, clientX: number, clientY: number) {
    const fn = this.listeners.get(type);
    if (!fn) throw new Error(`no ${type} handler registered`);
    fn({ type, pointerId, clientX, clientY, preventDefault: vi.fn() } as never);
  }

  wheel(deltaY: number) {
    const fn = this.listeners.get("wheel");
    if (!fn) throw new Error("no wheel handler registered");
    fn({ deltaY, preventDefault: vi.fn() } as never);
  }
}

const REFS: MoleculeSpeciesRef[] = [
  { nodeId: "n-h2", formula: "H2", label: "2H₂", phrase: "reactant 2H₂" },
  { nodeId: "n-o2", formula: "O2", label: "O₂", phrase: "reactant O₂" },
  { nodeId: "n-h2o", formula: "H2O", label: "2H₂O", phrase: "product 2H₂O" },
];

function harness(rect?: Rect) {
  const stage = new StubEl();
  const canvas = new StubCanvas(rect);
  const labelEl = new StubEl();
  const shapeEl = new StubEl();
  const statusEl = new StubEl();
  const speciesEl = new StubEl();
  const zoomInEl = new StubEl();
  const zoomOutEl = new StubEl();
  const resetEl = new StubEl();
  const announcements: string[] = [];
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => new StubButton(),
  };
  const viewer = createMoleculeViewer({
    stage: stage as never,
    canvas: canvas as never,
    labelEl: labelEl as never,
    shapeEl: shapeEl as never,
    statusEl: statusEl as never,
    speciesEl: speciesEl as never,
    zoomInEl: zoomInEl as never,
    zoomOutEl: zoomOutEl as never,
    resetEl: resetEl as never,
    onAnnounce: (text: string) => announcements.push(text),
  } as never);
  viewer.setSpeciesList(REFS);
  announcements.length = 0;
  return { viewer, canvas, statusEl, announcements };
}

/** Projected centre of water's oxygen (atom 3) in default pose, canvas px. */
function oxygenPoint(viewer: ReturnType<typeof harness>["viewer"]): { x: number; y: number } {
  const model = viewer.getModel()!;
  const projected = projectMolecule(model, viewer.getView(), 640, 400);
  const oxygen = projected.atoms[2]!;
  expect(oxygen.symbol).toBe("O");
  return { x: oxygen.x, y: oxygen.y };
}

afterEach(() => {
  vi.useRealTimers();
  delete (globalThis as unknown as { document?: unknown }).document;
});

describe("pass329 pickMoleculeAtom", () => {
  const atom = (overrides: Partial<ProjectedAtom>): ProjectedAtom => ({
    position: 1,
    symbol: "O",
    name: "Oxygen",
    x: 100,
    y: 100,
    radius: 20,
    depth: 0,
    selected: false,
    facing: "centre",
    ...overrides,
  });

  test("front-most atom wins an overlap, matching painter order", () => {
    const back = atom({ position: 1, depth: -1, x: 100 });
    const front = atom({ position: 2, depth: 1, x: 108 });
    // Both discs contain (104, 100); the nearer atom is what was drawn on top.
    expect(pickMoleculeAtom([front, back], 104, 100)).toBe(0);
    expect(pickMoleculeAtom([back, front], 104, 100)).toBe(1);
  });

  test("touch slop helps a near miss, but a background point picks nothing", () => {
    const only = atom({});
    expect(pickMoleculeAtom([only], 100 + 20 + 8, 100)).toBe(0);
    expect(pickMoleculeAtom([only], 100 + 20 + 9, 100)).toBeNull();
    expect(pickMoleculeAtom([only], 10, 10)).toBeNull();
    expect(pickMoleculeAtom([], 100, 100)).toBeNull();
  });
});

describe("pass329 tap-to-pick on the viewer", () => {
  test("tapping the oxygen selects atom 3 and speaks it, without rotating", () => {
    const h = harness();
    const before = h.viewer.getView();
    const point = oxygenPoint(h.viewer);

    h.canvas.pointer("pointerdown", 1, point.x, point.y);
    h.canvas.pointer("pointerup", 1, point.x, point.y);

    expect(h.viewer.getView()).toMatchObject({
      yawDeg: before.yawDeg,
      pitchDeg: before.pitchDeg,
      zoom: before.zoom,
      selected: 2,
    });
    expect(h.canvas.dataset.selectedAtom).toBe("3");
    expect(h.announcements).toHaveLength(1);
    expect(h.announcements[0]).toContain("Atom 3 of 3: oxygen (O)");
    expect(h.announcements[0]).toContain("single bond to hydrogen");
    expect(h.announcements[0]).not.toContain("Rotated");
  });

  test("a micro-drag within tap travel restores the start pose before picking", () => {
    const h = harness();
    const before = h.viewer.getView();
    const point = oxygenPoint(h.viewer);

    h.canvas.pointer("pointerdown", 1, point.x, point.y);
    h.canvas.pointer("pointermove", 1, point.x + 4, point.y + 3);
    h.canvas.pointer("pointerup", 1, point.x + 4, point.y + 3);

    expect(h.viewer.getView()).toMatchObject({
      yawDeg: before.yawDeg,
      pitchDeg: before.pitchDeg,
      selected: 2,
    });
    expect(h.announcements).toEqual([expect.stringContaining("Atom 3 of 3: oxygen (O)")]);
  });

  test("a background tap changes nothing and stays silent", () => {
    const h = harness();
    const before = h.viewer.getView();

    h.canvas.pointer("pointerdown", 1, 12, 12);
    h.canvas.pointer("pointerup", 1, 12, 12);

    expect(h.viewer.getView()).toEqual(before);
    expect(h.canvas.dataset.selectedAtom).toBe("1");
    expect(h.announcements).toEqual([]);
  });

  test("a scaled CSS rect maps client taps back to canvas pixels", () => {
    // Real canvas: 640x400 backing store displayed at 320x200 (retina / CSS
    // sizing). Client coords must be scaled or every pick misses by 2x.
    const rect: Rect = { left: 40, top: 60, width: 320, height: 200 };
    const h = harness(rect);
    const point = oxygenPoint(h.viewer);
    const clientX = rect.left + (point.x * rect.width) / 640;
    const clientY = rect.top + (point.y * rect.height) / 400;

    h.canvas.pointer("pointerdown", 1, clientX, clientY);
    h.canvas.pointer("pointerup", 1, clientX, clientY);

    expect(h.viewer.getView().selected).toBe(2);
    expect(h.announcements).toEqual([expect.stringContaining("Atom 3 of 3: oxygen (O)")]);
  });

  test("a real drag still rotates and announces exactly once", () => {
    const h = harness();

    h.canvas.pointer("pointerdown", 1, 100, 100);
    h.canvas.pointer("pointermove", 1, 220, 130);
    h.canvas.pointer("pointerup", 1, 220, 130);

    expect(h.viewer.getView()).toMatchObject({ yawDeg: 24, pitchDeg: 22.5, selected: 0 });
    expect(h.announcements).toEqual([
      "Rotated H₂O: yaw 24 degrees, pitch 23 degrees, zoom 100 percent.",
    ]);
  });

  test("a two-finger pinch zooms, speaks once at the end, and never tap-picks", () => {
    const h = harness();
    const point = oxygenPoint(h.viewer);

    h.canvas.pointer("pointerdown", 1, point.x, point.y);
    h.canvas.pointer("pointerdown", 2, point.x + 100, point.y);
    h.canvas.pointer("pointermove", 2, point.x + 200, point.y);
    h.canvas.pointer("pointermove", 1, point.x - 50, point.y);
    h.canvas.pointer("pointerup", 1, point.x - 50, point.y);
    // Lifting the first finger must not speak while the gesture continues.
    expect(h.announcements).toEqual([]);
    h.canvas.pointer("pointerup", 2, point.x + 200, point.y);

    expect(h.viewer.getView().zoom).toBeCloseTo(2.5, 5);
    expect(h.viewer.getView().selected).toBe(0);
    expect(h.announcements).toEqual([
      "Rotated H₂O: yaw -18 degrees, pitch 12 degrees, zoom 250 percent.",
    ]);
  });

  test("a stationary two-finger touch is a pinch, not a tap on the first finger's atom", () => {
    const h = harness();
    const point = oxygenPoint(h.viewer);

    h.canvas.pointer("pointerdown", 1, point.x, point.y);
    h.canvas.pointer("pointerdown", 2, point.x + 100, point.y);
    h.canvas.pointer("pointerup", 1, point.x, point.y);
    h.canvas.pointer("pointerup", 2, point.x + 100, point.y);

    expect(h.viewer.getView().selected).toBe(0);
    expect(h.announcements).toHaveLength(1);
    expect(h.announcements[0]).toContain("Rotated H₂O");
    expect(h.announcements[0]).not.toContain("Atom 3");
  });
});

describe("pass329 wheel zoom announcement", () => {
  test("wheel zoom redraws immediately but speaks once, after the stream settles", () => {
    vi.useFakeTimers();
    const h = harness();

    h.canvas.wheel(-500);
    expect(h.viewer.getView().zoom).toBeGreaterThan(1);
    expect(h.announcements).toEqual([]);

    // A second tick before the debounce fires must reset the timer, not
    // produce a second announcement 300ms after the first tick.
    vi.advanceTimersByTime(200);
    h.canvas.wheel(-500);
    vi.advanceTimersByTime(200);
    expect(h.announcements).toEqual([]);

    vi.advanceTimersByTime(100);
    expect(h.announcements).toEqual(["Zoom 275 percent."]);
  });
});

describe("pass329 tap-to-pick discoverability text", () => {
  test("every species speech and the stage help mention tapping an atom", () => {
    for (const formula of ["H2", "O2", "H2O"]) {
      expect(moleculeForFormula(formula)!.speech).toContain("brackets or a tap on an atom");
    }
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    // Canvas aria-label and the visible help paragraph both teach the tap.
    expect(html.match(/Click or tap an atom to inspect it/g)).toHaveLength(2);
  });
});
