/* visual-factory: small, provisional science visuals around the orb. */
export type VisualKind = "plot" | "number-line" | "unit-circle" | "geometry" | "vector" | "force" | "molecule" | "reaction" | "table" | "matrix" | "timeline";
export type Point2 = { x: number; y: number };
export type Quadratic = { a: number; b: number; c: number };
export type VisualOptions = { alternative?: string; label?: string };
export type VisualRecord = { kind: VisualKind; alternative: string; firstPaintMs: number; confirmed: boolean };

export function quadraticGeometry(coefficients: Quadratic): { roots: number[]; vertex: Point2 } {
  const { a, b, c } = coefficients;
  const vertex = a === 0 ? { x: 0, y: c } : { x: -b / (2 * a), y: c - (b * b) / (4 * a) };
  if (a === 0) return { roots: b === 0 ? [] : [-c / b], vertex };
  const d = b * b - 4 * a * c;
  const roots = d < 0 ? [] : d === 0 ? [-b / (2 * a)] : [(-b - Math.sqrt(d)) / (2 * a), (-b + Math.sqrt(d)) / (2 * a)].sort((x, y) => x - y);
  return { roots, vertex };
}

export const MOLECULE_GEOMETRY = {
  H2O: { shape: "bent", angleDeg: 104.5, dimension: "2D" },
  "H3O+": { shape: "pyramidal", angleDeg: 107, dimension: "3D" },
  CH4: { shape: "tetrahedral", angleDeg: 109.5, dimension: "3D" },
  CO2: { shape: "linear", angleDeg: 180, dimension: "2D and 3D" },
} as const;

export function reactionAtomCounts(): { left: Record<string, number>; right: Record<string, number> } {
  // 2 H2 contributes four H; O2 contributes two O; 2 H2O has the same totals.
  return { left: { H: 4, O: 2 }, right: { H: 4, O: 2 } };
}

export function forceFromMassAcceleration(mass: number, acceleration: number): number {
  return mass * acceleration;
}

export function visualAlternative(kind: VisualKind, data: unknown): string {
  if (kind === "plot") {
    const d = data as Partial<Quadratic>;
    if ([d.a, d.b, d.c].every((x) => typeof x === "number" && Number.isFinite(x))) {
      const g = quadraticGeometry(d as Quadratic);
      return `Quadratic plot; ${g.roots.length ? `roots ${g.roots.join(" and ")}` : "no real roots"}; vertex ${g.vertex.x}, ${g.vertex.y}.`;
    }
    return "Quadratic plot.";
  }
  if (kind === "molecule") {
    const formula = typeof data === "string" ? data : String((data as { formula?: unknown } | null)?.formula ?? "H2O");
    const key = formula.toUpperCase().replace(/\s/g, "");
    const geometry = MOLECULE_GEOMETRY[key as keyof typeof MOLECULE_GEOMETRY];
    return geometry ? `${formula}: ${geometry.shape}, ${geometry.angleDeg} degrees; shown in ${geometry.dimension}.` : `Molecule ${formula}.`;
  }
  if (kind === "reaction") return "Reaction 2H2 + O2 to 2H2O; each side has 4 hydrogen atoms and 2 oxygen atoms.";
  if (kind === "force") return "Force diagram; force equals mass times acceleration.";
  const descriptions: Record<Exclude<VisualKind, "plot" | "molecule" | "reaction" | "force">, string> = {
    "number-line": "Number line with marked values.", "unit-circle": "Unit circle with axes and angle.", geometry: "Geometry figure with labelled points.", vector: "Vector diagram with direction and magnitude.", table: "Data table.", matrix: "Matrix of values.", timeline: "Timeline with ordered events.",
  };
  return descriptions[kind];
}

type ElementLike = {
  id?: string; tagName?: string; className?: string; textContent?: string | null; innerHTML?: string; dataset: Record<string, string>;
  style?: { [key: string]: string | number | undefined }; children?: ElementLike[]; parentNode?: ElementLike | null; hidden?: boolean;
  append?: (...nodes: ElementLike[]) => void; appendChild?: (node: ElementLike) => ElementLike; remove?: () => void;
  setAttribute?: (name: string, value: string) => void; getAttribute?: (name: string) => string | null;
  querySelector?: (selector: string) => ElementLike | null; getContext?: (kind: string) => CanvasRenderingContext2D | null;
  width?: number; height?: number;
};
type DocumentLike = { querySelector: (selector: string) => ElementLike | null; createElement: (tag: string) => ElementLike; createElementNS?: (namespace: string, tag: string) => ElementLike; body?: ElementLike; documentElement?: ElementLike };

