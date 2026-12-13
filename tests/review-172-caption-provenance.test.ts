/// <reference types="vite/client" />
/**
 * Pass 172 (keyboard/focus audit with real browser interaction): the caption
 * under the Equation heading described the demo curve after an edit that made
 * the document stop being a readable quadratic.
 *
 * Baseline measured in real Chromium (Playwright) against the built bundle:
 * focus the equation, descend to the exponent of the squared term, press F,
 * type 7 and Enter. The rendered tree, the graph fallback notice and the W
 * read-out all said "... to the power of 7", while `#expression-summary` still
 * read "y = x² - 5x + 6" and `#equation-status` still read "Quadratic demo".
 * The cause is the same structural fallback pass 77 handled for a cleared
 * document: `buildGraphModel` returns the published demo coefficients (and the
 * demo `expression` string) whenever the author's tree is not a readable
 * quadratic, and the caption reused that string as if it were the author's.
 *
 * Evidence class: module-level and source-wiring assertions. Browser paint,
 * screen-reader delivery and keyboard behaviour of this path are NOTRUN here
 * (they were measured manually in the audit; see decision.txt).
 */
import { describe, expect, it } from "vitest";
import mainSource from "../src/main.ts?raw";
import { createAppState, reduce } from "../src/ui/app";
import { buildGraphModel, equationCaption, GRAPH_DEMO_EXPRESSION } from "../src/ui/view";

const demo = createAppState();

/** The squared-term exponent, found by kind so ids stay the app's business. */
const supId = Object.entries(demo.tree.nodes).find(([, node]) => node.kind === "Sup")?.[0];

/** Demo document with the exponent of x² changed from 2 to 7. */
const nonQuadratic = reduce(demo, { type: "set-value", value: "7", nodeId: supId! }).state;

describe("review-172: the caption names the demo curve only when the graph does", () => {
  it("documents the fallback the caption has to survive", () => {
    expect(supId).toBeTruthy();
    // The edit is real: the exponent now reads 7, so the document is not a
    // quadratic and the graph falls back to the published demo curve.
    expect(nonQuadratic.tree.nodes[supId!]?.value).toBe("7");
    const model = buildGraphModel(nonQuadratic.tree);
    expect(model.source).toBe("demo");
    expect(model.expression).toBe(GRAPH_DEMO_EXPRESSION);
  });

  it("refuses to caption the demo as the author's equation", () => {
    const model = buildGraphModel(nonQuadratic.tree);
    const caption = equationCaption({
      expression: model.expression,
      blank: false,
      piecewise: false,
      source: model.source,
    });
    // The demo string may only appear next to the words that mark it as the
    // demo, and the eyebrow must never claim the edited document is quadratic.
    expect(caption.summary).toContain("not a quadratic");
    expect(caption.summary).toContain(model.expression);
    expect(caption.status).toBe("Not a quadratic · demo graph");
    expect(caption.status).not.toContain("Quadratic demo");
  });

  it("still captions a readable authored quadratic exactly as before", () => {
    const model = buildGraphModel(demo.tree);
    expect(model.source).toBe("document");
    expect(
      equationCaption({
        expression: model.expression,
        blank: false,
        piecewise: false,
        source: model.source,
      }),
    ).toEqual({ summary: "y = x² - 5x + 6", status: "Quadratic demo" });
  });

  it("keeps the blank and piecewise branches independent of source", () => {
    const model = buildGraphModel(demo.tree);
    expect(
      equationCaption({
        expression: model.expression,
        blank: true,
        piecewise: false,
        source: "demo",
      }).status,
    ).toBe("Empty equation");
    expect(
      equationCaption({
        expression: model.expression,
        blank: false,
        piecewise: true,
        source: "demo",
      }).status,
    ).toBe("Piecewise example · sound withheld");
    // The new field is optional, and omitting it keeps the old behaviour so a
    // caller that has not been taught about provenance cannot regress.
    expect(
      equationCaption({ expression: model.expression, blank: false, piecewise: false }).status,
    ).toBe("Quadratic demo");
  });

  it("is wired to the graph model's own provenance in main.ts", () => {
    const call = mainSource.slice(mainSource.indexOf("equationCaption({"));
    const body = call.slice(0, call.indexOf("})"));
    expect(body).toContain("source: graphModel.source");
  });
});
