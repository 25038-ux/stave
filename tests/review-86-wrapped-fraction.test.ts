import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAppState, reduce } from "../src/ui/app";
import {
  buildQuadratic,
  findNode,
  getDepth,
  insertChild,
  validateTreeInvariants,
  wrapChild,
} from "../src/core/tree";
import { validateDocument } from "../src/core/validate";
import { toAltText, toLaTeX, toMathML } from "../src/core/export";
import { renderMath } from "../src/ui/math";

/**
 * Pass 86 (feature discovery, F042-1 "Depth-Intensity Bracket Cue" reviewed and
 * re-framed as an engineering proxy; see decision.txt).
 *
 * Surveying the structure editor turned up a correctness gap rather than a
 * cosmetic one. The demo holds `frac` with numerator `num` (5) and denominator
 * `den` (1). Selecting `den` and pressing the palette's Frac control ran
 * `insertionParent`, which for a non-container returns the node's parent — the
 * fraction — and `insertChild` appends. The fraction then had three children.
 *
 * Everything downstream reads only the first two:
 *   - `renderNode` destructures `const [top, bottom] = children` (src/ui/math.ts)
 *   - `toMathML` / `toLaTeX` / `toAltText` read `kids[0]` and `kids[1]`
 *     (src/core/export.ts)
 * so the inserted fraction, its two scaffolded terms and the structural cursor
 * were all invisible: the surface still showed "5 over 1" while validation
 * reported "needs exactly a numerator and a denominator", operand labels
 * degraded to "operand", and the DOM contained no element carrying
 * `aria-activedescendant`'s target id.
 *
 * The fix keeps nesting authorable by wrapping: the selected operand becomes
 * the new node's first argument, so the slot count stays valid and the authored
 * value survives. These tests pin the tree contract, the three exporters and the
 * reducer's announcement. Browser rendering, axe and assistive-technology output
 * remain the measured-in-one-Chromium numbers recorded in decision.txt, not a
 * screen-reader evaluation.
 */

const FRAC = { type: "insert", kind: "Frac" } as const;

describe("review 86: wrapping an operand keeps a fraction two-slot", () => {
  it("wrapChild adopts the child in its own slot and stays structurally valid", () => {
    const before = buildQuadratic();
    const after = wrapChild(before, "den", { id: "inner", kind: "Frac", pack: "algebra" });

    expect(findNode(after, "frac")?.children).toEqual(["num", "inner"]);
    expect(findNode(after, "inner")?.children).toEqual(["den"]);
    expect(findNode(after, "den")?.parent).toBe("inner");
    expect(validateTreeInvariants(after).errors).toEqual([]);
    // The original tree is untouched: the helper is pure.
    expect(findNode(before, "frac")?.children).toEqual(["num", "den"]);
    expect(findNode(before, "den")?.parent).toBe("frac");
  });

  it("inserting a fraction at the denominator nests it instead of overfilling", () => {
    const start = createAppState({ tree: buildQuadratic(), cursorId: "den" });
    const result = reduce(start, FRAC);
    const tree = result.state.tree;

    const outer = findNode(tree, "frac");
    expect(outer?.children).toHaveLength(2);

    const inner = findNode(tree, outer!.children[1]);
    expect(inner?.kind).toBe("Frac");
    // The authored denominator value is preserved as the inner numerator.
    expect(findNode(tree, inner!.children[0])?.value).toBe("1");
    expect(findNode(tree, inner!.children[1])?.kind).toBe("Term");
    expect(validateTreeInvariants(tree).errors).toEqual([]);
  });

  it("reports no fraction arity warning and no lost node after the wrap", () => {
    const start = createAppState({ tree: buildQuadratic(), cursorId: "den" });
    const tree = reduce(start, FRAC).state.tree;

    const issues = validateDocument(tree).issues;
    expect(issues.some((issue) => /exactly a numerator and a denominator/i.test(issue.message))).toBe(
      false,
    );

    // Every node is still reachable from the root: the wrap moved nothing out.
    const reached = new Set<string>();
    const walk = (id: string): void => {
      reached.add(id);
      findNode(tree, id)?.children.forEach(walk);
    };
    walk(tree.root);
    expect(reached.size).toBe(Object.keys(tree.nodes).length);
  });

  it("keeps the nested fraction in all three exporters", () => {
    const start = createAppState({ tree: buildQuadratic(), cursorId: "den" });
    const tree = reduce(start, FRAC).state.tree;

    expect(toMathML(tree)).toContain(
      "<mfrac><mrow><mn>1</mn></mrow><mrow><mn>1</mn></mrow></mfrac>",
    );
    expect(toLaTeX(tree)).toContain("\\frac{5}{\\frac{1}{1}}");
    const alt = toAltText(tree);
    expect(alt).toContain(
      "fraction numerator 5 over denominator fraction numerator 1 over denominator 1 end fraction end fraction",
    );
  });

  it("announces the wrap and lands the cursor on the new empty slot", () => {
    const start = createAppState({ tree: buildQuadratic(), cursorId: "den" });
    const result = reduce(start, FRAC);

    expect(result.announcement?.text ?? "").toMatch(/^Fraction wrapped around the denominator term 1\./);
    // The spoken line describes the new position, not the stale one: the cursor
    // lands on the newly scaffolded denominator of the inner fraction.
    expect(result.state.speechLine).toContain("depth 5, inside fraction, as the denominator");
    const cursorNode = findNode(result.state.tree, result.state.cursor.nodeId);
    expect(cursorNode?.value).toBe("1");
    // The cursor sits inside the new fraction's denominator slot.
    const parent = cursorNode?.parent ? findNode(result.state.tree, cursorNode.parent) : undefined;
    expect(parent?.kind).toBe("Frac");
    // `den` moved one level deeper inside the new fraction; the new denominator
    // sits beside it in the same slot level.
    expect(getDepth(result.state.tree, cursorNode!.id)).toBe(getDepth(result.state.tree, "den"));
  });

  it("wrapping is a single undoable edit", () => {
    const start = createAppState({ tree: buildQuadratic(), cursorId: "den" });
    const edited = reduce(start, FRAC).state;
    expect(edited.tree).not.toBe(start.tree);

    const undone = reduce(edited, { type: "undo" }).state.tree;
    expect(findNode(undone, "frac")?.children).toEqual(["num", "den"]);
    expect(findNode(undone, "den")?.parent).toBe("frac");
  });

  it("refuses to append a third operand when the selection is the whole fraction", () => {
    const start = createAppState({ tree: buildQuadratic(), cursorId: "num" });
    // Selecting the fraction itself routes the insertion into the numerator's
    // parent, i.e. back into the full fraction: that must not append either.
    const state = { ...start, cursor: { ...start.cursor, nodeId: "frac" } };
    const result = reduce(state, FRAC);
    expect(findNode(result.state.tree, "frac")?.children).toHaveLength(2);
  });
});

