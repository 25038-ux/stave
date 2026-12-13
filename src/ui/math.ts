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
      const [top, bottom] = children;
      if (top) numerator.append(top);
      if (bottom) denominator.append(bottom);
      el.append(numerator, bar, denominator);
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

/** Renders a whole tree into a fresh element. */
export function renderMath(tree: StaveTree, options: MathRenderOptions = {}): HTMLElement {
  const root = tree.nodes[tree.root];
  const host = document.createElement("div");
  host.className = options.readOnly ? "math-surface math-readonly" : "math-surface";
  host.setAttribute("role", "group");
  host.setAttribute("aria-label", options.readOnly ? "Read-only structure mirror" : "Structure editor");
  if (root) host.append(renderNode(tree, root, options));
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
export function markSelection(host: HTMLElement, selectedId: string): void {
  const nodes = Array.from(host.querySelectorAll<HTMLElement>("[data-node-id]"));
  if (nodes.some((el) => el.dataset.selected === "true" && el.dataset.nodeId === selectedId)) {
    return;
  }
  for (const el of nodes) {
    if (el.dataset.selected !== "true") continue;
    delete el.dataset.selected;
    el.removeAttribute("aria-current");
  }
  const target = nodes.find((el) => el.dataset.nodeId === selectedId);
  if (target) {
    target.dataset.selected = "true";
    target.setAttribute("aria-current", "true");
  }
}
