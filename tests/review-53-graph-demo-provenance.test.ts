import { describe, expect, it } from "vitest";
import { buildBlank, buildQuadratic, createTree, insertChild } from "../src/core/tree";
import type { StaveTree } from "../src/core/types";
import {
  QUADRATIC_DEMO,
  readAuthoredQuadratic,
  readQuadraticFromTree,
} from "../src/ui/graph";
import { GRAPH_FALLBACK_NOTICE, buildGraphModel } from "../src/ui/view";

function reaction(): StaveTree {
  let t = createTree({ id: "rxn", kind: "Row", pack: "chem" });
  t = insertChild(t, "rxn", { id: "h", kind: "Term", pack: "chem", value: "H" });
  t = insertChild(t, "rxn", { id: "plus", kind: "Op", pack: "chem", value: "+" });
  t = insertChild(t, "rxn", { id: "o", kind: "Term", pack: "chem", value: "O" });
  return t;
}

describe("review-53: the graph never claims the demo curve is the author's", () => {
  it("marks the authored quadratic as coming from the document", () => {
    const model = buildGraphModel(buildQuadratic());
    expect(model.source).toBe("document");
    expect(model.coefficients).toEqual({ a: 1, b: -5, c: 6 });
    expect(GRAPH_FALLBACK_NOTICE).toContain("published demo");
    expect(GRAPH_FALLBACK_NOTICE).toContain("not your equation");
  });

  it("marks a chemistry reaction as demo-sourced, not a quadratic", () => {
    const tree = reaction();
    expect(readAuthoredQuadratic(tree)).toBeNull();
    // The long-standing reader still falls back; only the new source flag says so.
    expect(readQuadraticFromTree(tree)).toEqual(QUADRATIC_DEMO.coefficients);
    const model = buildGraphModel(tree);
    expect(model.source).toBe("demo");
    expect(model.expression).toBe("y = x² - 5x + 6");
    // The demo rows remain available, but the notice names them as demo.
    expect(GRAPH_FALLBACK_NOTICE).toContain(model.expression);
    expect(model.coordinateRows.map((row) => row.label)).toEqual([
      "Left root",
      "Vertex",
      "Right root",
      "Y intercept",
    ]);
  });

  it("marks a blank document as demo-sourced so the empty state can override it", () => {
    const model = buildGraphModel(buildBlank("algebra"));
    expect(model.source).toBe("demo");
    expect(readAuthoredQuadratic(buildBlank("algebra"))).toBeNull();
  });

  it("still reads an edited but valid quadratic from the document", () => {
    let t = createTree({ id: "root", kind: "Row", pack: "algebra" });
    t = insertChild(t, "root", { id: "lhs", kind: "Row", pack: "algebra" });
    t = insertChild(t, "lhs", { id: "x2", kind: "Term", pack: "algebra", value: "x" });
    t = insertChild(t, "x2", { id: "sup", kind: "Sup", pack: "algebra", value: "2" });
    t = insertChild(t, "root", { id: "eq", kind: "Op", pack: "algebra", value: "=" });
    t = insertChild(t, "root", { id: "rhs", kind: "Term", pack: "algebra", value: "4" });
    expect(buildGraphModel(t).source).toBe("document");
    expect(readAuthoredQuadratic(t)).toEqual({ a: 1, b: 0, c: 0 });
  });
});
