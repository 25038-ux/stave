import { describe, expect, test } from "vitest";
// @ts-expect-error node built-ins are untyped in this project tsconfig (see pass288/A-packs)
import { readFileSync } from "node:fs";
import {
  DEFAULT_MOLECULE_VIEW,
  clampZoom,
  moleculeAtomSpeech,
  moleculeForFormula,
  moleculeRefusal,
  projectMolecule,
  resetView,
  stepMoleculeView,
} from "../src/ui/molecule";

/**
 * Pass 295: the rotatable molecule must be real geometry, not a picture.
 * These tests pin the measured structures (bond lengths, bent angle),
 * prove perspective projection changes under rotation/zoom, pin keyboard
 * behaviour, and refuse unknown formulas instead of inventing a shape.
 */

const angleAt = (a: number[], b: number[], c: number[]): number => {
  const u = [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
  const v = [c[0]! - b[0]!, c[1]! - b[1]!, c[2]! - b[2]!];
  const cos = (u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!) / (Math.hypot(...u) * Math.hypot(...v));
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
};

describe("pass295 molecule structures", () => {
  test("H2 is linear with the measured 0.74 A single bond", () => {
    const m = moleculeForFormula("H2")!;
    expect(m.atoms.map((x) => x.symbol)).toEqual(["H", "H"]);
    expect(m.bonds).toHaveLength(1);
    expect(m.bonds[0]!.order).toBe(1);
    expect(m.bonds[0]!.lengthAngstrom).toBeCloseTo(0.74, 2);
    expect(m.shape).toBe("linear");
    // Centroid at origin so rotation is about the molecule.
    const c = m.atoms.reduce((t, x) => [t[0] + x.xyz[0], t[1] + x.xyz[1], t[2] + x.xyz[2]], [0, 0, 0] as number[]);
    expect(Math.hypot(...c)).toBeLessThan(1e-9);
  });

  test("O2 is linear with a double bond of 1.21 A", () => {
    const m = moleculeForFormula("O2")!;
    expect(m.atoms.map((x) => x.symbol)).toEqual(["O", "O"]);
    expect(m.bonds[0]!.order).toBe(2);
    expect(m.bonds[0]!.lengthAngstrom).toBeCloseTo(1.21, 2);
  });

  test("water is bent: H-O-H 104.5 degrees, O-H 0.958 A", () => {
    const m = moleculeForFormula("H2O")!;
    expect(m.atoms.map((x) => x.symbol)).toEqual(["H", "H", "O"]);
    expect(m.bonds.map((b) => b.order)).toEqual([1, 1]);
    for (const b of m.bonds) expect(b.lengthAngstrom).toBeCloseTo(0.958, 2);
    const [h1, h2, o] = m.atoms.map((x) => x.xyz);
    expect(angleAt(h1!, o!, h2!)).toBeCloseTo(104.5, 1);
    expect(m.bondAngleDeg).toBe(104.5);
    expect(m.speech).toContain("104.5");
  });

  test("unknown formulas are refused, never given an invented shape", () => {
    expect(moleculeForFormula("CO2")).toBeNull();
    expect(moleculeForFormula("CH4")).toBeNull();
    expect(moleculeRefusal("CO2")).toMatch(/cannot settle|only models known structures/i);
  });

  test("formula lookup is case/space tolerant", () => {
    expect(moleculeForFormula(" h2o ")?.formula).toBe("H2O");
  });
});

describe("pass295 projection is real perspective", () => {
  const water = moleculeForFormula("H2O")!;

  test("a quarter-turn yaw moves atoms in screen space and swaps depth order", () => {
    const a = projectMolecule(water, { yawDeg: 0, pitchDeg: 0, zoom: 1, selected: 0 }, 640, 400);
    const b = projectMolecule(water, { yawDeg: 90, pitchDeg: 0, zoom: 1, selected: 0 }, 640, 400);
    const moved = a.atoms.some((atom, i) => Math.abs(atom.x - b.atoms[i]!.x) > 5 || Math.abs(atom.y - b.atoms[i]!.y) > 5);
    expect(moved).toBe(true);
    // At yaw 0 both H share a depth; turned side-on they separate in depth.
    expect(Math.abs(b.atoms[0]!.depth - b.atoms[1]!.depth)).toBeGreaterThan(0.5);
  });

  test("zoom multiplies projected radii (perspective, not a flat scale of the label)", () => {
    const small = projectMolecule(water, { ...DEFAULT_MOLECULE_VIEW, zoom: 0.6 }, 640, 400);
    const big = projectMolecule(water, { ...DEFAULT_MOLECULE_VIEW, zoom: 1.8 }, 640, 400);
    expect(big.atoms[2]!.radius).toBeGreaterThan(small.atoms[2]!.radius * 1.8);
  });

  test("nearer atom is front and drawn later (occlusion order)", () => {
    const p = projectMolecule(water, { yawDeg: 90, pitchDeg: 0, zoom: 1, selected: 0 }, 640, 400);
    const front = p.atoms.reduce((m, x) => (x.depth > m.depth ? x : m));
    expect(front.facing).toBe("front");
    expect(p.drawOrder[p.drawOrder.length - 1]).toBe(front);
    expect(p.drawOrder[0]!.depth).toBeLessThanOrEqual(front.depth);
  });

  test("atom speech names element, facing and its bond in this orientation", () => {
    const view = { yawDeg: 90, pitchDeg: 0, zoom: 1, selected: 2 };
    const p = projectMolecule(water, view, 640, 400);
    const line = moleculeAtomSpeech(water, view, p.atoms[2]!);
    expect(line).toMatch(/oxygen/i);
    expect(line).toMatch(/single bond to hydrogen/i);
  });
});

describe("pass295 keyboard view steps", () => {
  test("arrows rotate, shift rotates finely, pitch clamps before the poles", () => {
    expect(stepMoleculeView(DEFAULT_MOLECULE_VIEW, "ArrowRight").yawDeg).toBe(DEFAULT_MOLECULE_VIEW.yawDeg + 6);
    expect(stepMoleculeView(DEFAULT_MOLECULE_VIEW, "ArrowLeft", { fine: true }).yawDeg).toBe(DEFAULT_MOLECULE_VIEW.yawDeg - 1);
    const top = stepMoleculeView({ ...DEFAULT_MOLECULE_VIEW, pitchDeg: 84 }, "ArrowUp");
    expect(top.pitchDeg).toBeLessThanOrEqual(85);
  });

  test("plus/minus zoom with clamping; reset restores yaw/pitch/zoom", () => {
    expect(stepMoleculeView(DEFAULT_MOLECULE_VIEW, "+").zoom).toBeGreaterThan(1);
    expect(stepMoleculeView({ ...DEFAULT_MOLECULE_VIEW, zoom: 2.7 }, "+").zoom).toBeLessThanOrEqual(2.75);
    expect(clampZoom(Number.NaN)).toBe(1);
    const spun = { yawDeg: 140, pitchDeg: -40, zoom: 2, selected: 1 };
    expect(resetView(spun)).toEqual({ yawDeg: DEFAULT_MOLECULE_VIEW.yawDeg, pitchDeg: DEFAULT_MOLECULE_VIEW.pitchDeg, zoom: 1, selected: 1 });
    expect(stepMoleculeView(spun, "r")).toEqual(resetView(spun));
  });

  test("brackets cycle the inspected atom with wrap-around", () => {
    const v = { ...DEFAULT_MOLECULE_VIEW, selected: 0 };
    expect(stepMoleculeView(v, "]", { atomCount: 3 }).selected).toBe(1);
    expect(stepMoleculeView(v, "[", { atomCount: 3 }).selected).toBe(2);
  });

  test("unhandled keys leave the view untouched", () => {
    expect(stepMoleculeView(DEFAULT_MOLECULE_VIEW, "x")).toBe(DEFAULT_MOLECULE_VIEW);
  });
});

describe("pass295 wiring in the built shell", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

  test("#molecule-stage sits inside the chemistry studio with a focusable canvas", () => {
    const studio = html.indexOf('id="chem-studio"');
    const stage = html.indexOf('id="molecule-stage"');
    const phys = html.indexOf('id="phys-studio"');
    expect(studio).toBeGreaterThan(-1);
    expect(stage).toBeGreaterThan(studio);
    expect(stage).toBeLessThan(phys);
    expect(html).toContain('id="molecule-canvas"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('id="molecule-zoom-in"');
    expect(html).toContain('id="molecule-reset"');
  });

  test("main.ts feeds the viewer the studio species and announces through the one live path", () => {
    expect(main).toContain("createMoleculeViewer");
    expect(main).toContain('el<HTMLElement>("molecule-stage")');
    expect(main).toContain("moleculeViewer.setSpeciesList");
    expect(main).toContain("onAnnounce: (text) => announceVisible(text)");
    expect(main).toContain("speciesPhrase(entry)");
  });

  test("pass337: the viewer is reachable from the top of the studio via the data-go jump", () => {
    // The canvas sits below the species table; without this control a learner
    // who just pressed Chemistry lands on the equation (focus moved there with
    // preventScroll) and never learns the 3D viewer exists.
    const studio = html.indexOf('id="chem-studio"');
    const jump = html.indexOf('id="molecule-jump"');
    const stage = html.indexOf('id="molecule-stage"');
    expect(jump).toBeGreaterThan(studio);
    expect(jump).toBeLessThan(stage);
    expect(html).toContain('data-go="molecule-canvas"');
    expect(html).toContain(">Open 3D molecule</button>");
    expect(html).toContain('id="molecule-jump-note"');
    // The existing [data-go] handler reveals the Tools panel if needed, then
    // focuses and scrolls the target into view (src/ui/voice.ts setupVoice).
    const voice = readFileSync(new URL("../src/ui/voice.ts", import.meta.url), "utf8");
    expect(voice).toContain('querySelectorAll<HTMLElement>("[data-go]")');
    expect(voice).toContain("toolsDisclosure.revealFor(dest)");
    expect(voice).toContain("dest.scrollIntoView");
    expect(css).toMatch(/\.molecule-jump-button\{[^}]*min-height:2\.2rem/);
    expect(css).toMatch(/\.molecule-jump-button:focus-visible/);
  });

  test("canvas has touch-action none (pinch/drag owned by the viewer) and a visible focus ring", () => {
    expect(css).toContain(".molecule-canvas");
    expect(css).toMatch(/\.molecule-canvas\{[^}]*touch-action:none/);
    expect(css).toMatch(/\.molecule-canvas:focus-visible/);
  });
});
