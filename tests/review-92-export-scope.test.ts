/// <reference types="vite/client" />
/**
 * Pass 92: export can hand off the part under the cursor, not only the whole
 * document.
 *
 * Measured before this change (Playwright against `dist/`): with the cursor on
 * the denominator, the export panel had exactly one root choice - the document.
 * A presenter editing one fraction in the demo had to copy the full MathML and
 * trim it by hand to paste just that fraction into another document.
 *
 * This file pins the core handoff and the visible wiring. It does not claim a
 * human trial: the discoverability experiment in decision.txt is NOTRUN.
 */
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import { exportTree } from "../src/core/export";
import type { Node, StaveTree } from "../src/core/types";
import { createAppState, reduce } from "../src/ui/app";
import { exportForScope, scopePrefix } from "../src/ui/export-scope";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

const NS = 'xmlns="http://www.w3.org/1998/Math/MathML"';

/** Every MathML export must be one balanced `<math>` element. */
function assertWellFormedMathML(source: string, label: string): void {
  const tags = source.match(/<\/?[A-Za-z][^>]*>/g) ?? [];
  const stack: string[] = [];
  for (const tag of tags) {
    const name = /^<\/?([A-Za-z][\w:-]*)/.exec(tag)![1];
    if (tag.startsWith("</")) {
      const open = stack.pop();
      expect(open, `${label}: close ${name} matches ${open}`).toBe(name);
    } else if (!tag.endsWith("/>")) {
      stack.push(name);
    }
  }
  expect(stack, `${label}: unclosed tags`).toEqual([]);
  expect(source.match(/<math\b/g) ?? [], `${label}: one math root`).toHaveLength(1);
  expect(source.startsWith(`<math ${NS}`), `${label}: namespaced root`).toBe(true);
  expect(source, `${label}: no undefined`).not.toMatch(/undefined|NaN/);
}

