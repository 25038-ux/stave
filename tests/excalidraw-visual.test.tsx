// Pass 35 (marker: excalidraw-visual) — opt-in, read-only-by-default whiteboard.
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import {
  EXCALIDRAW_VISUAL_MARKER,
  ELEMENT_COUNT_KEY,
  autoFigureSketch,
  elementsFromScene,
  isReadOnlyByDefault,
  parseVoiceSketchRequest,
  resolveViewMode,
  sketchToText,
  type SketchElement,
} from "../src/ui/excalidraw-visual";
import { ExcalidrawVisual } from "../src/ui/excalidraw-visual";

const sketch: SketchElement[] = [
  { id: "a", type: "rectangle", x: 10, y: 20, width: 120, height: 70 },
  { id: "b", type: "arrow", x: 130, y: 55, points: [[0, 0], [80, 0]] },
  { id: "c", type: "text", x: 20, y: 30, text: "area = 6" },
  { id: "d", type: "ellipse", x: 200, y: 10, width: 60, height: 60 },
  { id: "e", type: "freedraw", points: [[0, 0], [10, 5], [20, 12]] },
  { id: "f", type: "line", x: 0, y: 0, points: [[0, 0], [0, 40]] },
];

describe("excalidraw-visual conversion and gating", () => {
  it("exposes the completion marker", () => {
    expect(EXCALIDRAW_VISUAL_MARKER).toBe("excalidraw-visual");
  });

  it("converts every sketch element to one accessible text line", () => {
    const lines = sketchToText(sketch);
    expect(lines).toHaveLength(sketch.length);
    expect(lines.join("\n")).toContain("Rectangle, 120 by 70");
    expect(lines.join("\n")).toContain("Arrow");
    expect(lines.join("\n")).toContain('Text: "area = 6"');
    expect(lines.join("\n")).toContain("Ellipse");
    expect(lines.join("\n")).toContain("Freehand line, 3 points");
    expect(lines.join("\n")).toContain("Line");
  });

  it("reads elements from an Excalidraw scene (appState.collaborators soup) and tolerates garbage", () => {
    const elements = elementsFromScene({
      elements: [...sketch, { id: "z", type: "diamond", width: 40, height: 40 }, { bogus: true }, null],
    });
    expect(elements).toHaveLength(sketch.length + 1);
    expect(sketchToText(elements).at(-1)).toContain("Diamond, 40 by 40");
    expect(elementsFromScene(null)).toEqual([]);
    expect(elementsFromScene({ elements: "nope" })).toEqual([]);
    expect(elementsFromScene(sketch)).toHaveLength(sketch.length);
  });

  it("reports an empty sketch as a plain sentence, not an empty list", () => {
    expect(sketchToText([])).toEqual(["The sketch is empty."]);
  });

  it("is read-only by default; only an explicit edit request unlocks drawing", () => {
    expect(isReadOnlyByDefault()).toBe(true);
    expect(resolveViewMode()).toBe("view");
    expect(resolveViewMode({})).toBe("view");
    expect(resolveViewMode({ readOnly: true, edit: true })).toBe("view");
    expect(resolveViewMode({ edit: true })).toBe("edit");
    expect(resolveViewMode({ readOnly: false, edit: true })).toBe("edit");
  });

  it("is opt-in: renders nothing until explicitly opened, and stays closed without a flag", () => {
    expect(renderToStaticMarkup(React.createElement(ExcalidrawVisual, {}))).toBe("");
    const closed = renderToStaticMarkup(
      React.createElement(ExcalidrawVisual, { open: false, sketch }),
    );
    expect(closed).toBe("");
  });

  it("renders the text alternative as an equal list and never covers the orb", () => {
    const html = renderToStaticMarkup(
      React.createElement(ExcalidrawVisual, { open: true, sketch, label: "Triangle area sketch" }),
    );
    expect(html).toContain(EXCALIDRAW_VISUAL_MARKER);
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Triangle area sketch"');
    expect(html).toMatch(/<ul[^>]*aria-label="Sketch elements"/);
    expect(html).toContain("Rectangle, 120 by 70");
    expect(html).toMatch(/<li>Text: (?:"|&quot;)area = 6(?:&quot;|")<\/li>/);
    expect(html).toContain("read-only");
    // positioned in flow inside the Tools/visual layer, never fixed over the orb
    expect(html).not.toMatch(/position:\s*fixed/i);
  });

  it("parses the voice request and only opens on an explicit sketch ask", () => {
    expect(parseVoiceSketchRequest("draw a diagram of a triangle")).toBe("draw a diagram of a triangle");
    expect(parseVoiceSketchRequest("show me a sketch of the graph")).toBe("sketch of the graph");
    expect(parseVoiceSketchRequest("open the whiteboard")).toBe("whiteboard");
    expect(parseVoiceSketchRequest("what is a derivative")).toBeNull();
  });

  it("auto figure produces a read-only sketch whose alternative names the figure", () => {
    const { sketch, alternative } = autoFigureSketch("number-line");
    expect(sketch.length).toBeGreaterThan(0);
    expect(alternative).toMatch(/number line/i);
    expect(alternative).toContain("auto figure");
    expect(sketchToText(sketch).join(" ")).toContain("Rectangle");
    expect(ELEMENT_COUNT_KEY).toBe("data-excalidraw-element-count");
  });
});

