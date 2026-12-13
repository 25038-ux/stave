import type { Node, StaveTree } from "../core/types";
import { nodeLabelInPlace } from "./describe";

/**
 * Native DOM renderer for the shared tree. No MathML, fonts or remote assets:
 * each node is a plain element, styled by CSS, and every text value goes
 * through textContent. Containers stay clickable so the graph view and the
 * structure editor address the same node ids.
 *
 * Accessibility contract: nodes are descriptive, not interactive. Each node
 * keeps its structural name (e.g. "row", "term x", "fraction") in aria-label
 * so assistive technology can read the expression piece by piece, but no node
 * is given a widget role or a tabindex. The single keyboard entry point is the
 * surrounding surface, which owns every arrow-key and editing command. A
 * widget role on a nested node produced nested interactive controls (axe
 * `nested-interactive`) and names that omitted the visible glyphs (axe
 * `label-content-name-mismatch`); neither is needed for the documented keys.
 */

export type MathRenderOptions = {
  /** Node ids that may show selection marking. */
  selectedId?: string;
  /** Instructor mirror renders without interactive affordances. */
  readOnly?: boolean;
  /**
   * Stable prefix for the per-node DOM ids that `aria-activedescendant` points
   * at. The inline surface passes a fixed value so re-rendering the same tree
   * reuses the same ids and does not churn the attribute under a screen reader.
   */
  idPrefix?: string;
  onSelect?: (id: string) => void;
};

function element(tag: string, className: string, id: string): HTMLElement {
  const el = document.createElement(tag);
  el.className = className;
  el.dataset.nodeId = id;
  return el;
}

function renderNode(tree: StaveTree, node: Node, options: MathRenderOptions): HTMLElement {
  const label = nodeLabelInPlace(tree, node);
  const el = element("span", "m-node", node.id);
  // Review 84: `role="math"` is what makes the aria-label legible. ARIA 1.2
  // marks the `generic` role of a bare span as "Name From: prohibited", so 13
  // labelled nodes came back from axe as `aria-prohibited-attr` (incomplete),
  // i.e. a name authored in a place the specification forbids; Chromium still
  // computed it today, but an engine that follows the rule would drop the name
  // and leave the whole structural cursor silent. `math` is the semantically
  // correct host for a sub-expression and it permits an author name without
  // making the node interactive, so the single-tab-stop contract is unchanged.
  // Measured: nodes still resolve to {role:"math", name:"term x"} and keep
  // their children instead of collapsing to a presentational leaf.
  el.setAttribute("role", "math");
  el.setAttribute("aria-label", label);
  if (node.id === options.selectedId) {
    el.dataset.selected = "true";
    el.setAttribute("aria-current", "true");
  }
  const value = node.value ?? "";
  const children = node.children
    .map((id) => tree.nodes[id])
    .filter((child): child is Node => Boolean(child))
    .map((child) => renderNode(tree, child, options));

  switch (node.kind) {
    case "Row":
    case "Unit":
      el.classList.add(node.kind === "Row" ? "m-row" : "m-unit");
      if (value) el.append(document.createTextNode(value));
      children.forEach((child) => el.append(child));
      break;
    case "Frac": {
      el.classList.add("m-frac");
      const numerator = document.createElement("span");
      numerator.className = "m-num";
      const bar = document.createElement("span");
      bar.className = "m-bar";
      bar.setAttribute("aria-hidden", "true");
      const denominator = document.createElement("span");
      denominator.className = "m-den";
      const [top, bottom, ...unplaced] = children;
      if (top) numerator.append(top);
      if (bottom) denominator.append(bottom);
      el.append(numerator, bar, denominator);
      // Pass 86: a fraction has two operand slots, so a third child has no
      // place inside it. Reading only `[top, bottom]` used to drop such a node
      // from the rendered surface while speech, validation and the cursor still
      // addressed it — an element that was never drawn could hold
      // `aria-activedescendant`. Documents already saved in that shape (and any
      // future shape with an extra operand) now show the surplus beside the
      // fraction in a marked group instead of vanishing.
      if (unplaced.length > 0) {
        const surplus = document.createElement("span");
        surplus.className = "m-unplaced";
        surplus.dataset.unplaced = "true";
        surplus.append(...unplaced);
        el.append(surplus);
      }
      break;
    }
    case "Sup":
    case "Sub": {
      const sup = node.kind === "Sup";
      el.classList.add(sup ? "m-sup" : "m-sub");
      const slot = document.createElement(sup ? "sup" : "sub");
      // Pass 60: the value *is* the script content. `toMathML` emits
      // `<msup><mi>x</mi><mn>2</mn></msup>` and the spoken form says "to the
      // power of 2" for exactly this shape, so the value belongs inside the
      // `<sup>`/`<sub>` slot. Appending it before the slot rendered a baseline
      // "x2" while every non-visual representation read it as an exponent.
      if (value) slot.append(document.createTextNode(value));
      children.forEach((child) => slot.append(child));
      el.append(slot);
      break;
    }
    case "Root":
      el.classList.add("m-root");
      el.append(document.createTextNode(value || "\u221a"));
      const radicand = document.createElement("span");
      radicand.className = "m-radicand";
      children.forEach((child) => radicand.append(child));
      el.append(radicand);
      break;
    case "Group":
      el.classList.add("m-group");
      el.append(document.createTextNode(value || "("));
      children.forEach((child) => el.append(child));
      el.append(document.createTextNode(")"));
      break;
    case "Func":
      el.classList.add("m-func");
      el.append(document.createTextNode(value || "f"));
      children.forEach((child) => el.append(child));
      break;
    case "Delim":
    case "Op":
    case "Term":
    case "Greek":
    case "Charge":
    case "Arrow":
    case "State":
    case "Vector":
    default:
      el.classList.add("m-token");
      // Append the token text first, then any rendered children. Using
      // textContent here would silently discard children, so an exponent on a
      // term (x^2) or a fraction nested in a term would vanish from both the
      // structure editor and the instructor mirror.
      el.append(document.createTextNode(value || node.kind));
      children.forEach((child) => el.append(child));
      break;
  }
  return el;
}

