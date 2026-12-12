import { describe, expect, it } from "vitest";
import { buildQuadratic } from "../src/core/tree";
import { toLaTeX, toMathML, toAltText } from "../src/core/export";
import { readQuadraticFromTree } from "../src/ui/graph";

describe("A single coefficient for the editor, exports and graph", () => {
  it("never emits an extra factor of five before the fraction", () => {
    const t = buildQuadratic();
    expect(toLaTeX(t)).toContain(String.raw`-x\frac{5}{1}`);
    expect(toAltText(t)).not.toMatch(/5x\s+fraction/i);
    expect((toMathML(t).match(/<mn>5<\/mn>/g) ?? [])).toHaveLength(1);
    expect(readQuadraticFromTree(t)).toEqual({a:1,b:-5,c:6});
  });
  it("derives the graph from both operands of the coefficient", () => {
    const t = buildQuadratic();
    t.nodes.num.value = "7";
    expect(readQuadraticFromTree(t).b).toBe(-7);
    t.nodes.den.value = "2";
    expect(readQuadraticFromTree(t).b).toBe(-3.5);
    expect(toLaTeX(t)).toContain(String.raw`\frac{7}{2}`);
  });
});