const SVG_NS = "http://www.w3.org/2000/svg";
const svgMarkup: Record<VisualKind, string> = {
  plot: '<path d="M25 100H215M120 15V125"/><path d="M38 28Q120 130 202 28"/><circle cx="62" cy="50" r="3"/><circle cx="178" cy="50" r="3"/><circle cx="120" cy="74" r="3"/>',
  "number-line": '<path d="M25 70H215M45 62V78M85 62V78M125 62V78M165 62V78M205 62V78"/>',
  "unit-circle": '<circle cx="120" cy="70" r="45"/><path d="M55 70H185M120 5V125M120 70L151 38"/>',
  geometry: '<path d="M55 105L120 25L195 105Z"/><path d="M120 25V105"/>',
  vector: '<path d="M35 105H195M70 105L155 35"/><path d="M145 36L155 35L152 45"/>',
  force: '<path d="M35 72H195M185 62L195 72L185 82"/><rect x="65" y="55" width="38" height="34" rx="5"/>',
  molecule: '<path d="M120 65L75 100M120 65L165 100"/><circle cx="120" cy="65" r="14"/><circle cx="75" cy="100" r="9"/><circle cx="165" cy="100" r="9"/>',
  reaction: '<path d="M35 70H185M175 60L185 70L175 80"/>',
  table: '<path d="M35 30H205V110H35ZM35 56H205M35 83H205M90 30V110M148 30V110"/>',
  matrix: '<path d="M78 28H60V112H78M162 28H180V112H162M95 45H105M135 45H145M95 70H105M135 70H145M95 95H105M135 95H145"/>',
  timeline: '<path d="M30 75H210M55 68V82M115 68V82M175 68V82"/><circle cx="55" cy="75" r="5"/><circle cx="115" cy="75" r="5"/><circle cx="175" cy="75" r="5"/>',
};

function paint(canvas: ElementLike, kind: VisualKind): void {
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return;
  const c = ctx as CanvasRenderingContext2D;
  c.clearRect(0, 0, canvas.width ?? 240, canvas.height ?? 140);
  c.strokeStyle = "#cfc9e6"; c.lineWidth = 2; c.fillStyle = "#d6b477";
  // Canvas primitives are deliberately simple and scale-independent in the view box.
  c.beginPath();
  if (kind === "plot") {
    c.moveTo(24, 108); c.lineTo(216, 108); c.moveTo(120, 15); c.lineTo(120, 125);
    c.moveTo(38, 30); c.quadraticCurveTo(120, 130, 202, 30);
  } else if (kind === "unit-circle") {
    c.arc(120, 70, 45, 0, Math.PI * 2); c.moveTo(55, 70); c.lineTo(185, 70); c.moveTo(120, 5); c.lineTo(120, 125);
  } else if (kind === "molecule") {
    c.moveTo(120, 65); c.lineTo(75, 100); c.moveTo(120, 65); c.lineTo(165, 100); c.stroke();
    for (const [x, y, r] of [[120,65,14],[75,100,9],[165,100,9]]) { c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.fill(); }
    return;
  } else if (kind === "force" || kind === "vector") {
    c.moveTo(35, 72); c.lineTo(195, 72); c.lineTo(183, 64); c.moveTo(195,72); c.lineTo(183,80);
  } else {
    c.moveTo(25, 70); c.lineTo(215, 70); c.moveTo(55, 62); c.lineTo(55,78); c.moveTo(120,62); c.lineTo(120,78); c.moveTo(185,62); c.lineTo(185,78);
  }
  c.stroke();
}

function styleOf(el: ElementLike): Record<string, string | number | undefined> {
  if (!el.style) el.style = {};
  return el.style;
}
// Pass 136 (marker hardening-0): a real DOM `CSSStyleDeclaration` is a native
// host object — the bulk `Object.assign(el.style, {...})` path raises
// "TypeError: Illegal invocation" in Chromium (it aborted the whole visual
// stage on the first learner turn that painted a figure). Every style write
// now goes through `setProperty(...)`, with a plain-assignment fallback for
// the tiny object literals the unit tests pass in.
function setStyle(el: ElementLike, styles: Record<string, string>): void {
  const style = styleOf(el);
  for (const name of Object.keys(styles)) {
    const value = styles[name];
    const setProperty = (style as { setProperty?: (n: string, v: string) => void }).setProperty;
    if (typeof setProperty === "function") setProperty.call(style, cssName(name), value);
    else style[name] = value;
  }
}
function cssName(name: string): string {
  return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}
