import { describe, expect, test, vi, afterEach } from "vitest";
import { createMoleculeViewer, type MoleculeSpeciesRef } from "../src/ui/molecule";

/**
 * Pass 345: the Chemistry 3D viewer (pass 295) is verified end-to-end in a
 * live browser (drag/wheel/keyboard rotation, species switching, tap pick),
 * but two silent paths in setSpeciesList break a keyboard learner:
 *
 * 1. renderChemStudio rebuilds the species-button list on every chemistry
 *    render via replaceChildren(). A focused species button was destroyed
 *    and focus fell to <body>, so the next Tab restarted at the top of the
 *    page — the same trap the palette already guards against in main.ts.
 * 2. When a tree edit renames the species under a node id (H2O -> H2), the
 *    kept branch carried the inspected atom index across blindly, leaving
 *    `selected` past the new model's atoms: no ring, empty spoken position.
 */

type FakeDocument = {
  activeElement: StubButton | null;
  createElement: () => StubButton;
};

class StubButton {
  type = "button";
  className = "";
  textContent = "";
  disabled = false;
  dataset: Record<string, string> = {};
  attributes: Record<string, string> = {};
  listeners = new Map<string, (e: never) => void>();
  focusCount = 0;
  constructor(private readonly doc: FakeDocument) {}
  setAttribute(name: string, value: string) { this.attributes[name] = value; }
  addEventListener(type: string, fn: (e: never) => void) { this.listeners.set(type, fn); }
  removeEventListener(type: string) { this.listeners.delete(type); }
  click() { this.listeners.get("click")?.({} as never); }
  focus() { this.focusCount++; this.doc.activeElement = this; }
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
  const doc: FakeDocument = {
    activeElement: null,
    createElement: () => new StubButton(doc),
  };
  (globalThis as unknown as { document: unknown }).document = doc;
  const canvas = new StubCanvas();
  const speciesEl = new StubEl();
  const announcements: string[] = [];
  const viewer = createMoleculeViewer({
    stage: new StubEl() as never,
    canvas: canvas as never,
    labelEl: new StubEl() as never,
    shapeEl: new StubEl() as never,
    statusEl: new StubEl() as never,
    speciesEl: speciesEl as never,
    zoomInEl: new StubEl() as never,
    zoomOutEl: new StubEl() as never,
    resetEl: new StubEl() as never,
    onAnnounce: (text: string) => announcements.push(text),
  } as never);
  viewer.setSpeciesList(REFS);
  return { viewer, canvas, speciesEl, doc, announcements };
}

afterEach(() => {
  delete (globalThis as unknown as { document?: unknown }).document;
});

describe("pass345 molecule species-list focus retention", () => {
  test("a focused species button keeps focus across a list rebuild (coefficient edit)", () => {
    const h = harness();
    const before = h.speciesEl.children[1]; // O2
    before.focus();
    expect(h.doc.activeElement).toBe(before);

    // Exactly what renderChemStudio does on every chemistry render.
    h.viewer.setSpeciesList(REFS);

    const after = h.speciesEl.children[1];
    expect(after).not.toBe(before); // the DOM was rebuilt...
    expect(after.dataset.moleculeNode).toBe("n-o2");
    expect(after.focusCount).toBe(1); // ...but focus followed the species
    expect(h.doc.activeElement).toBe(after);
  });

  test("focus follows the species node when the list reorders", () => {
    const h = harness();
    h.speciesEl.children[1].focus(); // O2, previously index 1

    h.viewer.setSpeciesList([REFS[2], REFS[1], REFS[0]]);

    const o2 = h.speciesEl.children.find((b) => b.dataset.moleculeNode === "n-o2");
    expect(o2?.focusCount).toBe(1);
    expect(h.doc.activeElement).toBe(o2);
  });

  test("focus falls back to the nearest slot when the focused species leaves", () => {
    const h = harness();
    h.speciesEl.children[2].focus(); // H2O, last slot

    h.viewer.setSpeciesList([REFS[0], REFS[1]]);

    const last = h.speciesEl.children[h.speciesEl.children.length - 1];
    expect(last.dataset.moleculeNode).toBe("n-o2");
    expect(last.focusCount).toBe(1);
    expect(h.doc.activeElement).toBe(last);
  });

  test("no focus is stolen when no species button held it", () => {
    const h = harness();
    h.viewer.setSpeciesList(REFS);
    expect(h.doc.activeElement).toBeNull();
    expect(h.speciesEl.children.every((b) => b.focusCount === 0)).toBe(true);
  });

  test("an empty replacement list does not throw while a button was focused", () => {
    const h = harness();
    h.speciesEl.children[1].focus();
    expect(() => h.viewer.setSpeciesList([])).not.toThrow();
    expect(h.speciesEl.children).toEqual([]);
  });
});

describe("pass345 molecule inspected atom across a formula rename", () => {
  test("H2O atom 3 inspected, node renamed to H2: selection lands back in range", () => {
    const h = harness();
    expect(h.viewer.getModel()?.formula).toBe("H2O"); // preferred species
    h.canvas.press("]");
    h.canvas.press("]");
    expect(h.viewer.getView().selected).toBe(2);
    expect(h.canvas.dataset.selectedAtom).toBe("3");

    // Same node id, new formula: the kept branch of setSpeciesList.
    h.viewer.setSpeciesList([
      REFS[0],
      REFS[1],
      { nodeId: "n-h2o", formula: "H2", label: "H₂", phrase: "product H₂" },
    ]);

    expect(h.viewer.getModel()?.formula).toBe("H2");
    expect(h.viewer.getView().selected).toBe(0);
    expect(h.canvas.dataset.selectedAtom).toBe("1");
  });

  test("an inspected atom still in range survives the rename", () => {
    const h = harness();
    h.canvas.press("]"); // H2O atom 2 (index 1)
    expect(h.viewer.getView().selected).toBe(1);

    h.viewer.setSpeciesList([
      REFS[0],
      REFS[1],
      { nodeId: "n-h2o", formula: "H2", label: "H₂", phrase: "product H₂" },
    ]);

    expect(h.viewer.getModel()?.formula).toBe("H2");
    expect(h.viewer.getView().selected).toBe(1);
    expect(h.canvas.dataset.selectedAtom).toBe("2");
  });

  test("a coefficient edit (same formula) keeps pose and inspected atom", () => {
    const h = harness();
    h.canvas.press("ArrowRight");
    h.canvas.press("]");
    h.canvas.press("]");
    const before = h.viewer.getView();
    expect(before.selected).toBe(2);

    h.viewer.setSpeciesList(REFS);

    expect(h.viewer.getView()).toEqual(before);
    expect(h.canvas.dataset.selectedAtom).toBe("3");
  });
});
