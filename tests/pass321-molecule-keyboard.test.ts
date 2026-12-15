import { describe, expect, test, vi, afterEach } from "vitest";
import { createMoleculeViewer, type MoleculeSpeciesRef } from "../src/ui/molecule";

/**
 * Pass 321: the Chemistry 3D viewer (pass 295, voice in 317) already rotates
 * by drag, keyboard and voice, but live Playwright probing showed keyboard
 * Arrow rotation was silent while drag-end and voice rotate() announced
 * "Rotated ... yaw X degrees". BUILD-SPEC requires every move to announce.
 * Also: main.ts re-selects the cursor species silently on every chemistry
 * render; that must not reset the learner's rotated view, and zoom keys
 * must not clobber the full yaw/pitch/zoom orientation dataset.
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

class StubCanvas {
  width = 640;
  height = 400;
  tabIndex = 0;
  dataset: Record<string, string> = {};
  listeners = new Map<string, (e: never) => void>();
  getContext(_kind: string) { return null; }
  addEventListener(type: string, fn: (e: never) => void) { this.listeners.set(type, fn); }
  removeEventListener(type: string) { this.listeners.delete(type); }
  setPointerCapture(_id: number) {}
  press(key: string, shiftKey = false) {
    const fn = this.listeners.get("keydown");
    if (!fn) throw new Error("no keydown handler registered");
    fn({ key, shiftKey, preventDefault: vi.fn() } as never);
  }
}

const REFS: MoleculeSpeciesRef[] = [
  { nodeId: "n-h2", formula: "H2", label: "2H₂", phrase: "reactant 2H₂" },
  { nodeId: "n-o2", formula: "O2", label: "O₂", phrase: "reactant O₂" },
  { nodeId: "n-h2o", formula: "H2O", label: "2H₂O", phrase: "product 2H₂O" },
];

function harness() {
  const stage = new StubEl();
  const canvas = new StubCanvas();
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
  return { viewer, canvas, statusEl, speciesEl, announcements, zoomInEl };
}

afterEach(() => {
  delete (globalThis as unknown as { document?: unknown }).document;
});

describe("pass321 molecule keyboard announcements", () => {
  test("ArrowRight announces the rotated yaw/pitch/zoom like drag and voice do", () => {
    const h = harness();
    expect(h.viewer.getModel()?.formula).toBe("H2O"); // preferred species
    h.announcements.length = 0;
    h.canvas.press("ArrowRight");
    expect(h.viewer.getView().yawDeg).toBe(-12); // -18 default + 6 deg step
    expect(h.announcements).toEqual([
      "Rotated H₂O: yaw -12 degrees, pitch 12 degrees, zoom 100 percent.",
    ]);
    h.canvas.press("ArrowDown");
    expect(h.announcements.at(-1)).toContain("pitch 6 degrees");
    h.canvas.press("ArrowLeft", true);
    expect(h.announcements.at(-1)).toContain("yaw -13 degrees"); // fine 1 deg step
  });

  test("zoom key announces zoom but keeps the full orientation dataset", () => {
    const h = harness();
    h.announcements.length = 0;
    h.canvas.press("+");
    expect(h.announcements).toEqual(["Zoom 112 percent."]);
    // syncLabels wrote yaw/pitch/zoom; the zoom branch must not overwrite
    // it with a zoom-only string.
    expect(h.statusEl.dataset.orientation).toContain("yaw -18 degrees");
    expect(h.statusEl.dataset.orientation).toContain("pitch 12 degrees");
    expect(h.statusEl.dataset.orientation).toContain("zoom 112 percent");
  });

  test("atom step and reset still announce after the rotation fix", () => {
    const h = harness();
    h.announcements.length = 0;
    h.canvas.press("]");
    expect(h.announcements.at(-1)).toMatch(/Atom 2 of 3: hydrogen/);
    h.canvas.press("r");
    expect(h.announcements.at(-1)).toContain("View reset: H₂O");
    expect(h.viewer.getView()).toMatchObject({ yawDeg: -18, pitchDeg: 12, zoom: 1 });
  });
});

describe("pass321 molecule view preservation across renders", () => {
  test("silent re-select of the same species (main.ts render path) keeps the rotated view", () => {
    const h = harness();
    h.canvas.press("ArrowRight");
    h.canvas.press("ArrowRight");
    const rotated = h.viewer.getView();
    expect(rotated.yawDeg).toBe(-6);
    h.announcements.length = 0;
    // main.ts calls this on every chemistry render while the cursor is on
    // the species; it must not spin the molecule back to the start pose.
    expect(h.viewer.selectNode("n-h2o", { announce: false })).toBe(true);
    expect(h.viewer.getView().yawDeg).toBe(rotated.yawDeg);
    expect(h.announcements).toEqual([]);
    // setSpeciesList (also rebuilt every render) likewise keeps the view.
    h.viewer.setSpeciesList(REFS);
    expect(h.viewer.getView().yawDeg).toBe(rotated.yawDeg);
  });

  test("explicit announced selection still resets view and announces the species", () => {
    const h = harness();
    h.canvas.press("ArrowRight");
    h.announcements.length = 0;
    expect(h.viewer.selectNode("n-h2")).toBe(true);
    expect(h.viewer.getModel()?.formula).toBe("H2");
    expect(h.viewer.getView()).toMatchObject({ yawDeg: -18, pitchDeg: 12, zoom: 1, selected: 0 });
    expect(h.announcements.length).toBe(1);
    expect(h.announcements[0]).toContain("Hydrogen gas, H2");
    // Zoom buttons wired through the harness element still work.
    h.zoomInEl.listeners.get("click")?.({} as never);
    expect(h.announcements.at(-1)).toContain("Zoom 120 percent");
  });

  test("switching species via formula updates model, datasets and pressed state", () => {
    const h = harness();
    expect(h.viewer.selectFormula("O2")).toBe(true);
    expect(h.viewer.getModel()?.formula).toBe("O2");
    expect(h.canvas.dataset.species).toBe("O2");
    expect(h.canvas.dataset.atoms).toBe("2");
    expect(h.canvas.dataset.bonds).toBe("1");
    const pressed = h.speciesEl.children.map((b) => b.attributes["aria-pressed"]);
    expect(pressed).toEqual(["false", "true", "false"]);
  });
});

describe("pass321 molecule off-screen label sync", () => {
  test("off-screen stage defers painting but keeps labels/datasets current", () => {
    let ioCallback: ((entries: { isIntersecting: boolean }[]) => void) | null = null;
    class FakeIO {
      constructor(cb: (entries: { isIntersecting: boolean }[]) => void) { ioCallback = cb; }
      observe() {}
      disconnect() {}
    }
    (globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = FakeIO;
    try {
      const paint = { fillRect: 0, fillText: 0 };
      const fakeCtx = {
        clearRect() {}, fillRect() { paint.fillRect++; },
        beginPath() {}, arc() {}, fill() {}, stroke() {},
        moveTo() {}, lineTo() {}, fillText() { paint.fillText++; },
        fillStyle: "", strokeStyle: "", lineWidth: 0, lineCap: "",
        font: "", textAlign: "", textBaseline: "",
      };
      const stage = new StubEl();
      const canvas = new StubCanvas();
      (canvas as unknown as { getContext: () => typeof fakeCtx }).getContext = () => fakeCtx;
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
        stage: stage as never, canvas: canvas as never,
        labelEl: labelEl as never, shapeEl: shapeEl as never,
        statusEl: statusEl as never, speciesEl: speciesEl as never,
        zoomInEl: zoomInEl as never, zoomOutEl: zoomOutEl as never,
        resetEl: resetEl as never,
        onAnnounce: (text: string) => announcements.push(text),
      } as never);
      viewer.setSpeciesList(REFS);
      expect(viewer.getModel()?.formula).toBe("H2O");
      expect(ioCallback).not.toBeNull();
      const cb = ioCallback!;
      cb([{ isIntersecting: false }]);
      const paintsOffscreen = paint.fillRect;
      // Stale sentinels: any species/view change must rewrite the text
      // alternative even though painting is deferred below the fold.
      labelEl.textContent = "STALE";
      canvas.dataset.species = "STALE";
      canvas.dataset.yaw = "999";
      expect(viewer.selectFormula("O2", { announce: false })).toBe(true);
      expect(labelEl.textContent).toContain("O₂");
      expect(shapeEl.textContent).toContain("Oxygen gas");
      expect(canvas.dataset.species).toBe("O2");
      expect(canvas.dataset.yaw).toBe("-18");
      expect(statusEl.dataset.orientation).toContain("yaw -18 degrees");
      expect(statusEl.dataset.orientation).toContain("zoom 100 percent");
      expect(paint.fillRect).toBe(paintsOffscreen); // still deferred
      canvas.press("ArrowRight");
      expect(canvas.dataset.yaw).toBe("-12");
      expect(announcements.at(-1)).toContain("Rotated O₂");
      expect(paint.fillRect).toBe(paintsOffscreen);
      cb([{ isIntersecting: true }]);
      expect(paint.fillRect).toBeGreaterThan(paintsOffscreen); // paints when visible again
    } finally {
      delete (globalThis as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
    }
  });
});
