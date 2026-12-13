import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { StaveTree } from "../src/core/types";
import { NODE_KINDS } from "../src/core/types";
import { buildKindShowcase, buildQuadratic, createTree, insertChild } from "../src/core/tree";
import { nodeLabelInPlace } from "../src/ui/describe";
import { renderMath } from "../src/ui/math";

/**
 * A3 at module level: every one of the 16 authoritative node kinds must render
 * through the real renderer, keep its node id, keep its accessible label, and
 * keep any nested children instead of dropping them.
 *
 * This environment has no browser and no DOM library (dependencies are fixed),
 * so the test installs a deliberately small document stub that supports only
 * the handful of methods `renderMath` calls. It exercises the real tree walk
 * and element construction; it is NOT browser rendering, and real browser
 * visual output remains NOTRUN in docs/STATUS.md.
 */

class StubText {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}

type StubChild = StubElement | StubText;

class StubElement {
  readonly tag: string;
  className = "";
  tabIndex = 0;
  readonly dataset: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  private kids: StubChild[] = [];

  constructor(tag: string) {
    this.tag = tag;
  }

  readonly classList = {
    add: (token: string): void => {
      const parts = this.className ? this.className.split(" ") : [];
      if (!parts.includes(token)) parts.push(token);
      this.className = parts.join(" ");
    },
  };

  setAttribute(name: string, value: string): void {
    this.attributes[name] = String(value);
  }

  removeAttribute(name: string): void {
    delete this.attributes[name];
  }

  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null;
  }

  append(...nodes: StubChild[]): void {
    this.kids.push(...nodes);
  }

  addEventListener(): void {
    // Event wiring is browser behaviour; not exercised in Node.
  }

  querySelectorAll(): StubElement[] {
    return this.descendants();
  }

  querySelector(): StubElement | null {
    return null;
  }

  get children(): StubChild[] {
    return this.kids;
  }

  set textContent(value: string) {
    this.kids = value ? [new StubText(value)] : [];
  }

  get textContent(): string {
    return this.text();
  }

  /** Concatenated descendant text, in document order. */
  text(): string {
    return this.kids.map((kid) => (kid instanceof StubElement ? kid.text() : kid.text)).join("");
  }

  /** Every element below this one, in document order (self excluded). */
  descendants(): StubElement[] {
    const out: StubElement[] = [];
    for (const kid of this.kids) {
      if (kid instanceof StubElement) {
        out.push(kid, ...kid.descendants());
      }
    }
    return out;
  }
}

const globalScope = globalThis as unknown as Record<string, unknown>;
const originalDocument = globalScope.document;
const originalCss = globalScope.CSS;

beforeEach(() => {
  globalScope.document = {
    createElement: (tag: string): StubElement => new StubElement(tag),
    createTextNode: (text: string): StubText => new StubText(text),
  };
  if (!globalScope.CSS) globalScope.CSS = { escape: (value: string): string => value };
});

afterEach(() => {
  globalScope.document = originalDocument;
  globalScope.CSS = originalCss;
});

function render(tree: StaveTree, options: { selectedId?: string; readOnly?: boolean } = {}): StubElement {
  return renderMath(tree, options) as unknown as StubElement;
}

function elementsByNodeId(host: StubElement): Map<string, StubElement> {
  const map = new Map<string, StubElement>();
  for (const element of host.descendants()) {
    const id = element.dataset.nodeId;
    if (id) map.set(id, element);
  }
  return map;
}

describe("review-2 A3: all 16 node kinds render", () => {
  it("renders one element per node and covers every NodeKind", () => {
    const tree = buildKindShowcase();
    const rendered = elementsByNodeId(render(tree));

    expect(rendered.size).toBe(Object.keys(tree.nodes).length);
    for (const kind of NODE_KINDS) {
      const node = Object.values(tree.nodes).find((candidate) => candidate.kind === kind);
      expect(node, `fixture is missing kind ${kind}`).toBeDefined();
      expect(rendered.has(node!.id), `kind ${kind} produced no element`).toBe(true);
    }
    expect(NODE_KINDS).toHaveLength(16);
  });

  it("keeps the accessible label on every kind", () => {
    const tree = buildKindShowcase();
    const rendered = elementsByNodeId(render(tree));
    for (const node of Object.values(tree.nodes)) {
      expect(rendered.get(node.id)?.getAttribute("aria-label"), `label for ${node.kind}`).toBe(
        nodeLabelInPlace(tree, node),
      );
    }
  });

  it("shows the token value as visible text for token kinds", () => {
    const tree = buildKindShowcase();
    const rendered = elementsByNodeId(render(tree));
    const tokenKinds = ["Term", "Op", "Delim", "Greek", "Charge", "Arrow", "State", "Vector"] as const;
    for (const kind of tokenKinds) {
      const node = Object.values(tree.nodes).find((candidate) => candidate.kind === kind)!;
      expect(rendered.get(node.id)?.text(), `visible text for ${kind}`).toContain(node.value ?? "");
    }
  });

  it("renders a fraction as numerator, bar and denominator in reading order", () => {
    let tree = createTree({ id: "row", kind: "Row", pack: "algebra" });
    tree = insertChild(tree, "row", { id: "frac", kind: "Frac", pack: "algebra" });
    tree = insertChild(tree, "frac", { id: "num", kind: "Term", pack: "algebra", value: "5" });
    tree = insertChild(tree, "frac", { id: "den", kind: "Term", pack: "algebra", value: "1" });

    const frac = elementsByNodeId(render(tree)).get("frac")!;
    const classes = frac.children.map((child) =>
      child instanceof StubElement ? child.className : "#text",
    );
    expect(classes).toEqual(["m-num", "m-bar", "m-den"]);
    expect(frac.text()).toBe("51");
    expect((frac.children[1] as StubElement).getAttribute("aria-hidden")).toBe("true");
  });

  it("keeps nested children inside token kinds instead of dropping them", () => {
    let tree = createTree({ id: "row", kind: "Row", pack: "mech" });
    tree = insertChild(tree, "row", { id: "vec", kind: "Vector", pack: "mech", value: "F" });
    tree = insertChild(tree, "vec", { id: "unit", kind: "Unit", pack: "mech", value: "N" });

    const rendered = elementsByNodeId(render(tree));
    expect(rendered.has("vec")).toBe(true);
    expect(rendered.has("unit"), "a child of a token kind was dropped").toBe(true);
    expect(rendered.get("vec")?.text()).toContain("F");
    expect(rendered.get("vec")?.text()).toContain("N");
  });

  it("renders every node of the quadratic demo and marks only the selection", () => {
    const tree = buildQuadratic();
    const host = render(tree, { selectedId: "frac" });
    const rendered = elementsByNodeId(host);

    expect(rendered.size).toBe(Object.keys(tree.nodes).length);
    expect(rendered.get("frac")?.getAttribute("aria-current")).toBe("true");
    expect(rendered.get("num")?.getAttribute("aria-current")).toBeNull();
    expect(rendered.get("frac")?.text()).toBe("51");
  });
});

