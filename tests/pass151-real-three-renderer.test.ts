// pass 151: real-three-renderer — createThreeVisual must build a real three.js
// scene (WebGLRenderer + spheres per atom + cylinders per bond order) when
// webgl is available, and stay on a silent 2D fallback otherwise.
import { describe, expect, test } from "vitest";
// The shared tsconfig lists only vitest globals in "types", so the node built-ins
// are untyped here even though they exist at test time.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { fileURLToPath } from "node:url";
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { createThreeVisual } from "../src/ui/three-visual";

interface Counts {
  spheres: number;
  cylinders: number;
  renders: number;
  lights: number;
  webgl: boolean;
}

function makeFakeThree(counts: Counts) {
  const vec = () => ({
    x: 0, y: 0, z: 0,
    set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; return this; },
    subVectors(a: any, b: any) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; },
    addVectors(a: any, b: any) { this.x = a.x + b.x; this.y = a.y + b.y; this.z = a.z + b.z; return this; },
    multiplyScalar(s: number) { this.x *= s; this.y *= s; this.z *= s; return this; },
    length() { return Math.hypot(this.x, this.y, this.z); },
    normalize() { const l = this.length() || 1; return this.multiplyScalar(1 / l); },
    clone() { return Object.assign(vec(), this); },
    copy(o: any) { this.x = o.x; this.y = o.y; this.z = o.z; return this; },
    add(o: any) { this.x += o.x; this.y += o.y; this.z += o.z; return this; },
  });
  class Node {
    children: any[] = [];
    position: any = vec();
    quaternion: any = { copy: (_q: any) => undefined, setFromUnitVectors: (_a: any, _b: any) => undefined };
    add(c: any) { this.children.push(c); return this; }
    remove(c: any) { this.children = this.children.filter((n) => n !== c); return this; }
    traverse(fn: (o: any) => void) { fn(this); this.children.forEach((c) => c.traverse?.(fn)); }
  }
  class SphereGeometry { constructor(public r: number, public w: number, public h: number) { counts.spheres++; } dispose() {} }
  class CylinderGeometry { constructor(public a: number, public b: number, public len: number, public s: number) { counts.cylinders++; } dispose() {} }
  class MeshStandardMaterial { constructor(public opts: any) {} dispose() {} }
  class Mesh extends Node { constructor(public geometry: any, public material: any) { super(); } }
  class Scene extends Node {}
  class Group extends Node {}
  class PerspectiveCamera extends Node { lookAt() {} }
  class AmbientLight extends Node { constructor(public c: any, public i: any) { super(); counts.lights++; } }
  class DirectionalLight extends Node { constructor(public c: any, public i: any) { super(); counts.lights++; } }
  class Vector3 {
    x = 0; y = 0; z = 0;
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; return this; }
    subVectors(a: any, b: any) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; }
    addVectors(a: any, b: any) { this.x = a.x + b.x; this.y = a.y + b.y; this.z = a.z + b.z; return this; }
    multiplyScalar(s: number) { this.x *= s; this.y *= s; this.z *= s; return this; }
    length() { return Math.hypot(this.x, this.y, this.z); }
    normalize() { const l = this.length() || 1; return this.multiplyScalar(1 / l); }
    clone() { return new Vector3(this.x, this.y, this.z); }
    copy(o: any) { this.x = o.x; this.y = o.y; this.z = o.z; return this; }
    add(o: any) { this.x += o.x; this.y += o.y; this.z += o.z; return this; }
  }
  class Quaternion { copy() { return this; } setFromUnitVectors() { return this; } }
  class WebGLRenderer {
    canvas: any; context: any;
    constructor(opts: any) { this.canvas = opts.canvas; this.context = counts.webgl ? {} : null; }
    setSize() {}
    render() { counts.renders++; }
    getContext() { return this.context; }
    dispose() {}
  }
  return {
    WebGLRenderer, Scene, PerspectiveCamera, AmbientLight, DirectionalLight,
    SphereGeometry, CylinderGeometry, MeshStandardMaterial, Mesh, Group,
    Vector3, Quaternion,
  };
}