// keep the mocked package seam honest: the component loads @excalidraw/excalidraw lazily
declare const require: (id: string) => any;

describe("excalidraw-visual lazy package seam", () => {
  it("does not import the excalidraw package at module scope", () => {
    // node builtins are not in the sandbox tsconfig types; require is available at runtime (vitest)
    const nodeFs = require("node:fs");
    const src = nodeFs.readFileSync(
      new URL("../src/ui/excalidraw-visual.tsx", import.meta.url),
      "utf8",
    );
    expect(src).toMatch(/import\(\s*["']@excalidraw\/excalidraw["']\s*\)/);
    expect(src).not.toMatch(/^import\s+.*@excalidraw\/excalidraw/m);
    expect(src).not.toMatch(/^import\s+["']@excalidraw\/excalidraw.*\.css/m);
    expect(src).not.toMatch(/https?:\/\//);
  });
});


// PASS 35 regression: the Tools/visual layer seam must stay opt-in and must not
// short-circuit the read-only default when a sketch is opened by voice or action.
describe("excalidraw-visual opt-in and clearing contract", () => {
  it("keeps the read-only banner and the element count in the open panel", () => {
    const html = renderToStaticMarkup(
      React.createElement(ExcalidrawVisual, { open: true, sketch, label: "Sketch" }),
    );
    expect(html).toContain(`${ELEMENT_COUNT_KEY}="${sketch.length}"`);
    expect(html).toContain("read-only");
    expect(html).toContain("aria-live");
  });

  it("unlocks editing only when the explicit edit request is passed through", () => {
    expect(resolveViewMode({ edit: true })).toBe("edit");
    const html = renderToStaticMarkup(
      React.createElement(ExcalidrawVisual, {
        open: true,
        sketch,
        label: "Sketch",
        edit: true,
      }),
    );
    expect(html).not.toContain("read-only");
  });

  it("is self-clearing: an open panel with no elements still announces emptiness", () => {
    const html = renderToStaticMarkup(
      React.createElement(ExcalidrawVisual, { open: true, sketch: [], label: "Sketch" }),
    );
    expect(html).toContain("The sketch is empty.");
    expect(html).toContain(`${ELEMENT_COUNT_KEY}="0"`);
  });

  it("keeps the excalidraw-visual marker inside the source module", () => {
    const nodeFs = require("node:fs");
    const src: string = nodeFs.readFileSync(
      new URL("../src/ui/excalidraw-visual.tsx", import.meta.url),
      "utf8",
    );
    expect(src).toContain("excalidraw-visual");
    expect(src).not.toMatch(/position:\s*fixed/i);
  });
});
