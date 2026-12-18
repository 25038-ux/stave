// three-visual: real Three.js 3D molecule renderer (pass 151, marker
// `real-three-renderer`) with a silent 2D fallback and an accessible text
// alternative. `three` is imported lazily inside createThreeVisual so merely
// importing this module never resolves the three.js bundle.
// real-three-renderer
export const THREE_VISUAL_MARKER = "three-visual" as const;

type Vec3 = [number, number, number];
interface Atom { symbol: string; xyz: Vec3; }
interface Bond { from: number; to: number; order: number; }
export interface Molecule { atoms: Atom[]; bonds: Bond[]; }

/** Simple geometry data for a few molecules. */
export function threeMolecule(formula: string): Molecule | null {
  switch (formula) {
    case "H2O": {
      // O at origin, H atoms at 104.5° in xy plane, bond length 1.
      const angle = (104.5 * Math.PI) / 180;
      const r = 1;
      const h1: Vec3 = [r * Math.sin(angle / 2), r * Math.cos(angle / 2), 0];
      const h2: Vec3 = [-h1[0], h1[1], 0];
      const atoms: Atom[] = [
        { symbol: "H", xyz: h1 },
        { symbol: "O", xyz: [0, 0, 0] },
        { symbol: "H", xyz: h2 },
      ];
      const bonds: Bond[] = [
        { from: 0, to: 1, order: 1 },
        { from: 2, to: 1, order: 1 },
      ];
      return { atoms, bonds };
    }
    case "H3O+": {
      // Trigonal pyramidal: O at origin, three H at unit distance with ~107° H-O-H angle.
      const r = 1;
      // direction (1,0,0) for H1; H2 and H3 at cone half-angle theta with cos(theta)=cos(107°)
      const theta = (107 * Math.PI) / 180;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      const h1: Vec3 = [r, 0, 0];
      const h2: Vec3 = [r * c, r * s * Math.cos((2 * Math.PI) / 3), r * s * Math.sin((2 * Math.PI) / 3)];
      const h3: Vec3 = [r * c, r * s * Math.cos((4 * Math.PI) / 3), r * s * Math.sin((4 * Math.PI) / 3)];
      const atoms: Atom[] = [
        { symbol: "H", xyz: h1 },
        { symbol: "H", xyz: h2 },
        { symbol: "H", xyz: h3 },
        { symbol: "O", xyz: [0, 0, 0] },
      ];
      const bonds: Bond[] = [
        { from: 0, to: 3, order: 1 },
        { from: 1, to: 3, order: 1 },
        { from: 2, to: 3, order: 1 },
      ];
      return { atoms, bonds };
    }
    case "CH4": {
      // Tetrahedral geometry, C at origin, H at distance 1.
      const r = 1;
      const tetra = [
        [r, r, r],
        [-r, -r, r],
        [-r, r, -r],
        [r, -r, -r],
      ] as Vec3[];
      const atoms: Atom[] = tetra.map((v) => ({ symbol: "H", xyz: v }));
      atoms.push({ symbol: "C", xyz: [0, 0, 0] });
      const bonds: Bond[] = atoms
        .map((_, i) => i)
        .filter((i) => i !== atoms.length - 1)
        .map((i) => ({ from: i, to: atoms.length - 1, order: 1 }));
      return { atoms, bonds };
    }
    case "CO2": {
      const atoms: Atom[] = [
        { symbol: "O", xyz: [-1, 0, 0] },
        { symbol: "C", xyz: [0, 0, 0] },
        { symbol: "O", xyz: [1, 0, 0] },
      ];
      const bonds: Bond[] = [
        { from: 0, to: 1, order: 2 },
        { from: 1, to: 2, order: 2 },
      ];
      return { atoms, bonds };
    }
    default:
      return null;
  }
}