type StubChild = StubElement | { text: string };

class StubElement {
  readonly tag: string;
  id = "";
  className = "";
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

  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null;
  }

  querySelectorAll(selector: string): StubElement[] {
    const attr = selector.replace(/[[\]]/g, "").split("=")[0];
    return this.descendants().filter((el) => el.attributes[attr] !== undefined);
  }

  querySelector(selector: string): StubElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  append(...nodes: StubChild[]): void {
    this.kids.push(...nodes);
  }

  get children(): StubChild[] {
    return this.kids;
  }

  descendants(): StubElement[] {
    const out: StubElement[] = [];
    for (const kid of this.kids) {
      if (kid instanceof StubElement) out.push(kid, ...kid.descendants());
    }
    return out;
  }
}

const globalScope = globalThis as unknown as Record<string, unknown>;
const originalDocument = globalScope.document;

beforeEach(() => {
  globalScope.document = {
    createElement: (tag: string) => new StubElement(tag),
    createTextNode: (text: string) => ({ text }),
  };
});

afterEach(() => {
  globalScope.document = originalDocument;
});

describe("review 86: the renderer never drops a fraction operand", () => {
  it("draws a surplus third child instead of discarding it", () => {
    // A legacy document saved in the old shape: three children in one fraction.
    let tree = buildQuadratic();
    tree = insertChild(tree, "frac", { id: "legacy", kind: "Term", pack: "algebra", value: "7" });

    const root = renderMath(tree, { idPrefix: "expr" }) as unknown as StubElement;
    const rendered = root.descendants().filter((el) => el.className.includes("m-node"));
    expect(rendered).toHaveLength(Object.keys(tree.nodes).length);

    const surplus = root.descendants().find((el) => el.className.includes("m-unplaced"));
    expect(surplus?.dataset.unplaced).toBe("true");
    expect(surplus?.descendants().some((el) => el.dataset.nodeId === "legacy")).toBe(true);
  });

  it("keeps the two-slot shape unchanged for a normal fraction", () => {
    const tree = buildQuadratic();
    const root = renderMath(tree, { idPrefix: "expr" }) as unknown as StubElement;
    expect(root.descendants().some((el) => el.className.includes("m-unplaced"))).toBe(false);
  });
});
