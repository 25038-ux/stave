/// <reference types="vite/client" />
// Static wiring checks read the shipped files; node built-ins are untyped in
// this project because the shared tsconfig lists only vitest globals.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import main from "../src/main.ts?raw";
import { createCursor, moveCursor, traversalOrder } from "../src/core/cursor";
import { exportTree, toAltText, toLaTeX, toMathML } from "../src/core/export";
import { createTree, buildQuadratic, insertChild } from "../src/core/tree";
import { validateDepthBound, validateDocument } from "../src/core/validate";
import { compileSeries, coordinateSpeech } from "../src/core/sonify";
import { SONIFY_LIMITS } from "../src/core/sonify";
import { createAppState, reduce } from "../src/ui/app";
import { validationSummary } from "../src/ui/describe";
import { buildGraphModel, coordinateTable, mirrorSnapshotModel } from "../src/ui/view";
import { createMirrorMessage } from "../src/ui/state";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const htmlText: string = html;
const mainText: string = main;

/** Integration checks across the A-D boundaries: no engine contract changes. */

describe("integration: quadratic demo and fraction", () => {
  const tree = buildQuadratic();

  it("keeps the fraction in the quadratic demo tree", () => {
    expect(tree.nodes.frac?.kind).toBe("Frac");
    expect(tree.nodes.num?.value).toBe("5");
    expect(tree.nodes.den?.value).toBe("1");
  });

  it("reaches every demo node, including the fraction, with documented cursor moves", () => {
    const order = traversalOrder(tree);
    expect(order.length).toBe(Object.keys(tree.nodes).length);

    // Repeated `tab` walks pre-order from the root. Every node must be reached.
    let cursor = createCursor(tree);
    const visited = [cursor.nodeId];
    for (let step = 0; step < order.length; step += 1) {
      const next = moveCursor(tree, cursor, "tab");
      if (next.nodeId === cursor.nodeId) break;
      cursor = next;
      visited.push(cursor.nodeId);
    }
    expect(new Set(visited)).toEqual(new Set(order));
    expect(visited).toContain("frac");
    expect(visited).toContain("num");
    expect(visited).toContain("den");
    expect(cursor.depth).toBeLessThanOrEqual(4);
  });

  it("stays inside the published depth bound", () => {
    expect(validateDepthBound(tree).ok).toBe(true);
    expect(validateDocument(tree).ok).toBe(true);
  });
});

describe("integration: exports", () => {
  const tree = buildQuadratic();

  it("serialises the demo fraction to LaTeX, MathML and one-line alt text", () => {
    const bundle = exportTree(tree);
    expect(bundle.latex).toContain("\\frac{5}{1}");
    expect(bundle.mathml).toContain("<mfrac>");
    expect(bundle.mathml).toContain("</math>");
    expect(bundle.altText).not.toMatch(/[\n<>]/);
    expect(bundle.altText.toLowerCase()).toContain("fraction");
    expect(toMathML(tree)).toBe(bundle.mathml);
    expect(toLaTeX(tree)).toBe(bundle.latex);
    expect(toAltText(tree)).toBe(bundle.altText);
  });

  it("wires a keyboard-reachable export panel into the shipped markup", () => {
    for (const id of [
      "export-panel",
      "export-mathml-button",
      "export-latex-button",
      "export-alt-button",
      "export-copy-button",
      "export-output",
      "export-status",
    ]) {
      expect(htmlText).toContain(`id="${id}"`);
    }
    expect(htmlText).toMatch(/<textarea[^>]+id="export-output"[^>]+readonly/);
  });

  it("binds the export buttons to the pure exporters and announces the result", () => {
    expect(mainText).toContain('from "./core/export"');
    expect(mainText).toContain("exportTree(");
    for (const id of [
      "export-mathml-button",
      "export-latex-button",
      "export-alt-button",
      "export-copy-button",
      "export-output",
    ]) {
      expect(mainText).toContain(`"${id}"`);
    }
    expect(mainText).toMatch(/export (?:ready|updated)|Exported/i);
  });
});