describe("review-2 A3: rendering surface contract", () => {
  it("labels the authoring surface and keeps nodes addressable", () => {
    const host = render(buildQuadratic());
    expect(host.getAttribute("role")).toBe("group");
    expect(host.getAttribute("aria-label")).toBe("Structure editor");
    expect(host.className).toBe("math-surface");
    const node = elementsByNodeId(host).get("lhsTerm")!;
    // review-11: nodes are descriptive, not widgets. A widget role or a
    // tabindex on a nested node created nested interactive controls for
    // assistive technology, so the surface owns the only keyboard stop.
    // review-84: nodes now carry the non-interactive `math` role so their
    // aria-label is permitted by ARIA; that is not a widget role.
    expect(node.getAttribute("role")).toBe("math");
    expect(WIDGET_ROLES.has(node.getAttribute("role") ?? "")).toBe(false);
    expect(node.getAttribute("tabindex")).toBeNull();
    const tree = buildQuadratic();
    expect(node.getAttribute("aria-label")).toBe(nodeLabelInPlace(tree, tree.nodes.lhsTerm));
  });

  it("renders the instructor mirror read-only", () => {
    const host = render(buildQuadratic(), { readOnly: true });
    expect(host.className).toContain("math-readonly");
    expect(host.getAttribute("aria-label")).toBe("Read-only structure mirror");
    for (const element of host.descendants()) {
      if (element.dataset.nodeId) {
        expect(element.getAttribute("role")).toBe("math");
        expect(element.getAttribute("tabindex")).toBeNull();
      }
    }
  });
});

/**
 * review-11 accessibility contract. The structure surface owns the keyboard:
 * one tab stop, arrow keys handled there, every node readable on its own. The
 * previous markup gave every node role="button" tabindex="-1", which axe
 * reported as five `nested-interactive` failures, and its aria-label "row"
 * omitted the visible equation text, which produced eighteen
 * `label-content-name-mismatch` failures. These assertions pin the fix so a
 * later restyle cannot quietly reintroduce nested widgets.
 */
const WIDGET_ROLES = new Set([
  "button",
  "link",
  "checkbox",
  "radio",
  "switch",
  "tab",
  "menuitem",
  "option",
  "slider",
  "treeitem",
  "spinbutton",
  "textbox",
  "combobox",
  "searchbox",
  "scrollbar",
  "progressbar",
  "meter",
]);

describe("review-11 a11y: one keyboard stop, descriptive nodes", () => {
  it("gives no node a widget role or tabindex, so nothing interactive nests", () => {
    const tree = buildKindShowcase();
    const host = render(tree, { selectedId: tree.root });
    const nodes = [...elementsByNodeId(host).values()];
    expect(nodes.length).toBeGreaterThan(10);
    for (const node of nodes) {
      expect(node.getAttribute("role")).toBe("math");
      expect(node.getAttribute("tabindex")).toBeNull();
      expect(WIDGET_ROLES.has(node.getAttribute("role") ?? "")).toBe(false);
    }
  });

  it("keeps the surface as the single authoring landmark", () => {
    const host = render(buildKindShowcase(), { selectedId: "frac" });
    expect(host.getAttribute("role")).toBe("group");
    expect(host.getAttribute("aria-label")).toBe("Structure editor");
    const landmarks = host
      .descendants()
      .filter((element) => {
        const role = element.getAttribute("role");
        return role !== null && role !== "math";
      });
    expect(landmarks).toEqual([]);
  });

  it("keeps individual structural names and marks exactly one selection", () => {
    const tree = buildQuadratic();
    const rendered = elementsByNodeId(render(tree, { selectedId: "frac" }));
    const current = [...rendered.values()].filter(
      (element) => element.getAttribute("aria-current") === "true",
    );
    expect(current).toHaveLength(1);
    expect(current[0].dataset.nodeId).toBe("frac");
    for (const node of Object.values(tree.nodes)) {
      expect(rendered.get(node.id)?.getAttribute("aria-label"), node.id).toBe(
        nodeLabelInPlace(tree, node),
      );
    }
  });
});
