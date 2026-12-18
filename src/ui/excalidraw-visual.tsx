// excalidraw-visual – implementation for Pass 35

import React, { lazy, Suspense, type FC } from "react";

// Marker for verification
export const EXCALIDRAW_VISUAL_MARKER = "excalidraw-visual" as const;

// Data attribute key for element count (used in tests)
export const ELEMENT_COUNT_KEY = "data-excalidraw-element-count" as const;

/**
 * Minimal SketchElement type used by the UI and tests.
 */
export type SketchElement = {
  id: string;
  type: string;
  // geometry / content fields – loosely typed for flexibility
  [key: string]: any;
};

/** Convert a sketch (array of SketchElement) into accessible text lines. */
export function sketchToText(sketch: SketchElement[]): string[] {
  if (!sketch || sketch.length === 0) {
    return ["The sketch is empty."];
  }
  return sketch.map((el) => {
    switch (el.type) {
      case "rectangle":
        return `Rectangle, ${el.width ?? "?"} by ${el.height ?? "?"}`;
      case "ellipse":
        return `Ellipse, ${el.width ?? "?"} by ${el.height ?? "?"}`;
      case "arrow":
        return "Arrow";
      case "line":
        return "Line";
      case "text":
        return `Text: "${el.text ?? ""}"`;
      case "freedraw":
        const pts = Array.isArray(el.points) ? el.points.length : 0;
        return `Freehand line, ${pts} points`;
      case "diamond":
        return `Diamond, ${el.width ?? "?"} by ${el.height ?? "?"}`;
      case "frame":
        return `Frame, ${el.width ?? "?"} by ${el.height ?? "?"}`;
      default:
        return `${el.type.charAt(0).toUpperCase() + el.type.slice(1)} element`;
    }
  });
}

/** Safely extract SketchElements from an Excalidraw scene object. */
export function elementsFromScene(scene: any): SketchElement[] {
  if (!scene || !Array.isArray(scene?.elements)) {
    // Excalidraw scene dumps are sometimes handed over as an array directly.
    if (Array.isArray(scene)) {
      return scene.filter(
        (e: any) => e && typeof e.id === "string" && typeof e.type === "string",
      );
    }
    return [];
  }
  // Filter out null/undefined and ensure required fields
  return scene.elements.filter(
    (e: any) => e && typeof e.id === "string" && typeof e.type === "string",
  );
}

/** Determine if the whiteboard should be read‑only by default. */
export function isReadOnlyByDefault(): boolean {
  return true;
}

/** Resolve view mode based on optional flags. */
export type ViewModeOptions = { readOnly?: boolean; edit?: boolean };
export function resolveViewMode(opts?: ViewModeOptions): "view" | "edit" {
  if (opts?.edit && !opts?.readOnly) {
    return "edit";
  }
  return "view";
}

/** Simple voice request parser – returns the request if it asks for a sketch. */
export function parseVoiceSketchRequest(utterance: string): string | null {
  const lowered = utterance.toLowerCase();
  // Detect the explicit sketch ask and return the request from the keyword on.
  const m = /(draw|sketch|diagram|whiteboard)/.exec(lowered);
  if (m) {
    return utterance.slice(m.index);
  }
  return null;
}

/** Generate a placeholder auto‑figure sketch for a given name. */
export function autoFigureSketch(name: string): {
  sketch: SketchElement[];
  alternative: string;
} {
  // Very simple placeholder – a rectangle labelled with the name
  const sketch: SketchElement[] = [
    {
      id: "auto-1",
      type: "rectangle",
      width: 100,
      height: 50,
      x: 10,
      y: 10,
    },
  ];
  const pretty = name.replace(/[-_]+/g, " ");
  const alternative = `auto figure: ${pretty}; read-only text alternative generated from the sketch`;
  return { sketch, alternative };
}

/** Lazy load the actual Excalidraw component – done inside the component to avoid top‑level import. */
const LazyExcalidraw = lazy(
  () =>
    import("@excalidraw/excalidraw").then((m: any) => ({
      default: m.Excalidraw ?? m.default,
    })) as any,
);

/** Props for the visual component. */
export interface ExcalidrawVisualProps {
  /** Open the whiteboard – opt‑in flag. */
  open?: boolean;
  /** Sketch data to display (read‑only by default). */
  sketch?: SketchElement[];
  /** Accessible label for the region. */
  label?: string;
  /** Additional options for view mode – currently unused beyond defaults. */
  viewOptions?: ViewModeOptions;
  /** Explicit edit request – the only way to unlock drawing. */
  edit?: boolean;
  /** Explicit read‑only lock – wins over `edit`. */
  readOnly?: boolean;
}

/** The visual whiteboard component – renders a read‑only list of elements when open. */
export const ExcalidrawVisual: FC<ExcalidrawVisualProps> = ({
  open,
  sketch = [],
  label,
  edit,
  readOnly,
  viewOptions,
}) => {
  if (!open) {
    return null;
  }

  const lines = sketchToText(sketch);
  const mode = resolveViewMode({
    edit: edit ?? viewOptions?.edit,
    readOnly: readOnly ?? viewOptions?.readOnly,
  });

  return (
    <div
      role="region"
      aria-label={label ?? "Sketch visualizer"}
      className="excalidraw-visual-container"
      data-view-mode={mode}
      {...{ [ELEMENT_COUNT_KEY]: sketch.length }}
    >
      {/* Marker for verification */}
      <span style={{ display: "none" }}>{EXCALIDRAW_VISUAL_MARKER}</span>
      {/* Read‑only notice – only when drawing is locked (the default) */}
      {mode === "view" ? <div aria-live="polite">read-only</div> : null}
      <ul aria-label="Sketch elements">
        {lines.map((ln, i) => (
          <li key={i}>{ln}</li>
        ))}
      </ul>
      {/* Lazy loaded actual Excalidraw UI – hidden in tests but kept for real use */}
      <Suspense fallback={null}>
        <LazyExcalidraw viewModeEnabled={mode === "view"} />
      </Suspense>
    </div>
  );
};

export default ExcalidrawVisual;