function makeDoc() {
  const make = (tag: string): any => {
    const n: any = {
      tagName: tag,
      attrs: {} as Record<string, string>,
      dataset: {} as Record<string, string>,
      children: [] as any[],
      setAttribute(k: string, v: string) { n.attrs[k] = v; if (k.startsWith("data-")) n.dataset[k.slice(5)] = v; },
      getAttribute(k: string) { return n.attrs[k]; },
      removeAttribute(k: string) { delete n.attrs[k]; },
      appendChild(c: any) { n.children.push(c); return c; },
      removeChild(c: any) { n.children = n.children.filter((x: any) => x !== c); return c; },
      addEventListener() {},
      removeEventListener() {},
      remove() { n.removed = true; },
    };
    return n;
  };
  return { createElement: (tag: string) => make(tag) };
}

function makeRoot() {
  const root: any = {
    children: [] as any[],
    appendChild(c: any) { root.children.push(c); return c; },
  };
  return root;
}

describe("pass151 real-three-renderer", () => {
  test("renders spheres per atom and sum(max(1,order)) bond cylinders with three", async () => {
    const counts: Counts = { spheres: 0, cylinders: 0, renders: 0, lights: 0, webgl: true };
    const root = makeRoot();
    root.__staveThreeModule = makeFakeThree(counts);
    const doc = makeDoc();
    const visual = createThreeVisual({ doc, root, webgl: true, reducedMotion: true });
    await visual.ready?.();

    // H2O mounted by default: 3 atoms, 2 single bonds.
    const host = root.children[0];
    expect(host.dataset.mode).toBe("threejs");
    expect(host.children.some((c: any) => c.tagName === "canvas")).toBe(true);
    expect(counts.spheres).toBe(3);
    expect(counts.cylinders).toBe(2);
    expect(counts.lights).toBeGreaterThanOrEqual(2);
    expect(counts.renders).toBeGreaterThan(0);

    // CO2: 3 atoms, two double bonds -> 4 parallel cylinders.
    counts.spheres = 0; counts.cylinders = 0;
    visual.show("CO2");
    await visual.ready?.();
    expect(counts.spheres).toBe(3);
    expect(counts.cylinders).toBe(4);
    visual.dispose?.();
  });

  test("falls back silently to 2D when WebGL is unavailable", async () => {
    const counts: Counts = { spheres: 0, cylinders: 0, renders: 0, lights: 0, webgl: false };
    const root = makeRoot();
    root.__staveThreeModule = makeFakeThree(counts);
    const visual = createThreeVisual({ doc: makeDoc(), root, webgl: true, reducedMotion: true });
    await visual.ready?.();
    const host = root.children[0];
    expect(host.dataset.mode).toBe("fallback-2d");
    expect(host.dataset.threeError).toBe("webgl");
    expect(host.children.some((c: any) => c.tagName === "canvas")).toBe(false);
    expect(counts.spheres).toBe(0);
  });

  test("webgl:false stays on the 2D fallback with no canvas", async () => {
    const root = makeRoot();
    const visual = createThreeVisual({ doc: makeDoc(), root, webgl: false, reducedMotion: true });
    await visual.ready?.();
    const host = root.children[0];
    expect(host.dataset.mode).toBe("fallback-2d");
    expect(host.children.length).toBe(0);
  });

  test("importing the module does not import three eagerly, and source has the marker", () => {
    // __dirname is untyped under this tsconfig; resolve from the test file URL instead.
    const src = readFileSync(
      fileURLToPath(new URL("../src/ui/three-visual.ts", import.meta.url)),
      "utf8",
    );
    expect(src).toContain("real-three-renderer");
    // only a dynamic import is allowed
    expect(src).not.toMatch(/^\s*import\s+.*\sfrom\s+["']three["']/m);
  });
});
