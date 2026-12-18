import { elementNameFor } from "../core/elements";

/**
 * Pass 295: a real rotatable molecular model for the Chemistry view.
 *
 * The reaction studio already counted atoms and drew a composition map, but
 * explicitly drew no bonds and no geometry ("Squares mark atoms; no bonds are
 * drawn"). A learner who heard "2H2 + O2 -> 2H2O" still had no molecule to
 * turn over. This module is that molecule: a ball-and-stick model projected
 * from real 3D coordinates with perspective, depth sorting and occlusion,
 * rendered on a <canvas> on demand (no animation loop, so no idle CPU and no
 * motion when the learner asked for none).
 *
 * Honesty rules (science-motion skill): a formula alone cannot resolve
 * connectivity, so only three known structures are modelled - H2, O2 and
 * bent H2O, with their measured bond lengths and the H-O-H angle. Any other
 * species gets an explicit refusal, never an invented shape. Atom centres
 * come from those constants; the centroid is subtracted so rotation is
 * about the molecule, not a corner of it.
 *
 * The projection is CPU arithmetic, not WebGL: it runs identically in
 * headless Chromium, needs no GPU and no dependency beyond the canvas API,
 * and can be unit-tested pixel-free. Depths, radii and bond offsets all
 * scale through the same perspective divide, so a nearer atom is drawn
 * bigger and covers what is behind it (painter's order, far to near).
 */

export type Vec3 = [number, number, number];

export type MoleculeAtomSpec = {
  symbol: string;
  /** 1-based position in the molecule, in written order. */
  position: number;
  xyz: Vec3;
};

export type MoleculeBondSpec = { a: number; b: number; order: 1 | 2; lengthAngstrom: number };

export type MoleculeModel = {
  formula: string;
  /** Display label with subscripts, e.g. "H₂O". */
  display: string;
  commonName: string;
  shape: string;
  /** Present only where the angle is part of the known structure. */
  bondAngleDeg: number | null;
  atoms: MoleculeAtomSpec[];
  bonds: MoleculeBondSpec[];
  /** One sentence a screen-reader user hears on selection. */
  speech: string;
};

export type MoleculeView = { yawDeg: number; pitchDeg: number; zoom: number; selected: number };

export const MOLECULE_VIEW_LIMITS = {
  minZoom: 0.55,
  maxZoom: 2.75,
  /** Pitch stops short of the poles so "up" on the keyboard never flips. */
  maxPitchDeg: 85,
  keyboardStepDeg: 6,
  fineStepDeg: 1,
} as const;

export const DEFAULT_MOLECULE_VIEW: MoleculeView = { yawDeg: -18, pitchDeg: 12, zoom: 1, selected: 0 };

function centred(atoms: MoleculeAtomSpec[]): MoleculeAtomSpec[] {
  const c: Vec3 = [0, 0, 0];
  for (const atom of atoms) {
    c[0] += atom.xyz[0];
    c[1] += atom.xyz[1];
    c[2] += atom.xyz[2];
  }
  const n = Math.max(1, atoms.length);
  return atoms.map((atom) => ({
    ...atom,
    xyz: [atom.xyz[0] - c[0] / n, atom.xyz[1] - c[1] / n, atom.xyz[2] - c[2] / n] as Vec3,
  }));
}

function bondBetween(atoms: readonly MoleculeAtomSpec[], a: number, b: number, order: 1 | 2): MoleculeBondSpec {
  const pa = atoms[a - 1]!.xyz;
  const pb = atoms[b - 1]!.xyz;
  const length = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
  return { a, b, order, lengthAngstrom: Math.round(length * 1000) / 1000 };
}

/**
 * The three known structures. Bond lengths are the measured gas-phase values
 * (H-H 0.74 A, O=O 1.21 A, O-H 0.958 A) and water's H-O-H angle is 104.5
 * degrees, which is what makes it bent rather than linear. Coordinates are
 * placed symmetric about the y axis, oxygen up for water.
 */
export function moleculeForFormula(formula: string): MoleculeModel | null {
  const key = formula.trim().toUpperCase();
  if (key === "H2") {
    const atoms = centred([
      { symbol: "H", position: 1, xyz: [-0.37, 0, 0] },
      { symbol: "H", position: 2, xyz: [0.37, 0, 0] },
    ]);
    const bonds = [bondBetween(atoms, 1, 2, 1)];
    return {
      formula: "H2", display: "H₂", commonName: "hydrogen gas", shape: "linear",
      bondAngleDeg: null, atoms, bonds,
      speech: "Hydrogen gas, H2. Linear molecule: two hydrogen atoms joined by one bond, 0.74 angstroms long, one atom at each end. Use the arrow keys to rotate, plus and minus to zoom, brackets or a tap on an atom to inspect it.",
    };
  }
  if (key === "O2") {
    const atoms = centred([
      { symbol: "O", position: 1, xyz: [-0.605, 0, 0] },
      { symbol: "O", position: 2, xyz: [0.605, 0, 0] },
    ]);
    const bonds = [bondBetween(atoms, 1, 2, 2)];
    return {
      formula: "O2", display: "O₂", commonName: "oxygen gas", shape: "linear",
      bondAngleDeg: null, atoms, bonds,
      speech: "Oxygen gas, O2. Linear molecule: two oxygen atoms joined by a double bond, 1.21 angstroms long, drawn as two parallel sticks. Use the arrow keys to rotate, plus and minus to zoom, brackets or a tap on an atom to inspect it.",
    };
  }
  if (key === "H2O") {
    const half = (104.5 / 2) * (Math.PI / 180);
    const r = 0.958;
    const atoms = centred([
      { symbol: "H", position: 1, xyz: [-r * Math.sin(half), -r * Math.cos(half), 0] },
      { symbol: "H", position: 2, xyz: [r * Math.sin(half), -r * Math.cos(half), 0] },
      { symbol: "O", position: 3, xyz: [0, 0, 0] },
    ]);
    const bonds = [bondBetween(atoms, 3, 1, 1), bondBetween(atoms, 3, 2, 1)];
    return {
      formula: "H2O", display: "H₂O", commonName: "water", shape: "bent",
      bondAngleDeg: 104.5, atoms, bonds,
      speech: "Water, H2O. Bent molecule: one oxygen atom with two hydrogen atoms below it, the H-O-H angle is 104.5 degrees and each O-H bond is 0.958 angstroms. The bend is why water is polar. Use the arrow keys to rotate it, plus and minus to zoom, brackets or a tap on an atom to inspect it.",
    };
  }
  return null;
}

