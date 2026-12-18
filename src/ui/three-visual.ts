// three-visual: minimal stub for Three.js visual with fallback 2D and accessibility.
// Marker required by priority.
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
}

/** Create the visual, attaching to root. */
export function createThreeVisual(opts: {
  doc: any;
  root: any;
  webgl: boolean;
  reducedMotion: boolean;
}): ThreeVisual {
  const { doc, root, webgl, reducedMotion } = opts;
  let currentEl: any = null;
  let view = { yawDeg: 0, pitchDeg: 0, zoom: 1 };
  let active = false;

  function mount(formula: string) {
    // dispose previous if any
    if (currentEl) {
      currentEl.remove();
      currentEl = null;
    }
    const mol = threeMolecule(formula) ?? threeMolecule("H2O")!;
    const alt = threeAlternative(mol);
    const el = doc.createElement("div");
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
      e.preventDefault?.();
    };
    el.addEventListener("keydown", handler);
    // ensure focusable
    el.setAttribute("tabindex", "0");
    root.appendChild(el);
    currentEl = el;
    active = true;
  }

  // initial mount with default H2O
  mount("H2O");

  return {
    marker: THREE_VISUAL_MARKER,
    show(formula: string) {
      mount(formula);
    },
    gotIt() {
      if (currentEl) {
        currentEl.remove();
        currentEl = null;
      }
      active = false;
    },
    active() {
      return active;
    },
  };
}