function appendNode(parent: ElementLike, child: ElementLike): void {
  if (parent.append) parent.append(child); else parent.appendChild?.(child);
}
function removeNode(node: ElementLike): void { if (node.remove) node.remove(); else if (node.parentNode?.children) node.parentNode.children = node.parentNode.children.filter((c) => c !== node); }

function createVisualDocument(doc: DocumentLike, kind: VisualKind, alternative: string, label: string, id: string): ElementLike {
  const figure = doc.createElement("figure"); figure.className = "visual-card";
  figure.dataset.provisional = "true"; figure.dataset.kind = kind; figure.dataset.firstPaintMs = "0";
  // pass 81 (marker a11y-audit-1): the figure used to hide every node inside it
  // (canvas/svg/caption all aria-hidden) while shadowing its own label with the
  // long text alternative — so the visible caption ("Pitch contour") never
  // reached the accessibility tree. The figure is now a group named by the
  // short caption, with the text alternative kept as its description.
  figure.setAttribute?.("data-provisional", "true"); figure.setAttribute?.("aria-hidden", "true");
  figure.setAttribute?.("role", "group"); figure.setAttribute?.("aria-label", label);
  figure.setAttribute?.("title", alternative);
  setStyle(figure, { margin: "0", padding: "0.5rem", opacity: "1", transition: "opacity 180ms ease, transform 200ms ease", transform: "scale(1)", minWidth: "0" });
  const canvas = doc.createElement("canvas"); canvas.width = 240; canvas.height = 140; canvas.setAttribute?.("aria-hidden", "true"); canvas.setAttribute?.("role", "img"); canvas.setAttribute?.("aria-label", alternative);
  // pass 147 (marker: visual-factory-illegal-invocation): `document.createElementNS`
  // read off the document and called bare throws `TypeError: Illegal invocation`
  // in a real Chromium DOM because the method runs with `this === undefined`.
  // Bind the document as the receiver so both the real DOM and the lab's fake
  // object-method document work. The fallback also tolerates a document with no
  // createElementNS at all (paints into the canvas instead).
  const svgFactory = typeof doc.createElementNS === "function" ? (namespace: string, tag: string) => doc.createElementNS!(namespace, tag) : null;
  if (svgFactory) {
    const svg = svgFactory(SVG_NS, "svg"); svg.setAttribute?.("viewBox", "0 0 240 140"); svg.setAttribute?.("role", "img"); svg.setAttribute?.("aria-label", alternative); svg.setAttribute?.("aria-hidden", "true");
    const markup = String(svgMarkup[kind] ?? "");
    const path = svgFactory(SVG_NS, "path"); path.setAttribute?.("d", (markup.match(/d="([^"]+)"/) ?? [])[1] ?? "M25 70H215"); path.setAttribute?.("fill", "none"); path.setAttribute?.("stroke", "currentColor"); appendNode(svg, path); appendNode(figure, svg);
  } else { paint(canvas, kind); appendNode(figure, canvas); }
  const caption = doc.createElement("figcaption"); caption.className = "visual-label"; caption.textContent = label;
  appendNode(figure, caption);
  figure.dataset.alternative = alternative; figure.dataset.visualId = id;
  return figure;
}

export type VisualFactory = {
  show(kind: VisualKind, data?: unknown, opts?: VisualOptions): VisualRecord;
  confirm(): void;
  clear(): void;
  next(): void;
  gotIt(): void;
  records(): readonly VisualRecord[];
  stage(): ElementLike | null;
};

export function createVisualFactory(getDocument: () => DocumentLike | null = () => (typeof document === "undefined" ? null : (document as unknown as DocumentLike))): VisualFactory {
  type Entry = { record: VisualRecord; element: ElementLike; id: string };
  const entries: Entry[] = [];
  let serial = 0;
  let stageEl: ElementLike | null = null;
  const now = (): number => typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now();

  // Pass 92 (marker: hardening-0): a visual that is on the stage must be
  // visible on its own. style.css keeps `.visual-stage` hidden until the orb
  // is hovered/focused/in a voice turn and until confirm() flips
  // aria-hidden, so a figure shown at rest (a typed turn, a spoken visual
  // with no pointer on the orb) was painted into an invisible box. The
  // factory now owns that state: reveal on the first figure, hide again when
  // the stage is empty.
  function revealStage(target: ElementLike): void {
    target.dataset.count = target.dataset.count ?? "0";
    target.setAttribute?.("aria-hidden", "false");
    setStyle(target, { opacity: "1", visibility: "visible", pointerEvents: "auto" });
  }

  function hideStage(target: ElementLike): void {
    target.setAttribute?.("aria-hidden", "true");
    setStyle(target, { opacity: "0", visibility: "hidden", pointerEvents: "none" });
  }

  function ensureStage(): ElementLike | null {
    const doc = getDocument(); if (!doc) return null;
    const existing = doc.querySelector("#visual-stage");
    if (existing) { stageEl = existing; return existing; }
    const stage = doc.createElement("div"); stage.id = "visual-stage"; stage.className = "visual-stage";
    stage.dataset.visualFactory = "visual-factory"; stage.setAttribute?.("aria-hidden", "true");
    setStyle(stage, { position: "absolute", left: "50%", top: "calc(var(--orb-size, 14rem) + 1rem)", transform: "translateX(-50%)", width: "min(21rem, calc(100vw - 2rem))", maxHeight: "min(42vh, 18rem)", overflow: "auto", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "0.5rem", zIndex: "0" });
    const orb = doc.querySelector("#orb-stage");
    if (orb?.parentNode) appendNode(orb.parentNode, stage); else appendNode(doc.body ?? doc.documentElement ?? stage, stage);
    stageEl = stage; return stage;
  }

  function markCurrent(): void {
    entries.forEach((entry, index) => {
      setStyle(entry.element, {
        opacity: index === entries.length - 1 ? "1" : "0.5",
        transform: index === entries.length - 1 ? "scale(1)" : "scale(0.96)",
      });
      entry.element.dataset.primary = index === entries.length - 1 ? "true" : "false";
    });
  }

  // Pass 631: a visual that is gone from the stage must not stay reachable
  // for the keyboard or the screen reader. A clearing figure drops out of
  // the accessibility tree at once and leaves the tab order immediately;
  // the stage goes back to aria-hidden when its last figure leaves, so the
  // stock placeholder cards never linger as stale "Voice level" content.
  function retire(el: ElementLike): void {
    el.setAttribute?.("aria-hidden", "true");
    el.setAttribute?.("data-erasing", "true");
    el.setAttribute?.("tabindex", "-1");
    setStyle(el, { pointerEvents: "none" });
    // pass 137 (marker a11y-audit-1): the card left the accessibility tree
    // at once but stayed a DOM child of the stage for the 180ms fade, so a
    // reader that walks the stage still found a figure whose
    // `data-erasing` / `aria-hidden` disagreed with the visible stage, and
    // after `clear()` the stage's `data-count` said 0 while one child card
    // was still there. Detach it synchronously and only fade a detached
    // node, so the tree (and `stage.children`) matches what is announced.
    removeNode(el);
  }

  function erase(): void {
    for (const entry of entries) {
      const el = entry.element;
      setStyle(el, { opacity: "0", transitionDuration: "180ms" });
      el.dataset.erasing = "true";
      retire(el);
    }
    entries.length = 0;
    if (stageEl) {
      stageEl.dataset.count = "0";
      hideStage(stageEl);
    }
  }

  const api: VisualFactory = {
    show(kind, data = {}, opts = {}) {
      const doc = getDocument(); const stage = ensureStage();
      if (!doc || !stage) return { kind, alternative: opts.alternative ?? visualAlternative(kind, data), firstPaintMs: 0, confirmed: false };
      if (entries.length >= 2) {
        const old = entries.shift();
        if (old) { styleOf(old.element).opacity = "0"; old.element.dataset.erasing = "true"; retire(old.element); removeNode(old.element); }
      }
      const id = `visual-${++serial}`; const start = now();
      const alternative = opts.alternative ?? visualAlternative(kind, data);
      const figure = createVisualDocument(doc, kind, alternative, opts.label ?? alternative, id);
      appendNode(stage, figure);
      const elapsed = Math.max(0, now() - start);
      figure.dataset.firstPaintMs = String(elapsed);
      figure.setAttribute?.("data-first-paint-ms", String(elapsed));
      const record = { kind, alternative, firstPaintMs: elapsed, confirmed: false };
      entries.push({ record, element: figure, id });
      markCurrent(); stage.dataset.count = String(entries.length);
      revealStage(stage);
      return record;
    },
    confirm() {
      for (const entry of entries) {
        entry.record.confirmed = true; entry.element.dataset.provisional = "false";
        entry.element.setAttribute?.("data-provisional", "false"); entry.element.setAttribute?.("aria-hidden", "false");
      }
      if (stageEl) stageEl.setAttribute?.("aria-hidden", "false");
    },
    clear: erase,
    next: erase,
    gotIt: erase,
    records: () => entries.map((entry) => ({ ...entry.record })),
    stage: () => stageEl,
  };
  return api;
}

export const visualFactory = createVisualFactory();