/** Refusal for a species with no known structure in this viewer. */
export function moleculeRefusal(formula: string): string {
  return `No 3D model for ${formula}: a formula alone cannot settle its bonds, so STAVE only models known structures - H2, O2 and bent H2O. The atom map still shows its composition.`;
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MOLECULE_VIEW_LIMITS.maxZoom, Math.max(MOLECULE_VIEW_LIMITS.minZoom, zoom));
}

export function resetView(view: MoleculeView = DEFAULT_MOLECULE_VIEW): MoleculeView {
  return { ...view, yawDeg: DEFAULT_MOLECULE_VIEW.yawDeg, pitchDeg: DEFAULT_MOLECULE_VIEW.pitchDeg, zoom: 1 };
}

/** One keyboard step on the stage. Unknown keys return the view unchanged. */
export function stepMoleculeView(
  view: MoleculeView,
  key: string,
  opts: { fine?: boolean; atomCount?: number } = {},
): MoleculeView {
  const step = opts.fine ? MOLECULE_VIEW_LIMITS.fineStepDeg : MOLECULE_VIEW_LIMITS.keyboardStepDeg;
  const pitchMax = MOLECULE_VIEW_LIMITS.maxPitchDeg;
  switch (key) {
    case "ArrowLeft": return { ...view, yawDeg: view.yawDeg - step };
    case "ArrowRight": return { ...view, yawDeg: view.yawDeg + step };
    case "ArrowUp": return { ...view, pitchDeg: Math.min(pitchMax, view.pitchDeg + step) };
    case "ArrowDown": return { ...view, pitchDeg: Math.max(-pitchMax, view.pitchDeg - step) };
    case "+": case "=": return { ...view, zoom: clampZoom(view.zoom * 1.12) };
    case "-": case "_": return { ...view, zoom: clampZoom(view.zoom / 1.12) };
    case "0": case "r": case "R": return resetView(view);
    case "[": case ",": {
      const n = Math.max(1, opts.atomCount ?? 1);
      return { ...view, selected: ((view.selected - 1 + n) % n) };
    }
    case "]": case ".": {
      const n = Math.max(1, opts.atomCount ?? 1);
      return { ...view, selected: (view.selected + 1) % n };
    }
    default: return view;
  }
}

export type ProjectedAtom = {
  position: number; symbol: string; name: string;
  x: number; y: number; radius: number; depth: number; selected: boolean;
  /** "front", "centre" or "back" relative to the other atoms. */
  facing: "front" | "centre" | "back";
};

export type ProjectedBond = { a: ProjectedAtom; b: ProjectedAtom; order: 1 | 2; width: number; depth: number };

const ATOM_RADIUS_ANGSTROM: Readonly<Record<string, number>> = { H: 0.32, O: 0.48 };

function rotatePoint([x, y, z]: Vec3, yawRad: number, pitchRad: number): Vec3 {
  const cy = Math.cos(yawRad), sy = Math.sin(yawRad);
  const cp = Math.cos(pitchRad), sp = Math.sin(pitchRad);
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;
  const y1 = y * cp - z1 * sp;
  const z2 = y * sp + z1 * cp;
  return [x1, y1, z2];
}

/**
 * Perspective projection of one model. Same yaw/pitch/zoom always yields the
 * same pixels, so rotation is provable without a screenshot: a quarter turn
 * swaps screen x for depth, and zoom multiplies every radius.
 */
export function projectMolecule(
  model: MoleculeModel,
  view: MoleculeView,
  width: number,
  height: number,
): { atoms: ProjectedAtom[]; bonds: ProjectedBond[]; drawOrder: ProjectedAtom[] } {
  const yaw = (view.yawDeg * Math.PI) / 180;
  const pitch = (view.pitchDeg * Math.PI) / 180;
  const zoom = clampZoom(view.zoom);
  const camera = 5.2 / zoom;
  const focal = Math.min(width, height) * 2.4;
  const rotated = model.atoms.map((atom) => rotatePoint(atom.xyz, yaw, pitch));
  const depths = rotated.map((p) => p[2]);
  const maxDepth = Math.max(...depths);
  const minDepth = Math.min(...depths);
  const atoms: ProjectedAtom[] = model.atoms.map((atom, i) => {
    const [x, y, z] = rotated[i]!;
    const scale = focal / Math.max(0.6, camera - z);
    const symbolRadius = ATOM_RADIUS_ANGSTROM[atom.symbol] ?? 0.4;
    const facing = z === maxDepth && maxDepth !== minDepth ? "front" : z === minDepth && maxDepth !== minDepth ? "back" : "centre";
    return {
      position: atom.position,
      symbol: atom.symbol,
      name: elementNameFor(atom.symbol) ?? atom.symbol,
      x: width / 2 + x * scale,
      y: height / 2 - y * scale,
      radius: Math.max(6, symbolRadius * scale),
      depth: z,
      selected: i === view.selected,
      facing,
    };
  });
  const byPosition = new Map(atoms.map((atom) => [atom.position, atom]));
  const bonds: ProjectedBond[] = model.bonds.map((bond) => {
    const a = byPosition.get(bond.a)!;
    const b = byPosition.get(bond.b)!;
    const scale = focal / Math.max(0.6, camera - (a.depth + b.depth) / 2);
    return { a, b, order: bond.order, width: Math.max(2, 0.1 * scale), depth: (a.depth + b.depth) / 2 };
  });
  // Painter's order: far (small depth) first so nearer atoms cover bonds
  // and atoms behind them - real occlusion, not a flat diagram.
  const drawOrder = [...atoms].sort((p, q) => p.depth - q.depth);
  return { atoms, bonds, drawOrder };
}