/** Simple text alternative for screen readers. */
export function threeAlternative(mol: Molecule): string {
  const formula = mol.atoms
    .map((a) => a.symbol)
    .reduce((acc, sym) => {
      const count = (acc[sym] || 0) + 1;
      acc[sym] = count;
      return acc;
    }, {} as Record<string, number>);
  const parts = Object.entries(formula)
    .map(([sym, cnt]) => (cnt > 1 ? `${sym}${cnt}` : sym))
    .join("");
  const atomCount = mol.atoms.length;
  const bondInfo = mol.bonds.length ? `${mol.bonds.length} bonds` : "";
  // Find a representative angle if possible (first three atoms).
  let angleInfo = "";
  if (mol.atoms.length >= 3) {
    const a = mol.atoms[0].xyz;
    const b = mol.atoms[1].xyz;
    const c = mol.atoms[2].xyz;
    const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]] as Vec3;
    const v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]] as Vec3;
    const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    const nu = Math.hypot(...u);
    const nv = Math.hypot(...v);
    const deg = (Math.acos(dot / (nu * nv)) * 180) / Math.PI;
    angleInfo = `${deg.toFixed(1)}° angle`;
  }
  return `${parts}: ${atomCount} atoms, ${bondInfo}. ${angleInfo}. Use Arrow keys to rotate.`;
}

/** Query prefers-reduced-motion. */
export function reducedMotionQuery(win: any) {
  return win.matchMedia("(prefers-reduced-motion: reduce)");
}

/** Request config for a molecule visual. */
export function threeRequest(formula: string, reducedMotion: boolean) {
  return {
    formula,
    autoRotate: !reducedMotion,
    view: { yawDeg: 0, pitchDeg: 0, zoom: 1 },
  };
}

/** Apply key to view state. */
export function applyThreeKey(view: any, key: string) {
  const step = 15; // degrees per arrow
  const zoomStep = 0.2;
  const newView = { ...view };
  switch (key) {
    case "ArrowRight":
      newView.yawDeg = (newView.yawDeg ?? 0) + step;
      break;
    case "ArrowLeft":
      newView.yawDeg = (newView.yawDeg ?? 0) - step;
      break;
    case "ArrowUp":
      newView.pitchDeg = (newView.pitchDeg ?? 0) - step;
      break;
    case "ArrowDown":
      newView.pitchDeg = (newView.pitchDeg ?? 0) + step;
      break;
    case "+":
    case "=":
      newView.zoom = (newView.zoom ?? 1) + zoomStep;
      break;
    case "-":
      newView.zoom = Math.max(0.1, (newView.zoom ?? 1) - zoomStep);
      break;
    case "r":
    case "R":
      newView.yawDeg = 0;
      newView.pitchDeg = 0;
      newView.zoom = 1;
      break;
    default:
      break;
  }
  return newView;
}

/** Visual controller returned by createThreeVisual. */
export interface ThreeVisual {
  marker: string;
  show: (formula: string) => void;
  gotIt: () => void;
  active: () => boolean;
  dispose?: () => void;
  /** Resolves once the lazy three.js upgrade attempt (if any) has settled. */
  ready?: () => Promise<void>;
}

/** Element colours for the rendered spheres (symbol -> hex). */
export const THREE_ELEMENT_COLORS: Record<string, string> = {
  O: "#e0483a",
  H: "#f4f1e8",
  C: "#4a4a4a",
  N: "#3b6fd4",
};

/** Display scale applied to the unit bond lengths in threeMolecule(). */
export const THREE_POSITION_SCALE = 1.5;

