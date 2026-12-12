import { describe, expect, it } from "vitest";
import { buildQuadratic } from "../src/core/tree";
import {
  INSERTABLE_KINDS,
  PACK_OPTIONS,
  REGISTER_OPTIONS,
  SPEECH_MODE_OPTIONS,
  buildGraphModel,
  coordinateTable,
  formatQuadratic,
  hapticClassLabel,
  mirrorSnapshotModel,
  projectPoint,
  viewportFor,
} from "../src/ui/view";
import { QUADRATIC_DEMO } from "../src/ui/graph";
import type { MirrorMessage } from "../src/ui/state";

describe("C view: exact coordinate table", () => {
  it("shows the demo roots, vertex and intercept without rounding", () => {
    const rows = coordinateTable(QUADRATIC_DEMO.coefficients);
    expect(rows.map((row) => row.label)).toEqual([
      "Left root",
      "Vertex",
      "Right root",
      "Y intercept",
    ]);
    expect(rows.map((row) => row.x)).toEqual(["2", "2.5", "3", "0"]);
    expect(rows.map((row) => row.y)).toEqual(["0", "-0.25", "0", "6"]);
    for (const row of rows) {
      expect(row.speech).toBe(`${row.label}: x equals ${row.x}, y equals ${row.y}`);
    }
  });

  it("normalises negative zero and never prints NaN", () => {
    const rows = coordinateTable({ a: 0, b: 0, c: 0 });
    expect(rows.every((row) => !row.x.includes("NaN") && !row.y.includes("NaN"))).toBe(true);
    expect(rows.some((row) => row.x === "-0")).toBe(false);
  });
});

describe("C view: quadratic display", () => {
  it("formats the demo as a signed polynomial", () => {
    expect(formatQuadratic(QUADRATIC_DEMO.coefficients)).toBe("y = x² - 5x + 6");
    expect(formatQuadratic({ a: -1, b: 0, c: 0 })).toBe("y = -x²");
    expect(formatQuadratic({ a: 0, b: 0, c: 0 })).toBe("y = 0");
  });

  it("reads coefficients from the shared tree and falls back to the demo", () => {
    const model = buildGraphModel(buildQuadratic());
    expect(model.coefficients).toEqual(QUADRATIC_DEMO.coefficients);
    expect(model.points.length).toBeGreaterThan(10);
    expect(model.coordinateRows).toHaveLength(4);
    expect(model.viewport.xMin).toBeLessThan(model.viewport.xMax);
    expect(model.viewport.yMin).toBeLessThan(model.viewport.yMax);
  });
});

describe("C view: SVG projection", () => {
  const size = { width: 600, height: 360, padding: 20 };
  const viewport = { xMin: -1, xMax: 5, yMin: -2, yMax: 10 };

  it("maps the domain to padded edges with y pointing up", () => {
    const low = projectPoint({ x: -1, y: -2 }, viewport, size);
    const high = projectPoint({ x: 5, y: 10 }, viewport, size);
    expect(low.x).toBe(20);
    expect(low.y).toBe(340);
    expect(high.x).toBe(580);
    expect(high.y).toBe(20);
    const mid = projectPoint({ x: 2, y: 4 }, viewport, size);
    expect(mid.x).toBe(300);
    expect(mid.y).toBe(180);
  });

  it("builds a finite padded viewport and survives a flat range", () => {
    const viewport2 = viewportFor([
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ]);
    expect(Number.isFinite(viewport2.xMin)).toBe(true);
    expect(viewport2.xMin).toBeLessThan(viewport2.xMax);
    expect(viewport2.yMin).toBeLessThan(viewport2.yMax);
  });
});

describe("C view: labels and options", () => {
  it("offers every pack, register and speech mode exactly once", () => {
    expect(PACK_OPTIONS.map((option) => option.value)).toEqual(["algebra", "chem", "mech"]);
    expect(REGISTER_OPTIONS.map((option) => option.value)).toEqual(["terse", "standard", "verbose"]);
    expect(SPEECH_MODE_OPTIONS.map((option) => option.value)).toEqual([
      "instrument",
      "screen-reader",
      "off",
    ]);
    for (const options of [PACK_OPTIONS, REGISTER_OPTIONS, SPEECH_MODE_OPTIONS]) {
      expect(new Set(options.map((option) => option.value)).size).toBe(options.length);
      for (const option of options) {
        expect(option.label.length).toBeGreaterThan(0);
        expect(option.hint.length).toBeGreaterThan(0);
      }
    }
    expect(INSERTABLE_KINDS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(INSERTABLE_KINDS.map((kind) => kind.value)).size).toBe(INSERTABLE_KINDS.length);
  });

  it("names haptic classes and marks unknown ones as no cue", () => {
    expect(hapticClassLabel("frac-bar")).toContain("fraction bar");
    expect(hapticClassLabel("sup")).toContain("superscript");
    expect(hapticClassLabel("error")).toContain("error");
    expect(hapticClassLabel("not-a-class")).toBe("no structural cue");
  });

  it("turns a mirror message into a read-only snapshot", () => {
    const message: MirrorMessage = {
      type: "mirror",
      version: 1,
      tree: buildQuadratic(),
      cursorId: "sup2",
      speechLine: "exponent 2",
      hapticClass: "sup",
      register: "standard",
      pack: "algebra",
      issueCount: 0,
    };
    const snapshot = mirrorSnapshotModel(message);
    expect(snapshot.speechLine).toBe("exponent 2");
    expect(snapshot.cursorLabel).toContain("exponent 2");
    expect(snapshot.hapticLabel).toContain("superscript");
    expect(snapshot.issueLabel).toBe("No issues");
    expect(snapshot.nodeCount).toBe(13);
    expect(snapshot.packLabel).toBe("Algebra");
    expect(JSON.stringify(snapshot)).not.toMatch(/https?:\/\//);
  });
});