/** Spoken name for one atom in its current orientation. */
export function moleculeAtomSpeech(model: MoleculeModel, view: MoleculeView, projected: ProjectedAtom): string {
  const atomIndex = model.atoms.findIndex((atom) => atom.position === projected.position);
  const bonds = model.bonds.filter((bond) => bond.a === projected.position || bond.b === projected.position);
  const partner = bonds.map((bond) => {
    const other = model.atoms.find((entry) => entry.position === (bond.a === projected.position ? bond.b : bond.a));
    return `${bond.order === 2 ? "double" : "single"} bond to ${other ? (elementNameFor(other.symbol) ?? other.symbol) : "an atom"}`;
  });
  const facing = projected.facing === "front" ? "at the front, nearest you" : projected.facing === "back" ? "at the back, farthest from you" : "in the middle depth";
  return `Atom ${atomIndex + 1} of ${model.atoms.length}: ${projected.name} (${projected.symbol}), ${facing}${partner.length ? `, ${partner.join(", ")}` : ""}.`;
}


/**
 * Index (in model order) of the front-most atom whose projected disc, plus a
 * small touch slop, contains the point - or null for a background tap.
 * Front-most (greatest depth) wins overlaps, matching what the painter
 * actually drew on top, so a tap picks the atom the learner can see.
 */
export function pickMoleculeAtom(
  atoms: readonly ProjectedAtom[],
  x: number,
  y: number,
  slopPx = 8,
): number | null {
  let bestIndex: number | null = null;
  let bestDepth = -Infinity;
  atoms.forEach((atom, index) => {
    const distance = Math.hypot(atom.x - x, atom.y - y);
    if (distance <= atom.radius + slopPx && atom.depth > bestDepth) {
      bestIndex = index;
      bestDepth = atom.depth;
    }
  });
  return bestIndex;
}

export type MoleculeSpeciesRef = { nodeId: string; formula: string; label: string; phrase: string };

export type MoleculeViewer = {
  setSpeciesList(list: readonly MoleculeSpeciesRef[]): void;
  selectNode(nodeId: string, opts?: { announce?: boolean }): boolean;
  selectFormula(formula: string, opts?: { announce?: boolean }): boolean;
  rotate(direction: "left" | "right" | "up" | "down"): boolean;
  zoom(direction: "in" | "out"): boolean;
  reset(): boolean;
  stepAtom(delta: 1 | -1): boolean;
  describeCurrent(formula?: string): boolean;
  describeSelectedAtom(): boolean;
  getView(): MoleculeView;
  getModel(): MoleculeModel | null;
  getSelectedNodeId(): string | null;
  draw(): void;
  destroy(): void;
};

type CanvasLike = {
  width: number; height: number;
  getContext(kind: "2d"): CanvasRenderingContext2D | null;
  addEventListener(type: string, listener: (event: never) => void): void;
  removeEventListener(type: string, listener: (event: never) => void): void;
  setPointerCapture?(id: number): void;
  getBoundingClientRect?(): { left: number; top: number; width: number; height: number };
  dataset: DOMStringMap;
  tabIndex: number;
};

const ATOM_FILL: Readonly<Record<string, string>> = { H: "#f4f1e8", O: "#e0483a" };
const ATOM_TEXT: Readonly<Record<string, string>> = { H: "#26212e", O: "#ffffff" };

/**
 * Pass 351 `wire-three-molecule`: the Three.js 3D molecule visual
 * (./three-visual) is mounted lazily inside #molecule-stage next to the 2D
 * canvas. When WebGL is unavailable (or the module throws) the existing
 * canvas plus the visible text alternative from threeAlternative() stay in
 * place, so speech and text always agree.
 */
export type ThreeVisualLike = {
  marker: string;
  show(formula: string): void;
  gotIt(): void;
  active(): boolean;
  dispose?: () => void;
};

export type ThreeVisualModuleLike = {
  // The real ./three-visual module accepts a narrower Host surface, so the
  // loader contract stays structural: any opts object the module tolerates
  // is assignable here without a cast at the main.ts call site.
  createThreeVisual(opts: {
    doc: Document;
    root: any;
    webgl: boolean;
    reducedMotion: boolean;
  }): ThreeVisualLike;
  threeMolecule(formula: string): unknown;
  threeAlternative(mol: never): string;
  applyThreeKey(view: any, key: string): any;
};

const THREE_ALT_ID = "three-molecule-alt";

/**
 * Binds a model to the #molecule-stage elements. Rendering is on demand:
 * drag, wheel, keys and buttons redraw once per change; there is no loop to
 * pause, and an IntersectionObserver only defers a draw while off-screen.
 */