/**
 * Review 81: the cursor is the whole product, and it was invisible to assistive
 * technology. Each node carried `aria-current="true"`, but a measured CDP
 * Accessibility.getFullAXTree dump of the selected node returned
 * `{"role":"generic","name":"row","props":[]}` — Chromium does not expose
 * `aria-current` on generic/group/note/math nodes, so the state never reached
 * the tree. The surface is a focusable `role="group"` whose arrows move a
 * virtual cursor, which is exactly what `aria-activedescendant` is for: it is
 * exposed (`activedescendant` property) and it keeps the single Tab stop, so no
 * node becomes an interactive control. Ids must be unique: the inline surface
 * and the instructor mirror render the same node ids twice.
 */
let surfaceSeq = 0;

function assignNodeIds(host: HTMLElement, prefix?: string): void {
  const stable = prefix ?? `math-s${(surfaceSeq += 1)}`;
  const nodes = Array.from(host.querySelectorAll<HTMLElement>("[data-node-id]"));
  nodes.forEach((el, index) => {
    // Document order, so re-rendering an unchanged tree keeps the same values.
    el.id = `${stable}-n${index}`;
  });
}

/**
 * Points the focusable surface at the node the cursor is on. `owner` is the
 * element that holds focus and `role="group"` — for the inline editor that is
 * the `#expression` wrapper, which is not the rendered `.math-surface` itself,
 * so the search runs over the whole owner subtree.
 */
export function syncActiveDescendant(owner: HTMLElement, selectedId?: string): void {
  const nodes = Array.from(owner.querySelectorAll<HTMLElement>("[data-node-id]"));
  const target = selectedId ? nodes.find((el) => el.dataset.nodeId === selectedId) : undefined;
  // An id that is not in the tree would make `aria-activedescendant` a dangling
  // reference (axe `aria-valid-attr-value`), so it is simply absent instead.
  const next = target?.id ?? "";
  if ((owner.getAttribute("aria-activedescendant") ?? "") === next) return;
  if (next) owner.setAttribute("aria-activedescendant", next);
  else owner.removeAttribute("aria-activedescendant");
}

/** Renders a whole tree into a fresh element. */
export function renderMath(tree: StaveTree, options: MathRenderOptions = {}): HTMLElement {
  const root = tree.nodes[tree.root];
  const host = document.createElement("div");
  host.className = options.readOnly ? "math-surface math-readonly" : "math-surface";
  host.setAttribute("role", "group");
  host.setAttribute("aria-label", options.readOnly ? "Read-only structure mirror" : "Structure editor");
  if (root) host.append(renderNode(tree, root, options));
  assignNodeIds(host, options.idPrefix);
  if (options.onSelect && options.readOnly !== true) {
    host.addEventListener("click", (event) => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-node-id]");
      if (target?.dataset.nodeId) options.onSelect?.(target.dataset.nodeId);
    });
  }
  return host;
}

/**
 * Moves the selection mark on an already-rendered surface, without re-rendering
 * it. Idempotent: when the same node is already marked nothing is written, so a
 * caller that repeats a snapshot (the instructor mirror beats every 800 ms) does
 * not rewrite `aria-current` under a screen reader. Nodes are matched by
 * comparing `data-node-id`, not by interpolating a selector, so no id needs CSS
 * escaping; an id that is no longer in the tree simply clears the old mark.
 */
export function markSelection(
  host: HTMLElement,
  selectedId: string,
  options: { readOnly?: boolean } = {},
): void {
  const nodes = Array.from(host.querySelectorAll<HTMLElement>("[data-node-id]"));
  // The mirror is not focusable and never activated, so it gets the visual mark
  // only; a focusable surface also moves its `aria-activedescendant`.
  const readOnly = options.readOnly === true || host.className.includes("math-readonly");
  if (!readOnly) syncActiveDescendant(host, selectedId);
  const marked = nodes.filter((el) => el.dataset.selected === "true");
  const target = nodes.find((el) => el.dataset.nodeId === selectedId);
  const alreadyMarked = target ? marked.length === 1 && marked[0] === target : marked.length === 0;
  if (alreadyMarked) {
    return;
  }
  for (const el of marked) {
    delete el.dataset.selected;
    el.removeAttribute("aria-current");
  }
  if (target) {
    target.dataset.selected = "true";
    target.setAttribute("aria-current", "true");
  }
}
