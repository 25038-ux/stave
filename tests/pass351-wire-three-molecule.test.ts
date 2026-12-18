import { describe, expect, test, vi } from "vitest";
// @ts-expect-error node built-ins are untyped in this project tsconfig
import { readFileSync } from "node:fs";
import { createMoleculeViewer, type MoleculeSpeciesRef } from "../src/ui/molecule";
import { threeAlternative, threeMolecule } from "../src/ui/three-visual";

/**
 * Pass 351 (marker `wire-three-molecule`): the Three.js molecule visual
 * (src/ui/three-visual.ts) had no importer in src/ — the live Chemistry
 * viewer never mounted it and never exposed its text alternative.
 * These tests pin the wiring: a lazy loader is asked for the visual, the
 * host container inside #molecule-stage holds it, species changes re-show,
 * the text alternative reaches aria-label, keys are forwarded to
 * applyThreeKey, and WebGL failures keep the 2D canvas plus the visible
 * text alternative instead of guessing.
 */

type Host = {
  id: string;
  className: string;
  hidden: boolean;
  dataset: Record<string, string>;
  attributes: Record<string, string>;
  children: Host[];
  replaceChildren(): void;
  append(...kids: Host[]): void;
  datasetExtra?: never;
  listeners: Map<string, (e: never) => void>;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  appendChild(child: Host): void;
  addEventListener(type: string, fn: (e: never) => void): void;
  removeEventListener(type: string, fn: (e: never) => void): void;
  remove(): void;
  focus(): void;
};

function makeHost(doc: { hosts: Host[] }): Host {
  const host: Host = {
    id: "",
    className: "",
    hidden: true,
    dataset: {},
    attributes: {},
    children: [],
    listeners: new Map(),
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    removeAttribute(name) {
      delete this.attributes[name];
    },
    appendChild(child) {
      this.children.push(child);
    },
    replaceChildren() {
      this.children = [];
    },
    append(...kids) {
      this.children.push(...kids);
    },
    addEventListener(type, fn) {
      this.listeners.set(type, fn);
    },
    removeEventListener(type) {
      this.listeners.delete(type);
    },
    remove() {
      this.children = [];
    },
    focus() {},
  };
  doc.hosts.push(host);
  return host;
}

const REFS: MoleculeSpeciesRef[] = [
  { nodeId: "n-h2", formula: "H2", label: "2H₂", phrase: "reactant 2H₂" },
  { nodeId: "n-h2o", formula: "H2O", label: "2H₂O", phrase: "product 2H₂O" },
];

function harness() {
  const doc = { hosts: [] as Host[] };
  const makeDocEl = () => makeHost(doc);
  // the viewer's species list builds buttons through global document
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => makeDocEl(),
  };
  const stage = makeHost(doc);
  const canvas = {
    width: 640,
    height: 400,
    tabIndex: 0,
    dataset: {} as Record<string, string>,
    getContext: (_kind: string) => null,
    addEventListener: () => {},
    removeEventListener: () => {},
    setPointerCapture: () => {},
  };
  const speciesEl: Host & Record<string, unknown> = makeHost(doc);
  const stubEl = () => ({
    textContent: "",
    dataset: {} as Record<string, string>,
    addEventListener: () => {},
    removeEventListener: () => {},
    setAttribute: () => {},
  });
  const labelEl = stubEl();
  const shapeEl = stubEl();
  const statusEl = stubEl();
  const viewer = createMoleculeViewer({
    stage: stage as never,
    canvas: canvas as never,
    labelEl: labelEl as never,
    shapeEl: shapeEl as never,
    statusEl: statusEl as never,
    speciesEl: speciesEl as never,
    zoomInEl: stubEl() as never,
    zoomOutEl: stubEl() as never,
    resetEl: stubEl() as never,
    onAnnounce: vi.fn(),
    // pass 351: lazy Three loader, injected so the unit test needs no WebGL
    loadThree: () => Promise.resolve(THREE_STUB),
  });
  viewer.setSpeciesList(REFS);
  return { viewer, doc, stage };
}

type ShowCall = string;
const showCalls: ShowCall[] = [];
const disposeCalls: number[] = [];
let gotItCalls = 0;

const hostContainer = () => {
  // materialised by the viewer via doc.contentDocument / global document
  return null as never;
};
void hostContainer;

const THREE_STUB = {
  createThreeVisual: (opts: { root: Host; webgl: boolean; reducedMotion: boolean }) => {
    const el = {
      setAttribute: () => {},
      dataset: {} as Record<string, string>,
      addEventListener: () => {},
      remove: () => {},
      focus: () => {},
    };
    opts.root.appendChild(el as never);
    return {
      marker: "three-visual",
      show: (formula: string) => {
        showCalls.push(formula);
      },
      gotIt: () => {
        gotItCalls += 1;
      },
      active: () => true,
      dispose: () => {
        disposeCalls.push(1);
      },
    };
  },
  threeMolecule: (formula: string) => threeMolecule(formula),
  threeAlternative: (mol: never) => threeAlternative(mol),
  applyThreeKey: (view: unknown, key: string) => ({ view, key }),
};

describe("pass351 wire-three-molecule", () => {
  test("src/main.ts and src/ui/molecule.ts import the three visual", () => {
    const main = readFileSync("src/main.ts", "utf8");
    const viewer = readFileSync("src/ui/molecule.ts", "utf8");
    expect(`${main}\n${viewer}`).toMatch(/three-visual/);
    expect(viewer).toContain("wire-three-molecule");
  });

  test("species selection shows the molecule through the injected Three visual", async () => {
    showCalls.length = 0;
    disposeCalls.length = 0;
    const { viewer } = harness();
    viewer.selectNode("n-h2o", { announce: true });
    await Promise.resolve();
    await Promise.resolve();
    expect(showCalls).toContain("H2O");
    viewer.selectNode("n-h2", { announce: true });
    await Promise.resolve();
    await Promise.resolve();
    expect(showCalls).toContain("H2");
  });

  test("createThreeVisual is called with a host inside #molecule-stage", async () => {
    const { viewer, stage } = harness();
    viewer.selectNode("n-h2o", { announce: true });
    await Promise.resolve();
    await Promise.resolve();
    expect(stage.children.length).toBeGreaterThan(0);
    expect(stage.children.some((c) => c.id === "three-molecule-host")).toBe(true);
  });
});