describe("review-92 export scope: the cursor can be the export root", () => {
  it("leaves the whole-document export byte-identical", () => {
    const tree = createAppState().tree;
    const direct = exportTree(tree);
    const scoped = exportForScope(tree, "document", "den");
    expect(scoped.usedScope).toBe("document");
    expect(scoped.bundle).toEqual(direct);
    // The part option must not leak into the default path.
    expect(scoped.bundle.mathml).toContain("<mfrac>");
  });

  it("exports only the denominator when that is the cursor", () => {
    const tree = createAppState().tree;
    const denominator = tree.nodes.den.value!;
    const { bundle, usedScope } = exportForScope(tree, "part", "den");
    expect(usedScope).toBe("part");
    expect(bundle.mathml).toBe(
      `<math ${NS} display="inline"><mrow><mn>${denominator}</mn></mrow></math>`,
    );
    expect(bundle.latex).toBe(denominator);
    expect(bundle.altText).toBe(denominator);
    // The sibling numerator and the fraction wrapper stay behind.
    expect(bundle.mathml).not.toContain("mfrac");
    expect(bundle.latex).not.toContain("frac");
    expect(bundle.altText).not.toContain(tree.nodes.num.value!);
  });

  it("follows an edit: the part export is the value the author just set", () => {
    let state = createAppState();
    for (let i = 0; i < 3; i += 1) {
      state = reduce(state, { type: "scan-operand", direction: "next" }).state;
    }
    state = reduce(state, { type: "set-value", value: "7" }).state;
    expect(state.cursor.nodeId).toBe("num");
    const { bundle } = exportForScope(state.tree, "part", state.cursor.nodeId);
    expect(bundle.latex).toBe("7");
    expect(bundle.altText).toBe("7");
    expect(bundle.mathml).toBe(`<math ${NS} display="inline"><mrow><mn>7</mn></mrow></math>`);
  });

  it("agrees with the document export when the cursor is the root", () => {
    const tree = createAppState().tree;
    const part = exportForScope(tree, "part", tree.root).bundle;
    const whole = exportTree(tree);
    expect(part.mathml).toBe(whole.mathml);
    expect(part.latex).toBe(whole.latex);
    // The part text is the shared fragment; the document adds sentence case
    // and a full stop. Neither may change a word of the reading.
    const capitalised = whole.altText.charAt(0).toLowerCase() + whole.altText.slice(1);
    expect(`${part.altText}.`).toBe(capitalised);
  });

  it("falls back to the document for an id that is not in the tree", () => {
    const tree = createAppState().tree;
    const scoped = exportForScope(tree, "part", "gone");
    expect(scoped.usedScope).toBe("document");
    expect(scoped.bundle).toEqual(exportTree(tree));
  });

  it("keeps the requested display mode on a part export", () => {
    const tree = createAppState().tree;
    const part = exportForScope(tree, "part", "den", { display: "block" }).bundle.mathml;
    expect(part).toContain('display="block"');
    assertWellFormedMathML(part, "block part");
  });

  it("emits one well-formed math root for every node in the demo tree", () => {
    const tree = createAppState().tree;
    const ids = Object.keys(tree.nodes);
    expect(ids.length).toBeGreaterThanOrEqual(10);
    for (const id of ids) {
      const { bundle, usedScope } = exportForScope(tree, "part", id);
      expect(usedScope).toBe("part");
      assertWellFormedMathML(bundle.mathml, id);
      // A fragment must not carry the document's sentence punctuation.
      expect(bundle.altText).not.toMatch(/[.!?]$/);
      expect(bundle.altText.trim()).not.toBe("");
    }
  });

  it("keeps a nested part free of its ancestors", () => {
    const nodes: Node[] = [
      { id: "r", kind: "Row", parent: null, children: ["f", "s"] } as unknown as Node,
      { id: "f", kind: "Frac", parent: "r", children: ["num", "den"] } as unknown as Node,
      { id: "num", kind: "Term", parent: "f", value: "1", children: [] } as unknown as Node,
      { id: "den", kind: "Term", parent: "f", value: "2", children: [] } as unknown as Node,
      { id: "s", kind: "Root", parent: "r", children: ["inner"] } as unknown as Node,
      { id: "inner", kind: "Term", parent: "s", value: "x", children: [] } as unknown as Node,
    ];
    const map: Record<string, Node> = {};
    for (const node of nodes) map[node.id] = node;
    const tree: StaveTree = { root: "r", nodes: map };

    const part = exportForScope(tree, "part", "s").bundle;
    expect(part.mathml).toContain("<msqrt>");
    expect(part.mathml).not.toContain("mfrac");
    expect(part.latex).toBe("\\sqrt{x}");
    expect(part.altText).toBe("square root of x");
    assertWellFormedMathML(part.mathml, "sqrt part");
  });
});

describe("review-92 export scope: visible and keyboard-reachable choice", () => {
  it("offers a labelled radio group with the whole document chosen by default", () => {
    for (const id of ["export-scope-document", "export-scope-part"]) {
      const input = new RegExp(`<input[^>]+id="${id}"[^>]*>`).exec(html)?.[0] ?? "";
      expect(input, id).toContain('type="radio"');
      expect(input, id).toContain('name="export-scope"');
      expect(html, `${id} is labelled`).toMatch(new RegExp(`<label for="${id}">`));
    }
    const documentRadio = /<input[^>]+id="export-scope-document"[^>]*>/.exec(html)?.[0] ?? "";
    const partRadio = /<input[^>]+id="export-scope-part"[^>]*>/.exec(html)?.[0] ?? "";
    expect(documentRadio).toContain("checked");
    expect(partRadio).not.toContain("checked");
    expect(html).toMatch(/role="radiogroup" aria-label="Export scope"/);
  });

  it("styles the radio as a real control, not a hidden input", () => {
    expect(css).toMatch(/\.switch-row input\[type="radio"\]\s*\{[^}]*width:/);
  });

  it("wires both radios and keeps the status word in sync", () => {
    const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
    expect(main).toContain('"export-scope-document"');
    expect(main).toContain('"export-scope-part"');
    expect(main).toContain("setExportScope(\"part\")");
    expect(main).toContain("setExportScope(\"document\")");
    expect(scopePrefix("part")).toBe("Focused part. ");
    expect(scopePrefix("document")).toBe("");
  });
});
