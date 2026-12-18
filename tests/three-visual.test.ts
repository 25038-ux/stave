// three-visual: pure 3D molecule data, text alternative, reduced-motion and dispose tests.
// Importing the module must NOT resolve three or WebGL at import time (lazy-loaded).
import { describe, expect, test } from "vitest";
import {
  threeMolecule,
  threeAlternative,
  threeRequest,
  reducedMotionQuery,
  applyThreeKey,
  createThreeVisual,
  THREE_VISUAL_MARKER,
} from "../src/ui/three-visual";

function angleDeg(a: number[], b: number[], c: number[]): number {
  const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const nu = Math.hypot(u[0], u[1], u[2]);
  const nv = Math.hypot(v[0], v[1], v[2]);
  return (Math.acos(dot / (nu * nv)) * 180) / Math.PI;
}

describe("three-visual", () => {
  test("keeps the three-visual marker", () => {
    expect(THREE_VISUAL_MARKER).toBe("three-visual");
  });

  test("molecule geometry and atom counts for H2O, H3O+, CH4, CO2", () => {
    const water = threeMolecule("H2O")!;
    expect(water.atoms).toHaveLength(3);
    expect(water.atoms.filter((a) => a.symbol === "H")).toHaveLength(2);
    expect(water.bonds).toHaveLength(2);
    expect(angleDeg(water.atoms[0].xyz, water.atoms[1].xyz, water.atoms[2].xyz)).toBeCloseTo(104.5, 1);

    const hydronium = threeMolecule("H3O+")!;
    expect(hydronium.atoms).toHaveLength(4);
    expect(hydronium.atoms.filter((a) => a.symbol === "H")).toHaveLength(3);
    expect(hydronium.bonds).toHaveLength(3);
    const o = hydronium.atoms[3].xyz;
    expect(angleDeg(hydronium.atoms[0].xyz, o, hydronium.atoms[1].xyz)).toBeCloseTo(107, 1);

    const methane = threeMolecule("CH4")!;
    expect(methane.atoms).toHaveLength(5);
    expect(methane.atoms.filter((a) => a.symbol === "H")).toHaveLength(4);
    expect(methane.bonds).toHaveLength(4);
    const c = methane.atoms[4].xyz;
    expect(angleDeg(methane.atoms[0].xyz, c, methane.atoms[1].xyz)).toBeCloseTo(109.5, 1);

    const co2 = threeMolecule("CO2")!;
    expect(co2.atoms).toHaveLength(3);
    expect(co2.atoms.filter((a) => a.symbol === "O")).toHaveLength(2);
    expect(co2.bonds.every((b) => b.order === 2)).toBe(true);
    expect(angleDeg(co2.atoms[0].xyz, co2.atoms[1].xyz, co2.atoms[2].xyz)).toBeCloseTo(180, 1);

    expect(threeMolecule("NOPE")).toBeNull();
  });

  test("text alternative names formula, atoms and bond angle", () => {
    const alt = threeAlternative(threeMolecule("H2O")!);
    expect(alt).toContain("H2O");
    expect(alt).toContain("3 atoms");
    expect(alt).toContain("104.5");
    expect(alt).toContain("Arrow keys");
  });

  test("reduced motion turns off auto-rotation", () => {
    const reduceMedia = { matches: true, addEventListener() {}, removeEventListener() {} };
    const seen: string[] = [];
    const win = { matchMedia: (q: string) => { seen.push(q); return reduceMedia; } };
    const mq = reducedMotionQuery(win);
    expect(seen[0]).toBe("(prefers-reduced-motion: reduce)");
    expect(mq.matches).toBe(true);
    expect(threeRequest("H2O", true).autoRotate).toBe(false);
    expect(threeRequest("H2O", false).autoRotate).toBe(true);
  });

  test("keyboard rotation, zoom and reset", () => {
    let v = threeRequest("H2O", false).view;
    v = applyThreeKey(v, "ArrowRight");
    expect(v.yawDeg).toBeGreaterThan(0);
    v = applyThreeKey(v, "+");
    expect(v.zoom).toBeGreaterThan(1);
    v = applyThreeKey(v, "r");
    expect(v.zoom).toBe(1);
    expect(v.yawDeg).toBe(0);
  });

  test("mounts an equal 2D fallback without WebGL and disposes cleanly", () => {
    const attached: string[] = [];
    const detached: string[] = [];
    const listeners: Record<string, (e: any) => void> = {};
    const node: any = {
      attrs: {} as Record<string, string>,
      dataset: {} as Record<string, string>,
      style: {} as Record<string, string>,
      children: [] as any[],
      textContent: "",
      setAttribute(k: string, v: string) { node.attrs[k] = v; },
      getAttribute(k: string) { return node.attrs[k]; },
      appendChild(c: any) { node.children.push(c); return c; },
      append(c: any) { node.children.push(c); },
      replaceChildren(...cs: any[]) { node.children = cs; },
      addEventListener(t: string, fn: any) { listeners[t] = fn; },
      removeEventListener(t: string) { delete listeners[t]; },
      remove() { detached.push(node.attrs["data-three-visual"] ?? ""); },
    };
    const doc: any = {
      createElement: () => {
        const n: any = { ...node };
        n.attrs = {}; n.dataset = {}; n.style = {}; n.children = [];
        n.setAttribute = (k: string, v: string) => { n.attrs[k] = v; };
        n.getAttribute = (k: string) => n.attrs[k];
        n.appendChild = (c: any) => { n.children.push(c); return c; };
        n.append = (c: any) => { n.children.push(c); };
        n.replaceChildren = (...cs: any[]) => { n.children = cs; };
        n.addEventListener = (t: string, fn: any) => { listeners[t] = fn; };
        n.removeEventListener = (t: string) => { delete listeners[t]; };
        n.remove = () => { detached.push(n.attrs["data-three-visual"] ?? ""); };
        return n;
      },
      createElementNS: () => {
        const n: any = { attrs: {} as Record<string, string>, children: [] as any[], setAttribute(k: string, v: string) { n.attrs[k] = v; }, appendChild(c: any) { n.children.push(c); return c; } };
        return n;
      },
      querySelector: () => null,
    };
    const root: any = { children: [] as any[], appendChild(c: any) { root.children.push(c); attached.push(c.attrs["data-three-visual"] ?? "?"); return c; }, replaceChildren(...cs: any[]) { root.children = cs; } };
    const visual = createThreeVisual({ doc, root, webgl: false, reducedMotion: true });
    expect(visual.marker).toBe("three-visual");
    expect(attached.length).toBe(1);
    const mounted = root.children[0];
    expect(mounted.attrs["data-three-visual"]).toBe("three-visual");
    expect(mounted.attrs["data-mode"]).toBe("fallback-2d");
    expect(mounted.attrs["aria-label"]).toContain("H2O");
    const handler = listeners["keydown"];
    expect(typeof handler).toBe("function");
    handler({ key: "ArrowRight", preventDefault() {} });
    expect(mounted.dataset.yawDeg).toBeDefined();

    // switching to the next molecule disposes the previous canvas/2D state
    visual.show("CH4");
    expect(detached).toContain("three-visual");

    // got it / clear disposes the active visual
    visual.gotIt();
    expect(detached.length).toBeGreaterThanOrEqual(2);
    expect(visual.active()).toBe(false);
  });
});
