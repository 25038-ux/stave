import { describe, expect, test, vi, afterEach } from "vitest";
import { createMoleculeViewer, type MoleculeSpeciesRef } from "../src/ui/molecule";

/**
 * Pass 325: live Playwright probing showed a synthetic/manual PointerEvent
 * drag failed to rotate and threw
 *   NotFoundError: setPointerCapture ... No active pointer
 * because onPointerDown called canvas.setPointerCapture() unguarded before
 * registering the pointer in the drag map — the throw aborted the whole
 * gesture. Real mouse pointers have an active capture target, so this
 * only surfaced with a synthetic pointer (exactly how some assistive /
 * automation paths drive the canvas). Capture must stay a best-effort
 * enhancement: a throwing/absent capture must not kill drag rotation.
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

class ThrowingCaptureCanvas {
  width = 640;
  height = 400;
  tabIndex = 0;
  dataset: Record<string, string> = {};
  listeners = new Map<string, (e: never) => void>();
  captureAttempts = 0;
  getContext(_kind: string) { return null; }
  addEventListener(type: string, fn: (e: never) => void) { this.listeners.set(type, fn); }
  removeEventListener(type: string) { this.listeners.delete(type); }
  setPointerCapture(_id: number): void {
    this.captureAttempts += 1;
    // Mirrors the live probe error for a pointer with no active capture.
    throw new DOMException("No active pointer with the given id", "NotFoundError");
  }
  pointer(type: string, pointerId: number, clientX: number, clientY: number) {
    const fn = this.listeners.get(type);
    if (!fn) throw new Error(`no ${type} handler registered`);
    fn({ pointerId, clientX, clientY, preventDefault: vi.fn() } as never);
  }
}

const REFS: MoleculeSpeciesRef[] = [
  { nodeId: "n-h2", formula: "H2", label: "2H₂", phrase: "reactant 2H₂" },
  { nodeId: "n-o2", formula: "O2", label: "O₂", phrase: "reactant O₂" },
  { nodeId: "n-h2o", formula: "H2O", label: "2H₂O", phrase: "product 2H₂O" },
];

function harness() {
  const stage = new StubEl();
  const canvas = new ThrowingCaptureCanvas();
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
  return { viewer, canvas, statusEl, announcements };
}

afterEach(() => {
  delete (globalThis as unknown as { document?: unknown }).document;
});

describe("pass325 molecule drag survives a throwing setPointerCapture", () => {
  test("synthetic pointer drag still rotates, updates datasets and announces once", () => {
    const h = harness();
    expect(h.viewer.getModel()?.formula).toBe("H2O");
    expect(h.viewer.getView()).toMatchObject({ yawDeg: -18, pitchDeg: 12 });
    h.announcements.length = 0;

    // The exact manual dispatch from the live probe: pointerdown must not
    // throw even though capture fails with NotFoundError.
    expect(() => {
      h.canvas.pointer("pointerdown", 7, 100, 100);
      h.canvas.pointer("pointermove", 7, 220, 130);
      h.canvas.pointer("pointerup", 7, 220, 130);
    }).not.toThrow();

    expect(h.canvas.captureAttempts).toBe(1);
    // dx=+120 -> yaw -18 + 120*0.35 = 24 ; dy=+30 -> pitch 12 + 30*0.35 = 22.5 -> 23 rounded
    expect(h.viewer.getView().yawDeg).toBeCloseTo(24, 5);
    expect(h.viewer.getView().pitchDeg).toBeCloseTo(22.5, 5);
    expect(h.canvas.dataset.yaw).toBe("24");
    expect(h.canvas.dataset.pitch).toBe("23");
    expect(h.statusEl.dataset.orientation).toContain("yaw 24 degrees");
    expect(h.announcements).toEqual([
      "Rotated H₂O: yaw 24 degrees, pitch 23 degrees, zoom 100 percent.",
    ]);
  });

  test("pointercancel after a capture failure still ends the gesture with one announcement", () => {
    const h = harness();
    h.announcements.length = 0;
    expect(() => {
      h.canvas.pointer("pointerdown", 9, 200, 200);
      h.canvas.pointer("pointermove", 9, 260, 200);
      h.canvas.pointer("pointercancel", 9, 260, 200);
    }).not.toThrow();
    expect(h.viewer.getView().yawDeg).toBeCloseTo(-18 + 60 * 0.35, 5);
    expect(h.announcements).toHaveLength(1);
    expect(h.announcements[0]).toContain("Rotated H₂O");
    // A stray move after cancel must not resume the finished drag.
    h.canvas.pointer("pointermove", 9, 400, 200);
    expect(h.viewer.getView().yawDeg).toBeCloseTo(3, 5);
    expect(h.announcements).toHaveLength(1);
  });

  test("species switching still works after a capture-failed drag", () => {
    const h = harness();
    h.canvas.pointer("pointerdown", 7, 100, 100);
    h.canvas.pointer("pointermove", 7, 220, 130);
    h.canvas.pointer("pointerup", 7, 220, 130);
    expect(h.viewer.selectFormula("O2")).toBe(true);
    expect(h.viewer.getModel()?.formula).toBe("O2");
    expect(h.canvas.dataset.species).toBe("O2");
    // Explicit announced species selection still resets to the default pose.
    expect(h.viewer.getView()).toMatchObject({ yawDeg: -18, pitchDeg: 12, zoom: 1, selected: 0 });
  });
});
