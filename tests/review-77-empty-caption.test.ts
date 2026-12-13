/// <reference types="vite/client" />
/**
 * Pass 77 (feature discovery): the "Reads as" caption described the demo, not
 * the cleared document.
 *
 * Baseline measured in headless Chromium against `dist/` before this change:
 * press C to clear the editor, and `#expression-summary` still read
 * "y = x² - 5x + 6" with the eyebrow `#equation-status` reading "Quadratic
 * demo", while the graph panel at the same moment said "No graph yet: the
 * equation is empty." The cause is honest and structural: `buildGraphModel`
 * falls back to the published demo coefficients when the tree holds no
 * readable quadratic, so reuse of `graphModel.expression` for the caption
 * leaks the demo into an empty document.
 *
 * Evidence class: module-level, reducer-level and source-wiring assertions.
 * Browser paint and screen-reader delivery are NOTRUN here.
 */
import { describe, expect, it } from "vitest";
import mainSource from "../src/main.ts?raw";
import html from "../index.html?raw";
import { createAppState, reduce } from "../src/ui/app";
import { isBlankEquation } from "../src/ui/graph";
import { buildGraphModel, equationCaption, GRAPH_DEMO_EXPRESSION } from "../src/ui/view";

const demo = createAppState();

/** The state after the documented clear shortcut (C -> `new-document`). */
const cleared = reduce(demo, { type: "new-document" }).state;

describe("review-77: an empty equation is never captioned as the demo", () => {
  it("documents the fallback that made the caption necessary", () => {
    // The tree really is blank, and the graph model still carries the demo's
    // expression string. That is the fallback contract; only the caption has
    // to refuse to repeat it as if the author had written it.
    expect(isBlankEquation(cleared.tree)).toBe(true);
    expect(buildGraphModel(cleared.tree).source).toBe("demo");
    expect(buildGraphModel(cleared.tree).expression).toBe(GRAPH_DEMO_EXPRESSION);
  });

  it("names the empty state in both the caption and the eyebrow", () => {
    const model = buildGraphModel(cleared.tree);
    const caption = equationCaption({
      expression: model.expression,
      blank: isBlankEquation(cleared.tree),
      piecewise: false,
    });
    expect(caption.summary).toBe("nothing yet: the equation is empty");
    expect(caption.status).toBe("Empty equation");
    expect(caption.summary).not.toContain("x²");
    expect(caption.status).not.toContain("demo");
  });

  it("keeps the demo and edited labels for authored quadratics", () => {
    const demoModel = buildGraphModel(demo.tree);
    expect(
      equationCaption({
        expression: demoModel.expression,
        blank: isBlankEquation(demo.tree),
        piecewise: false,
      }),
    ).toEqual({ summary: "y = x² - 5x + 6", status: "Quadratic demo" });

    const edited = reduce(demo, { type: "set-value", value: "7", nodeId: "num" }).state;
    expect(
      equationCaption({
        expression: buildGraphModel(edited.tree).expression,
        blank: false,
        piecewise: false,
      }).status,
    ).toBe("Edited quadratic");
  });

  it("keeps the piecewise example's own eyebrow", () => {
    const caption = equationCaption({
      expression: "f(x) = -x when x < 0; x² when 0 ≤ x < 2; 6 when x ≥ 2",
      blank: false,
      piecewise: true,
    });
    expect(caption.status).toBe("Piecewise example · sound withheld");
    expect(caption.summary).toContain("f(x)");
  });

  it("is the only source of the visible caption in main.ts", () => {
    expect(mainSource).toContain("equationCaption({");
    expect(mainSource).toContain('el("expression-summary").textContent = caption.summary');
    expect(mainSource).toContain('el("equation-status").textContent = caption.status');
    // Guard the exact regression: the caption must not reuse the graph model's
    // expression string directly, because that string is the demo on a blank
    // document.
    expect(mainSource).not.toContain('el("expression-summary").textContent = graphModel.expression');
  });

  it("ships the caption elements the helper writes into", () => {
    expect(html).toContain('id="expression-summary"');
    expect(html).toContain('id="equation-status"');
  });
});