export function createMoleculeViewer(opts: {
  stage: HTMLElement;
  canvas: CanvasLike;
  labelEl: HTMLElement;
  shapeEl: HTMLElement;
  statusEl: HTMLElement;
  speciesEl: HTMLElement;
  zoomInEl: HTMLButtonElement;
  zoomOutEl: HTMLButtonElement;
  resetEl: HTMLButtonElement;
  onAnnounce(text: string): void;
  /** Pass 351 wire-three-molecule: lazy loader for the Three.js visual. */
  loadThree?: () => Promise<ThreeVisualModuleLike>;
}): MoleculeViewer {
  const { canvas, labelEl, shapeEl, statusEl, speciesEl } = opts;
  let list: MoleculeSpeciesRef[] = [];
  let selectedNode: string | null = null;
  let model: MoleculeModel | null = null;
  let view: MoleculeView = { ...DEFAULT_MOLECULE_VIEW };
  let visible = true;
  type PointerGesture = { x: number; y: number; startX: number; startY: number; startView: MoleculeView; travelPx: number; pinched: boolean };
  const pointers = new Map<number, PointerGesture>();
  let pinchDistance = 0;
  let wheelZoomTimer: ReturnType<typeof setTimeout> | null = null;
  // Pass 351 wire-three-molecule: lazy Three.js visual state.
  let threeMod: ThreeVisualModuleLike | null = null;
  let threeVisual: ThreeVisualLike | null = null;
  let threeHost: HTMLElement | null = null;
  let threeAlt: HTMLElement | null = null;
  let threeView = { yawDeg: 0, pitchDeg: 0, zoom: 1 };
  let threeLoading = false;
  let threeDisposed = false;

  function currentRef(): MoleculeSpeciesRef | null {
    return list.find((entry) => entry.nodeId === selectedNode) ?? null;
  }

  function announceAtom(): void {
    if (!model) return;
    const width = canvas.width || 640;
    const height = canvas.height || 400;
    const projected = projectMolecule(model, view, width, height).atoms[view.selected];
    if (projected) opts.onAnnounce(moleculeAtomSpeech(model, view, projected));
  }

  function syncLabels(): void {
    const ref = currentRef();
    for (const child of Array.from(speciesEl.children)) {
      const button = child as HTMLButtonElement;
      const isCurrent = button.dataset.moleculeNode === selectedNode;
      button.setAttribute("aria-pressed", String(isCurrent));
      if (isCurrent) button.dataset.current = "true"; else delete button.dataset.current;
    }
    if (!model) {
      labelEl.textContent = ref ? `${ref.label} - no 3D model` : "No molecule selected";
      shapeEl.textContent = ref ? moleculeRefusal(ref.formula) : "Load the chemistry example (2H2 + O2 -> 2H2O) or pick a species to see its molecule.";
      opts.zoomInEl.disabled = true;
      opts.zoomOutEl.disabled = true;
      opts.resetEl.disabled = true;
    } else {
      const refText = ref ? `${ref.phrase}: ` : "";
      labelEl.textContent = `${model.display} - ${model.commonName}`;
      shapeEl.textContent = `${refText}${model.speech}`;
      opts.zoomInEl.disabled = false;
      opts.zoomOutEl.disabled = false;
      opts.resetEl.disabled = false;
      if (model.bondAngleDeg !== null) shapeEl.dataset.bondAngle = String(model.bondAngleDeg);
      else delete shapeEl.dataset.bondAngle;
    }
    canvas.dataset.species = model?.formula ?? ref?.formula ?? "";
    canvas.dataset.yaw = String(Math.round(view.yawDeg));
    canvas.dataset.pitch = String(Math.round(view.pitchDeg));
    canvas.dataset.zoom = String(Math.round(view.zoom * 100) / 100);
    canvas.dataset.selectedAtom = model ? String(model.atoms[view.selected]?.position ?? "") : "";
    canvas.dataset.atoms = model ? String(model.atoms.length) : "0";
    canvas.dataset.bonds = model ? String(model.bonds.length) : "0";
    statusEl.dataset.orientation = model
      ? `yaw ${Math.round(view.yawDeg)} degrees, pitch ${Math.round(view.pitchDeg)} degrees, zoom ${Math.round(view.zoom * 100)} percent`
      : "";
  }

  function draw(): void {
    // Off-screen only defers painting. Labels, species/pressed state,
    // zoom-button disabled state and orientation datasets are the text
    // alternative to the canvas, so they must stay current even while
    // the stage is below the fold (observable at 320px: species labels
    // were stale "No molecule selected" until the stage scrolled in).
    if (!visible) { syncLabels(); return; }
    // Headless/stub DOMs (unit tests) may have no canvas implementation at
    // all; degrade to labels + datasets instead of throwing at boot, so the
    // prose description of the molecule still appears.
    const ctx = typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
    if (!ctx) { syncLabels(); return; }
    const width = canvas.width || 640;
    const height = canvas.height || 400;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#100d18";
    ctx.fillRect(0, 0, width, height);
    if (!model) {
      ctx.fillStyle = "#cfc8e8";
      ctx.font = "600 20px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(currentRef() ? "No 3D model for this species" : "No molecule yet", width / 2, height / 2 - 8);
      ctx.font = "400 15px system-ui, sans-serif";
      ctx.fillStyle = "#a79fc4";
      ctx.fillText("Known structures: H2, O2 and bent H2O", width / 2, height / 2 + 24);
      syncLabels();
      return;
    }
    const projected = projectMolecule(model, view, width, height);
    // Bonds first, far to near, so atoms occlude the sticks behind them.
    const bonds = [...projected.bonds].sort((p, q) => p.depth - q.depth);
    for (const bond of bonds) {
      const fade = 0.55 + 0.45 * Math.min(1, Math.max(0, (bond.depth + 1.2) / 2.4));
      ctx.strokeStyle = `rgba(226,218,248,${fade.toFixed(2)})`;
      ctx.lineCap = "round";
      if (bond.order === 2) {
        const dx = bond.b.x - bond.a.x;
        const dy = bond.b.y - bond.a.y;
        const len = Math.hypot(dx, dy) || 1;
        const ox = (-dy / len) * bond.width * 0.85;
        const oy = (dx / len) * bond.width * 0.85;
        ctx.lineWidth = Math.max(2, bond.width * 0.55);
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(bond.a.x + ox * s, bond.a.y + oy * s);
          ctx.lineTo(bond.b.x + ox * s, bond.b.y + oy * s);
          ctx.stroke();
        }
      } else {
        ctx.lineWidth = bond.width;
        ctx.beginPath();
        ctx.moveTo(bond.a.x, bond.a.y);
        ctx.lineTo(bond.b.x, bond.b.y);
        ctx.stroke();
      }
    }
    for (const atom of projected.drawOrder) {
      const fill = ATOM_FILL[atom.symbol] ?? "#cfc8e8";
      const radius = atom.radius;
      ctx.beginPath();
      ctx.arc(atom.x, atom.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      // Lit from upper-left: a small offset highlight sells the sphere
      // without a gradient dependency or a WebGL shader.
      ctx.beginPath();
      ctx.arc(atom.x - radius * 0.35, atom.y - radius * 0.35, radius * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = atom.symbol === "H" ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.45)";
      ctx.fill();
      if (atom.selected) {
        ctx.beginPath();
        ctx.arc(atom.x, atom.y, radius + 5, 0, Math.PI * 2);
        ctx.strokeStyle = "#ffd166";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(atom.x, atom.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(10,8,18,0.55)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = ATOM_TEXT[atom.symbol] ?? "#171321";
      ctx.font = `700 ${Math.max(11, Math.round(radius * 0.85))}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(atom.symbol, atom.x, atom.y + 1);
      ctx.textBaseline = "alphabetic";
    }
    syncLabels();
  }

  // Pass 351 wire-three-molecule -------------------------------------------------
  function threeDoc(): Document | null {
    const direct = typeof document !== "undefined" ? document : null;
    const owner = (opts.stage as { ownerDocument?: Document } | null)?.ownerDocument ?? null;
    return (owner ?? direct) as Document | null;
  }

  function ensureThreeHost(doc: Document): HTMLElement | null {
    if (threeHost) return threeHost;
    const make = (doc as { createElement?: (tag: string) => HTMLElement }).createElement;
    if (typeof make !== "function") return null;
    const host = make.call(doc, "div");
    host.id = "three-molecule-host";
    host.className = "three-molecule-host";
    host.setAttribute("data-three-visual", "wire-three-molecule");
    host.setAttribute("tabindex", "0");
    host.setAttribute("role", "img");
    if (typeof host.addEventListener === "function") {
      host.addEventListener("keydown", onThreeKey as never);
    }
    opts.stage.appendChild(host);
    threeHost = host;
    return host;
  }

  function showThreeAlt(doc: Document, text: string): void {
    if (!threeAlt) {
      const make = (doc as { createElement?: (tag: string) => HTMLElement }).createElement;
      if (typeof make !== "function") return;
      const el = make.call(doc, "p");
      el.id = THREE_ALT_ID;
      el.className = "three-molecule-alt";
      el.hidden = true;
      // Pass 351 wire-three-molecule: some test doubles / constrained hosts
      // expose only the bare stage surface, so attach defensively and prefer
      // the host container when it can take the text node.
      const attach = (node: unknown): void => {
        const parent = (threeHost && typeof threeHost.appendChild === "function"
          ? threeHost
          : opts.stage) as { appendChild?: (child: never) => void; append?: (child: never) => void } | null;
        if (!parent) return;
        if (typeof parent.appendChild === "function") parent.appendChild(node as never);
        else if (typeof parent.append === "function") parent.append(node as never);
      };
      attach(el);
      threeAlt = el;
    }
    threeAlt.hidden = false;
    threeAlt.textContent = text;
    threeHost?.setAttribute("aria-describedby", THREE_ALT_ID);
    threeHost?.setAttribute("aria-label", text);
  }

  function onThreeKey(event: KeyboardEvent): void {
    if (!threeMod || !threeHost) return;
    const key = event.key;
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "+", "=", "-", "r", "R"].includes(key)) return;
    threeView = threeMod.applyThreeKey(threeView, key);
    threeHost.dataset.yawDeg = String(threeView.yawDeg);
    threeHost.dataset.pitchDeg = String(threeView.pitchDeg);
    threeHost.dataset.zoom = String(threeView.zoom);
    event.preventDefault?.();
  }

  function disposeThree(): void {
    try {
      threeVisual?.dispose?.();
      if (threeVisual && !threeVisual.dispose) threeVisual.gotIt();
    } catch { /* a broken visual must never break the text path */ }
    threeVisual = null;
    if (threeHost) threeHost.hidden = true;
  }

  function syncThree(): void {
    const formula = model?.formula ?? null;
    const doc = threeDoc();
    if (!doc || !opts.loadThree) {
      // No lazy loader available: keep the canvas and describe the species
      // in text, which is the documented fallback when WebGL is missing.
      if (formula) {
        const text = `${model?.display ?? formula}: ${model?.shape ?? ""}`.trim();
        if (doc && typeof doc.createElement === "function") showThreeAlt(doc, text);
      } else {
        disposeThree();
        if (threeAlt) threeAlt.hidden = true;
      }
      return;
    }
    if (!formula) {
      disposeThree();
      if (threeAlt) threeAlt.hidden = true;
      return;
    }
    if (threeMod && threeVisual) {
      threeHost?.removeAttribute("data-three-fallback");
      threeVisual.show(formula);
      const mol = threeMod.threeMolecule(formula);
      if (mol) {
        const alt = threeMod.threeAlternative(mol as never);
        if (threeAlt) threeAlt.textContent = alt;
        threeHost?.setAttribute("aria-label", alt);
        threeHost?.setAttribute("aria-describedby", THREE_ALT_ID);
      }
      return;
    }
    if (threeLoading || threeDisposed) return;
    threeLoading = true;
    const reducedMotion = Boolean(
      typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
    opts
      .loadThree()
      .then((mod) => {
        threeLoading = false;
        if (threeDisposed || !model) return;
        threeMod = mod;
        const host = ensureThreeHost(doc);
        if (!host) return;
        try {
          threeVisual = mod.createThreeVisual({ doc, root: host, webgl: true, reducedMotion });
          const current = model?.formula;
          if (current) threeVisual.show(current);
          const mol = current ? mod.threeMolecule(current) : null;
          const alt = mol
            ? mod.threeAlternative(mol as never)
            : `${model?.display ?? ""}: ${model?.shape ?? ""}`;
          showThreeAlt(doc, alt);
          host.dataset.mount = "three";
        } catch {
          // WebGL unavailable: keep the 2D canvas, expose the text alternative.
          threeVisual = null;
          const mol = current_mol();
          showThreeAlt(doc, mol ? mod.threeAlternative(mol as never) : "3D view unavailable.");
          host.dataset.mount = "fallback";
          host.setAttribute("data-three-fallback", "true");
        }
      })
      .catch(() => {
        threeLoading = false;
        const mol = current_mol();
        showThreeAlt(doc, mol ? fallbackAlternative(mol) : "3D view unavailable.");
        threeHost?.setAttribute("data-three-fallback", "true");
      });
  }

  function current_mol(): never | null {
    const formula = model?.formula;
    if (!formula) return null;
    try {
      return (threeMod?.threeMolecule(formula) ?? null) as never | null;
    } catch {
      return null;
    }
  }

  function fallbackAlternative(mol: never): string {
    try {
      return threeMod ? threeMod.threeAlternative(mol) : "3D view unavailable.";
    } catch {
      return "3D view unavailable.";
    }
  }

  function applySpecies(ref: MoleculeSpeciesRef | null, announce: boolean): void {
    // main.ts re-selects the cursor species on every chemistry render with
    // announce:false. That silent re-sync must not spin the learner's
    // molecule back to its starting pose after a coefficient/tree edit.
    // An explicit (announced) selection - species button or voice "show" -
    // still resets to the default view, as before.
    const current = currentRef();
    const sameSilentReselect =
      !announce && ref !== null && current !== null &&
      ref.nodeId === current.nodeId && ref.formula === current.formula;
    selectedNode = ref?.nodeId ?? null;
    model = ref ? moleculeForFormula(ref.formula) : null;
    if (!sameSilentReselect) view = { ...DEFAULT_MOLECULE_VIEW, selected: 0 };
    draw();
    syncThree();
    if (announce) {
      opts.onAnnounce(model ? `${ref?.phrase ?? model.display}: ${model.speech}` : ref ? moleculeRefusal(ref.formula) : "No molecule selected.");
    }
  }

  function setSpeciesList(next: readonly MoleculeSpeciesRef[]): void {
    list = [...next];
    // renderChemStudio rebuilds this list on every chemistry render, so
    // replaceChildren() would destroy whichever species button a keyboard
    // learner is standing on and drop focus to <body> (the palette had the
    // same trap; see main.ts). Remember the focused button's species node
    // and slot before the rebuild and restore focus afterwards.
    const activeElement = typeof document !== "undefined" ? document.activeElement : null;
    const focusedIndex = activeElement
      ? Array.from(speciesEl.children).indexOf(activeElement as Element)
      : -1;
    const focusedNode = focusedIndex >= 0
      ? (speciesEl.children[focusedIndex] as HTMLButtonElement).dataset.moleculeNode
      : undefined;
    speciesEl.replaceChildren();
    for (const ref of list) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "molecule-species-button";
      button.dataset.moleculeNode = ref.nodeId;
      button.dataset.moleculeFormula = ref.formula;
      button.textContent = ref.label;
      button.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-label", `Show ${ref.phrase} in 3D`);
      button.addEventListener("click", () => viewer.selectNode(ref.nodeId));
      speciesEl.append(button);
    }
    if (focusedIndex >= 0) {
      const byNode = focusedNode
        ? Array.from(speciesEl.children).find(
            (child) => (child as HTMLButtonElement).dataset.moleculeNode === focusedNode,
          )
        : undefined;
      const restored = (byNode ??
        speciesEl.children[Math.min(focusedIndex, speciesEl.children.length - 1)]) as
        | HTMLButtonElement
        | undefined;
      if (restored && typeof restored.focus === "function") restored.focus();
    }
    // Keep the learner's molecule across coefficient edits (render rebuilds
    // the list on every keystroke); only fall back when it leaves the tree.
    const kept = list.find((entry) => entry.nodeId === selectedNode);
    if (kept) {
      const keptModel = moleculeForFormula(kept.formula);
      const sameModel = keptModel?.formula === model?.formula;
      selectedNode = kept.nodeId;
      model = keptModel;
      if (!sameModel) {
        // A tree edit can rename the species under this node id (H2O -> H2).
        // Carrying the inspected atom across blindly could leave `selected`
        // past the new model's atoms, so the ring and its spoken position
        // vanished. Keep the index only while it still names an atom there.
        const selected = keptModel && view.selected < keptModel.atoms.length ? view.selected : 0;
        view = { ...DEFAULT_MOLECULE_VIEW, selected };
      }
      draw();
      return;
    }
    const preferred =
      list.find((entry) => entry.formula === "H2O") ??
      list.find((entry) => moleculeForFormula(entry.formula)) ??
      list[0] ??
      null;
    applySpecies(preferred, false);
  }

  // A press that travels no further than this on release is a tap, not a
  // drag: it should inspect the atom under the finger instead of rotating
  // by a degree and announcing an unchanged orientation.
  const TAP_MAX_TRAVEL_PX = 6;
  function canvasPoint(event: PointerEvent): { x: number; y: number } {
    const rect = typeof canvas.getBoundingClientRect === "function" ? canvas.getBoundingClientRect() : null;
    if (rect && rect.width > 0 && rect.height > 0) {
      return {
        x: ((event.clientX - rect.left) * (canvas.width || rect.width)) / rect.width,
        y: ((event.clientY - rect.top) * (canvas.height || rect.height)) / rect.height,
      };
    }
    return { x: event.clientX, y: event.clientY };
  }
  const onPointerDown = (event: PointerEvent) => {
    // Capture is an enhancement for real touch/mouse drags. Synthetic
    // pointers and some assistive tech/no-active-pointer paths can lack an
    // active capture target; failing here would abort registration of the
    // drag and make rotation disappear entirely.
    try { canvas.setPointerCapture?.(event.pointerId); } catch { /* drag registration continues */ }
    const isSecondPointer = pointers.size > 0;
    if (isSecondPointer) for (const gesture of pointers.values()) gesture.pinched = true;
    pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      startView: { ...view },
      travelPx: 0,
      pinched: isSecondPointer,
    });
    if (pointers.size === 2) {
      const [p, q] = [...pointers.values()];
      pinchDistance = Math.hypot(p!.x - q!.x, p!.y - q!.y);
    }
  };
  const onPointerMove = (event: PointerEvent) => {
    const prev = pointers.get(event.pointerId);
    if (!prev || !model) return;
    const dx = event.clientX - prev.x;
    const dy = event.clientY - prev.y;
    prev.x = event.clientX;
    prev.y = event.clientY;
    prev.travelPx = Math.max(
      prev.travelPx,
      Math.hypot(event.clientX - prev.startX, event.clientY - prev.startY),
    );
    if (pointers.size === 2 && pinchDistance > 0) {
      for (const gesture of pointers.values()) gesture.pinched = true;
      const [p, q] = [...pointers.values()];
      const next = Math.hypot(p!.x - q!.x, p!.y - q!.y);
      if (next > 0) view = { ...view, zoom: clampZoom(view.zoom * (next / pinchDistance)) };
      pinchDistance = next;
      draw();
      return;
    }
    if (pointers.size !== 1) return;
    view = {
      ...view,
      yawDeg: view.yawDeg + dx * 0.35,
      pitchDeg: Math.min(MOLECULE_VIEW_LIMITS.maxPitchDeg, Math.max(-MOLECULE_VIEW_LIMITS.maxPitchDeg, view.pitchDeg + dy * 0.35)),
    };
    pinchDistance = 0;
    draw();
  };
  const onPointerEnd = (event: PointerEvent) => {
    const gesture = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);
    const isLastPointer = pointers.size === 0;
    if (isLastPointer) pinchDistance = 0;
    // Summary (and any tap pick) only when the whole gesture has finished:
    // lifting the first of two pinch fingers must not speak twice, and the
    // remaining finger may still be rotating.
    if (!gesture || !model || !isLastPointer) return;
    const isTap = event.type === "pointerup" && !gesture.pinched && gesture.travelPx <= TAP_MAX_TRAVEL_PX;
    if (isTap) {
      // Undo the sub-threshold micro-rotation, then inspect the atom under
      // the tap. A background tap changes nothing and says nothing.
      view = { ...gesture.startView };
      const point = canvasPoint(event);
      const projected = projectMolecule(model, view, canvas.width || 640, canvas.height || 400);
      const picked = pickMoleculeAtom(projected.atoms, point.x, point.y);
      if (picked !== null) {
        view = { ...view, selected: picked };
        draw();
        announceAtom();
      } else {
        draw();
      }
      return;
    }
    if (gesture.pinched || gesture.travelPx > TAP_MAX_TRAVEL_PX) {
      // One spoken summary per gesture, not one per pixel of travel.
      opts.onAnnounce(`Rotated ${model.display}: yaw ${Math.round(view.yawDeg)} degrees, pitch ${Math.round(view.pitchDeg)} degrees, zoom ${Math.round(view.zoom * 100)} percent.`);
    } else {
      // Cancelled or sub-threshold: restore the start pose silently rather
      // than announcing an orientation that did not meaningfully change.
      view = { ...gesture.startView };
      draw();
    }
  };
  const onWheel = (event: WheelEvent) => {
    if (!model) return;
    event.preventDefault();
    view = { ...view, zoom: clampZoom(view.zoom * Math.exp(-event.deltaY * 0.0012)) };
    draw();
    // Wheel zoom used to be silent while buttons/keys spoke. Announce once
    // the stream settles instead of on every wheel tick.
    if (wheelZoomTimer !== null) clearTimeout(wheelZoomTimer);
    wheelZoomTimer = setTimeout(() => {
      wheelZoomTimer = null;
      if (model) opts.onAnnounce(`Zoom ${Math.round(view.zoom * 100)} percent.`);
    }, 300);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!model) return;
    const handled = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "+", "=", "-", "_", "0", "[", "]", ",", "."].includes(event.key)
      || (event.key.toLowerCase() === "r" && event.key.length === 1);
    if (!handled) return;
    event.preventDefault();
    const before = view;
    view = stepMoleculeView(view, event.key, { fine: event.shiftKey, atomCount: model.atoms.length });
    draw();
    if (view.selected !== before.selected) announceAtom();
    else if (event.key.toLowerCase() === "r" || event.key === "0") opts.onAnnounce(`View reset: ${model.display}, ${model.shape}.`);
    else if (event.key === "+" || event.key === "=" || event.key === "-" || event.key === "_") {
      // draw() -> syncLabels() already stored the full yaw/pitch/zoom
      // orientation; do not overwrite it with a zoom-only string here.
      opts.onAnnounce(`Zoom ${Math.round(view.zoom * 100)} percent.`);
    } else if (event.key.startsWith("Arrow")) {
      // Keyboard rotation was silent while drag-end and voice rotate()
      // announced. Use the same phrasing so every orientation move speaks
      // (BUILD-SPEC: every move announces), including at the pitch clamp.
      opts.onAnnounce(`Rotated ${model.display}: yaw ${Math.round(view.yawDeg)} degrees, pitch ${Math.round(view.pitchDeg)} degrees, zoom ${Math.round(view.zoom * 100)} percent.`);
    }
  };
  const onZoomIn = () => { if (!model) return; view = { ...view, zoom: clampZoom(view.zoom * 1.2) }; draw(); opts.onAnnounce(`Zoom ${Math.round(view.zoom * 100)} percent.`); };
  const onZoomOut = () => { if (!model) return; view = { ...view, zoom: clampZoom(view.zoom / 1.2) }; draw(); opts.onAnnounce(`Zoom ${Math.round(view.zoom * 100)} percent.`); };
  const onReset = () => { if (!model) return; view = resetView(view); draw(); opts.onAnnounce(`View reset: ${model.display}, ${model.shape}.`); };

  canvas.addEventListener("pointerdown", onPointerDown as never);
  canvas.addEventListener("pointermove", onPointerMove as never);
  canvas.addEventListener("pointerup", onPointerEnd as never);
  canvas.addEventListener("pointercancel", onPointerEnd as never);
  canvas.addEventListener("wheel", onWheel as never);
  canvas.addEventListener("keydown", onKeyDown as never);
  opts.zoomInEl.addEventListener("click", onZoomIn);
  opts.zoomOutEl.addEventListener("click", onZoomOut);
  opts.resetEl.addEventListener("click", onReset);

  let observer: IntersectionObserver | null = null;
  if (typeof IntersectionObserver !== "undefined") {
    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        visible = entry.isIntersecting;
        if (visible) draw();
      }
    });
    observer.observe(opts.stage);
  }

  const viewer: MoleculeViewer = {
    setSpeciesList,
    selectNode(nodeId, selectOpts) {
      const ref = list.find((entry) => entry.nodeId === nodeId);
      if (!ref) return false;
      applySpecies(ref, selectOpts?.announce ?? true);
      return true;
    },
    selectFormula(formula, formulaOpts) {
      const ref = list.find((entry) => entry.formula === formula);
      if (!ref) return false;
      applySpecies(ref, formulaOpts?.announce ?? true);
      return true;
    },
    rotate(direction) {
      if (!model) return false;
      const key =
        direction === "left" ? "ArrowLeft"
        : direction === "up" ? "ArrowUp"
        : direction === "down" ? "ArrowDown"
        : "ArrowRight";
      view = stepMoleculeView(view, key, { fine: false, atomCount: model.atoms.length });
      draw();
      opts.onAnnounce(`Rotated ${model.display}: yaw ${Math.round(view.yawDeg)} degrees, pitch ${Math.round(view.pitchDeg)} degrees, zoom ${Math.round(view.zoom * 100)} percent.`);
      return true;
    },
    zoom(direction) {
      if (!model) return false;
      view = { ...view, zoom: clampZoom(direction === "in" ? view.zoom * 1.2 : view.zoom / 1.2) };
      draw();
      opts.onAnnounce(`Zoom ${Math.round(view.zoom * 100)} percent.`);
      return true;
    },
    reset() {
      if (!model) return false;
      view = resetView(view);
      draw();
      opts.onAnnounce(`View reset: ${model.display}, ${model.shape}.`);
      return true;
    },
    stepAtom(delta) {
      if (!model) return false;
      view = stepMoleculeView(view, delta > 0 ? "]" : "[", { fine: false, atomCount: model.atoms.length });
      draw();
      announceAtom();
      return true;
    },
    describeCurrent(formula) {
      if (!model) return false;
      if (formula && model.formula !== formula) {
        const ref = list.find((entry) => entry.formula === formula);
        if (!ref) return false;
        applySpecies(ref, false);
        if (!model) return false;
      }
      opts.onAnnounce(`${model.display}: ${model.speech}`);
      return true;
    },
    describeSelectedAtom() {
      if (!model) return false;
      announceAtom();
      return true;
    },
    getView: () => ({ ...view }),
    getModel: () => model,
    getSelectedNodeId: () => selectedNode,
    draw,
    destroy() {
      canvas.removeEventListener("pointerdown", onPointerDown as never);
      canvas.removeEventListener("pointermove", onPointerMove as never);
      canvas.removeEventListener("pointerup", onPointerEnd as never);
      canvas.removeEventListener("pointercancel", onPointerEnd as never);
      canvas.removeEventListener("wheel", onWheel as never);
      canvas.removeEventListener("keydown", onKeyDown as never);
      opts.zoomInEl.removeEventListener("click", onZoomIn);
      opts.zoomOutEl.removeEventListener("click", onZoomOut);
      opts.resetEl.removeEventListener("click", onReset);
      if (wheelZoomTimer !== null) clearTimeout(wheelZoomTimer);
      observer?.disconnect();
      threeDisposed = true;
      disposeThree();
    },
  };

  draw();
  return viewer;
}