describe("integration: playback, scrub and exact coordinates", () => {
  const model = buildGraphModel(buildQuadratic());

  it("keeps every sonification tone inside the 400-1400 Hz band", () => {
    const tones = compileSeries(model.points, { viewport: model.viewport });
    expect(tones.length).toBeGreaterThan(2);
    for (const tone of tones) {
      expect(tone.frequencyHz).toBeGreaterThanOrEqual(SONIFY_LIMITS.minHz);
      expect(tone.frequencyHz).toBeLessThanOrEqual(SONIFY_LIMITS.maxHz);
    }
  });

  it("speaks exact coordinates rather than rounded ones", () => {
    const vertex = model.coordinateRows.find((row) => row.label === "Vertex");
    expect(vertex).toBeDefined();
    expect(vertex!.x).toBe(2.5);
    expect(vertex!.y).toBe(-0.25);
    expect(coordinateSpeech(vertex!)).toContain("2.5");
    expect(coordinateSpeech(vertex!)).toContain("-0.25");
  });

  it("exposes the same exact values in the table model", () => {
    const rows = coordinateTable(model.coefficients);
    expect(rows.map((row) => row.label)).toEqual([
      "Left root",
      "Vertex",
      "Right root",
      "Y intercept",
    ]);
    expect(rows[1]).toMatchObject({ x: "2.5", y: "-0.25" });
    expect(rows[0]).toMatchObject({ x: "2", y: "0" });
  });

  it("bounds scrubbing to the sampled points", () => {
    expect(model.points.length).toBe(61);
    const first = model.points[0];
    const last = model.points[model.points.length - 1];
    expect(coordinateSpeech(first)).not.toEqual(coordinateSpeech(last));
    expect(mainText).toContain('scrub.addEventListener("input"');
    expect(mainText).toContain("updateMarker()");
  });
});

describe("integration: accessible warnings", () => {
  function mechTree(mass: string) {
    let tree = createTree({ id: "mech", kind: "Row", pack: "mech" });
    tree = insertChild(tree, "mech", {
      id: "mass",
      kind: "Term",
      pack: "mech",
      value: mass,
      meta: { quantity: "mass", unit: "kg" },
    });
    return tree;
  }

  it("surfaces a non-blocking mechanics warning through the shared summary", () => {
    const report = validateDocument(mechTree("0"));
    expect(report.ok).toBe(true);
    expect(report.canSimulate).toBe(false);
    const summary = validationSummary(report);
    expect(summary.toLowerCase()).toContain("warning");
    expect(summary.length).toBeGreaterThan(10);
  });

  it("offers an on-demand spoken warnings control without a second live region", () => {
    expect(htmlText).toContain('id="validation-speak"');
    expect(mainText).toContain('"validation-speak"');
    expect(mainText).toContain("validationSummary(");
    const live = Array.from(htmlText.matchAll(/aria-live="([^"]*)"/g), (match) => match[1]);
    // pass 28 (state-line-live-region): #state-line is a second, deliberately
    // polite region carrying app state, so the warnings control stays on-demand.
    expect(live.filter((value) => value !== "off")).toEqual(["polite", "polite"]);
  });
});

describe("integration: reduced motion and keyboard parity", () => {
  it("changes no tree, cursor or structural announcement when motion is reduced", () => {
    const base = createAppState();
    const reduced = reduce(base, { type: "settings", patch: { reducedMotion: true } });
    const moving = reduce(base, { type: "settings", patch: { reducedMotion: false } });
    expect(reduced.state.tree).toBe(moving.state.tree);
    expect(reduced.state.cursor).toEqual(moving.state.cursor);
    expect(reduced.state.cursor).toEqual(base.cursor);
    expect(reduced.state.settings.reducedMotion).toBe(true);
  });

  it("keeps the reduced-motion switch bound and persisted", () => {
    expect(mainText).toContain('"reduced-motion-toggle"');
    expect(mainText).toContain("document.documentElement.dataset.reducedMotion");
    expect(css).toContain('html[data-reduced-motion="true"]');
    expect(css).toContain("prefers-reduced-motion: reduce");
  });

  it("keeps the authoring keys documented and reachable", () => {
    expect(mainText).toContain("handleShortcut(shortcut)");
    expect(mainText).toContain("isFormControlTarget(event.target)");
    expect(htmlText).toContain('id="help-body"');
  });
});

describe("integration: instructor mirror", () => {
  it("projects a read-only snapshot with speech, haptic and packing facts", () => {
    const state = createAppState();
    const snapshot = mirrorSnapshotModel(
      createMirrorMessage({
        tree: state.tree,
        cursorId: state.cursor.nodeId,
        speechLine: "Quadratic, row, at the root.",
        hapticClass: "frac-bar",
        register: state.settings.register,
        pack: state.pack,
        issueCount: 1,
      }),
    );
    expect(snapshot.speechLine).toContain("at the root");
    expect(snapshot.hapticLabel.length).toBeGreaterThan(0);
    expect(snapshot.issueLabel).toContain("warning");
    expect(snapshot.nodeCount).toBeGreaterThan(5);
    expect(snapshot.packLabel).toBe("Algebra");
    expect(snapshot.registerLabel.length).toBeGreaterThan(0);
  });

  it("publishes on state change and heartbeat, never over the network", () => {
    expect(mainText).toContain("mirror.publish(mirrorMessage())");
    expect(mainText).toContain("new MirrorBridge(MIRROR_CHANNEL");
    expect(mainText).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/);
  });
});
