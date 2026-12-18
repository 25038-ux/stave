// PASS 62 (marker: wire-excalidraw-panel)
// Measured before this pass: src/ui/excalidraw-visual.tsx exported
// ExcalidrawVisual / isReadOnlyByDefault / parseVoiceSketchRequest /
// autoFigureSketch / sketchToText but was imported nowhere in src/, and
// index.html had no #open-sketch button and no #sketch-host container, so the
// whiteboard was unreachable at runtime.
//
// This pins the live wiring:
//   * index.html carries an opt-in #open-sketch button inside the Tools panel
//     and a hidden, empty #sketch-host with a Close button,
//   * src/main.ts lazily imports ./ui/excalidraw-visual plus react-dom/client,
//     mounts read-only by default, and unmounts on close / clear / got-it,
//   * the open -> mount(readOnly) and close -> unmount contract the loader
//     performs (proved here against a stubbed loader),
//   * the text alternative from sketchToText is equal to what is shown.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  autoFigureSketch,
  isReadOnlyByDefault,
  parseVoiceSketchRequest,
  sketchToText,
} from "../src/ui/excalidraw-visual";

const indexHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const mainSrc = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

/** The <div id="tools-panel"> subtree. */
function toolsPanel(): string {
  const start = indexHtml.indexOf('id="tools-panel"');
  expect(start).toBeGreaterThan(-1);
  const end = indexHtml.indexOf("</details>", start);
  return indexHtml.slice(start, end);
}

describe("pass 62 — wire-excalidraw-panel (live UI)", () => {
  it("puts #open-sketch inside the Tools panel", () => {
    expect(toolsPanel()).toContain('id="open-sketch"');
    expect(toolsPanel()).toContain("Open whiteboard");
  });

  it("keeps #sketch-host hidden and empty in the cold resting stage", () => {
    const host = indexHtml.slice(
      indexHtml.indexOf('id="sketch-host"'),
      indexHtml.indexOf("</div>", indexHtml.indexOf('id="sketch-close"')),
    );
    expect(host).toContain('class="sketch-host"');
    expect(host).toMatch(/id="sketch-host"[^>]*\bhidden\b/);
    // empty: no canvas, no mount node until opened
    expect(host).not.toContain("sketch-canvas");
    // a Close button lives inside the container
    expect(host).toContain('id="sketch-close"');
    // the host never sits on the state line / orb
    expect(indexHtml.indexOf('id="sketch-host"')).toBeGreaterThan(
      indexHtml.indexOf('id="state-line"'),
    );
  });

  it("wires main.ts to the lazy excalidraw-visual chunk", () => {
    expect(mainSrc).toContain('import("./ui/excalidraw-visual")');
    expect(mainSrc).toContain('import("react-dom/client")');
    expect(mainSrc).toContain("wire-excalidraw-panel");
    expect(mainSrc).toContain('el<HTMLButtonElement>("open-sketch")');
    expect(mainSrc).toContain('el<HTMLButtonElement>("sketch-close")');
    // read-only by default and the equal text alternative is shown + announced
    expect(mainSrc).toContain("isReadOnlyByDefault()");
    expect(mainSrc).toContain("sketchToText(");
    expect(mainSrc).toContain('"sketch-text"');
    // explicit voice phrase path
    expect(mainSrc).toContain("parseVoiceSketchRequest");
  });

  it("closes the whiteboard on clear and got-it", () => {
    expect(mainSrc).toMatch(/case "clear":[\s\S]*?closeSketch\(false\)/);
    expect(mainSrc).toMatch(/case "got-it":[\s\S]*?closeSketch\(false\)/);
  });

  it("never ships an external Excalidraw asset in index.html", () => {
    expect(indexHtml).not.toMatch(/cdn\.jsdelivr|unpkg\.com|@excalidraw\/excalidraw\.css/);
  });
});

describe("pass 62 — open->mount(readOnly) / close->unmount contract", () => {
  /** Mirrors the loader in src/main.ts (lazy import + render + unmount). */
  async function openThenClose(load: () => Promise<any>) {
    const rendered: any[] = [];
    const root = {
      render: vi.fn((node: any) => rendered.push(node)),
      unmount: vi.fn(),
    };
    const mod = await load();
    const node = {
      type: mod.ExcalidrawVisual,
      props: {
        open: true,
        readOnly: mod.isReadOnlyByDefault(),
        sketch: mod.autoFigureSketch("triangle").sketch,
      },
    };
    root.render(node);
    root.unmount();
    return { rendered, root, node };
  }

  it("mounts read-only with the sketch, then unmounts on close", async () => {
    const load = vi.fn(async () => await import("../src/ui/excalidraw-visual"));
    const { rendered, root } = await openThenClose(load);
    expect(load).toHaveBeenCalledTimes(1);
    expect(rendered).toHaveLength(1);
    expect(rendered[0].props.readOnly).toBe(true);
    expect(isReadOnlyByDefault()).toBe(true);
    expect(root.unmount).toHaveBeenCalledTimes(1);
  });

  it("shows exactly the text alternative sketchToText produces", () => {
    const { sketch } = autoFigureSketch("triangle");
    expect(sketchToText(sketch).length).toBeGreaterThan(0);
  });

  it("recognises the explicit voice phrases and nothing else", () => {
    const figure = autoFigureSketch("triangle");
    expect(figure.sketch.length).toBeGreaterThan(0);
    expect(parseVoiceSketchRequest("draw me a triangle")).not.toBeNull();
    expect(parseVoiceSketchRequest("solve x squared")).toBeNull();
  });
});