/** Create the visual, attaching to root. */
export function createThreeVisual(opts: {
  doc: any;
  root: any;
  webgl: boolean;
  reducedMotion: boolean;
}): ThreeVisual {
  const { doc, root, webgl, reducedMotion } = opts;
  let currentEl: any = null;
  let view: any = { yawDeg: 0, pitchDeg: 0, zoom: 1 };
  let active = false;
  // three.js handles (lazy, only created when webgl is available).
  let T: any = null;
  let renderer: any = null;
  let scene: any = null;
  let camera: any = null;
  let group: any = null;
  let raf = 0;
  let disposed = false;
  let pending: Promise<void> = Promise.resolve();
  let currentAlt = "";

  // Allow tests to inject a deterministic three module (real three.js is
  // resolved lazily with a dynamic import so importing this module alone
  // never pulls the three bundle).
  const injected: any = (root && root.__staveThreeModule) || (globalThis as any).__staveThreeModule || null;

  function stopLoop() {
    if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
    raf = 0;
  }

  function disposeScene() {
    if (group && T) {
      group.traverse?.((obj: any) => {
        if (obj && obj.geometry && typeof obj.geometry.dispose === "function") obj.geometry.dispose();
        if (obj && obj.material && typeof obj.material.dispose === "function") obj.material.dispose();
      });
      scene?.remove?.(group);
    }
    group = null;
  }

  function teardownRenderer() {
    stopLoop();
    disposeScene();
    try {
      renderer?.dispose?.();
    } catch {
      /* silent */
    }
    renderer = null;
    scene = null;
    camera = null;
  }

  function ensureRenderer() {
    if (renderer || !T) return renderer;
    const canvas = doc.createElement("canvas");
    canvas.width = 320;
    canvas.height = 240;
    renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setSize?.(320, 240);
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(45, 320 / 240, 0.1, 100);
    camera.position.z = 6;
    scene.add(new T.AmbientLight(0xffffff, 0.9));
    const dir = new T.DirectionalLight(0xffffff, 0.9);
    dir.position.set(2, 3, 4);
    scene.add(dir);
    currentEl.appendChild(canvas);
    currentEl.dataset.canvas = "threejs";
    return renderer;
  }

  function buildMolecule(mol: Molecule) {
    if (!ensureRenderer()) return;
    disposeScene();
    group = new T.Group();
    const atoms = mol.atoms;
    for (const atom of atoms) {
      const color = THREE_ELEMENT_COLORS[atom.symbol] ?? "#9aa0a6";
      const geometry = new T.SphereGeometry(0.32, 20, 16);
      const material = new T.MeshStandardMaterial({ color, roughness: 0.5 });
      const sphere = new T.Mesh(geometry, material);
      sphere.position.set(
        atom.xyz[0] * THREE_POSITION_SCALE,
        atom.xyz[1] * THREE_POSITION_SCALE,
        atom.xyz[2] * THREE_POSITION_SCALE,
      );
      group.add(sphere);
    }
    for (const bond of mol.bonds) {
      const a = atoms[bond.from]?.xyz ?? [0, 0, 0];
      const b = atoms[bond.to]?.xyz ?? [0, 0, 0];
      const p1 = new T.Vector3(a[0] * THREE_POSITION_SCALE, a[1] * THREE_POSITION_SCALE, a[2] * THREE_POSITION_SCALE);
      const p2 = new T.Vector3(b[0] * THREE_POSITION_SCALE, b[1] * THREE_POSITION_SCALE, b[2] * THREE_POSITION_SCALE);
      const dir = new T.Vector3().subVectors(p2, p1);
      const len = dir.length() || 1;
      const mid = new T.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
      const quat = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.clone().normalize());
      const order = Math.max(1, Math.min(3, bond.order || 1));
      // `order` parallel cylinders: double bonds render as two rails.
      const offsets = order === 1 ? [0] : order === 2 ? [-0.12, 0.12] : [-0.18, 0, 0.18];
      for (const off of offsets) {
        const geometry = new T.CylinderGeometry(0.07, 0.07, len, 12);
        const material = new T.MeshStandardMaterial({ color: "#b9c0c8", roughness: 0.6 });
        const cylinder = new T.Mesh(geometry, material);
        cylinder.position.copy(mid);
        cylinder.quaternion.copy(quat);
        if (off !== 0) {
          // Offset the parallel rail perpendicular to the bond direction.
          const perp = new T.Vector3(-dir.y, dir.x, dir.z * 0.5).normalize().multiplyScalar(off);
          cylinder.position.add(perp);
        }
        group.add(cylinder);
      }
    }
    scene.add(group);
    renderFrame();
  }

  function renderFrame() {
    if (!renderer || !scene || !camera) return;
    const yaw = ((view.yawDeg ?? 0) * Math.PI) / 180;
    const pitch = ((view.pitchDeg ?? 0) * Math.PI) / 180;
    camera.position.set(Math.sin(yaw) * 6, Math.sin(pitch) * 6, Math.cos(yaw) * 6);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  }

  function loop() {
    if (disposed) return;
    renderFrame();
    if (!reducedMotion && typeof requestAnimationFrame === "function") {
      raf = requestAnimationFrame(loop);
    }
  }

  function fallback(el: any, reason: string) {
    el.dataset.mode = "fallback-2d";
    el.dataset.threeError = reason;
    teardownRenderer();
    // keep the 2D fallback free of any WebGL canvas: remove it from the host
    if (el.children && el.children.slice) {
      for (const child of el.children.slice()) {
        if (child && String(child.tagName || "").toLowerCase() === "canvas") el.removeChild?.(child);
      }
    }
  }

  function decorate(el: any, formula: string) {
    const mol = threeMolecule(formula) ?? threeMolecule("H2O")!;
    const alt = threeAlternative(mol);
    currentAlt = alt;
    el.setAttribute("data-three-visual", THREE_VISUAL_MARKER);
    el.setAttribute("data-mode", webgl ? "threejs" : "fallback-2d");
    el.setAttribute("aria-label", alt);
    // dataset for view
    el.dataset.yawDeg = String(view.yawDeg);
    el.dataset.zoom = String(view.zoom);
    // key handling
    const handler = (e: any) => {
      view = applyThreeKey(view, e.key);
      el.dataset.yawDeg = String(view.yawDeg);
      el.dataset.zoom = String(view.zoom);
      if (renderer) renderFrame();
      e.preventDefault?.();
    };
    el.addEventListener("keydown", handler);
    // ensure focusable
    el.setAttribute("tabindex", "0");
    return mol;
  }

  function upgrade(molGetter: () => Molecule) {
    if (!webgl || !root || typeof root.appendChild !== "function") return;
    const offline = typeof (globalThis as any).navigator !== "undefined" && (globalThis as any).navigator.onLine === false;
    if (!injected && offline) return;
    pending = (injected
      ? Promise.resolve(injected)
      : (import("three") as Promise<any>)
    )
      .then((mod) => {
        if (disposed || !currentEl) return;
        T = mod;
        try {
          const rendererModule = ensureRenderer();
          if (!rendererModule) return;
          // WebGL unavailable in this environment: stay on the 2D fallback.
          if (typeof rendererModule.getContext === "function") {
            let ctx: any = null;
            try {
              ctx = rendererModule.getContext();
            } catch {
              ctx = null;
            }
            if (!ctx) {
              fallback(currentEl, "webgl");
              return;
            }
          }
          currentEl.dataset.mode = "threejs";
          currentEl.removeAttribute("data-three-error");
          currentEl.setAttribute("aria-label", currentAlt || threeAlternative(molGetter()));
          buildMolecule(molGetter());
          loop();
        } catch {
          if (currentEl) fallback(currentEl, "webgl");
        }
      })
      .catch(() => {
        if (currentEl) fallback(currentEl, "import");
      });
  }

  function mount(formula: string) {
    // dispose previous if any
    teardownRenderer();
    if (currentEl) {
      currentEl.remove();
      currentEl = null;
    }
    const el = doc.createElement("div");
    const mol = decorate(el, formula);
    root.appendChild(el);
    currentEl = el;
    active = true;
    if (webgl) upgrade(() => mol);
  }

  // initial mount with default H2O
  mount("H2O");

  return {
    marker: THREE_VISUAL_MARKER,
    show(formula: string) {
      mount(formula);
    },
    gotIt() {
      disposed = true;
      teardownRenderer();
      if (currentEl) {
        currentEl.remove();
        currentEl = null;
      }
      active = false;
    },
    active() {
      return active;
    },
    dispose() {
      disposed = true;
      teardownRenderer();
    },
    ready() {
      return pending.then(() => undefined);
    },
  };
}
