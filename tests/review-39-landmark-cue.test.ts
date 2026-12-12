/// <reference types="vite/client" />
/**
 * Pass 38 / F018-2 (narrowed): exact named points now say what kind of landmark
 * they are, and confirm it with the encoder's existing vocabulary.
 *
 * Baseline, measured on the shipped build before this change: stepping `]`
 * through the demo quadratics spoke "Left root, x equals 2, y equals 0" — the
 * same sentence shape as "Y intercept", so nothing told a keyboard user the
 * curve *meets the axis* at that point, and "Vertex" never said minimum or
 * maximum. `intersection` was one of the five haptic classes in
 * src/core/haptic.ts and was fired by nothing in src/ui.
 *
 * Module-level evidence only: no device vibration and no listening test here.
 * The chip text was checked separately in headless Chromium against dist/.
 */
import { describe, expect, it } from "vitest";
import main from "../src/main.ts?raw";
import { compileEarcon } from "../src/core/sonify";
import { HAPTIC_CLASSES, HAPTIC_PATTERNS } from "../src/core/haptic";
import { QUADRATIC_DEMO, coordinateRows, stepNamedPoint } from "../src/ui/graph";
import type { CoordinateRow } from "../src/ui/graph";
import { landmarkCue, landmarkPhrase } from "../src/ui/landmark";
import { helpRows } from "../src/ui/describe";
import { Presenter } from "../src/ui/present";
import { SpeechPlayer } from "../src/core/speech";

const rows = coordinateRows(QUADRATIC_DEMO.coefficients);

function rowFor(label: string, source: CoordinateRow[] = rows): CoordinateRow {
  const row = source.find((candidate) => candidate.label === label);
  if (!row) throw new Error(`missing row ${label}`);
  return row;
}

describe("F018-2 landmark cues: the demo quadratics name every landmark", () => {
  it("calls both roots and the y intercept axis crossings with the intersection tick", () => {
    for (const label of ["Left root", "Right root"]) {
      const cue = landmarkCue(rowFor(label), QUADRATIC_DEMO.coefficients);
      expect(cue).toEqual({
        kind: "axis-crossing",
        haptic: "intersection",
        earcon: "intersection",
        phrase: "on the x-axis",
      });
    }
    expect(landmarkCue(rowFor("Y intercept"), QUADRATIC_DEMO.coefficients)).toEqual({
      kind: "axis-crossing",
      haptic: "intersection",
      earcon: "intersection",
      phrase: "on the y-axis",
    });
  });

  it("calls the opening-upwards vertex a minimum and gives it the rising earcon", () => {
    expect(landmarkCue(rowFor("Vertex"), QUADRATIC_DEMO.coefficients)).toEqual({
      kind: "turning-point",
      haptic: null,
      earcon: "minimum",
      phrase: "a minimum",
    });
  });

  it("says maximum, not minimum, when the parabola opens downwards", () => {
    // -(x - 2)(x - 3) = -x^2 + 5x - 6
    const down = { a: -1, b: 5, c: -6 };
    const downRows = coordinateRows(down);
    const cue = landmarkCue(rowFor("Vertex", downRows), down);
    expect(cue?.earcon).toBe("maximum");
    expect(cue?.phrase).toBe("a maximum");
    // The same row under the default coefficients is not reused: a descending
    // vertex must never be spoken as a minimum.
    expect(landmarkCue(rowFor("Vertex"), QUADRATIC_DEMO.coefficients)?.phrase).toBe("a minimum");
  });

  it("still cues the remaining landmarks when the quadratic has no real roots", () => {
    // x^2 + 1 has no x-axis crossings: only the vertex and y intercept remain.
    const above = { a: 1, b: 0, c: 1 };
    const aboveRows = coordinateRows(above);
    expect(aboveRows.map((row) => row.label)).toEqual(["Vertex", "Y intercept"]);
    expect(landmarkCue(rowFor("Vertex", aboveRows), above)?.phrase).toBe("a minimum");
    expect(landmarkCue(rowFor("Y intercept", aboveRows), above)?.phrase).toBe("on the y-axis");
  });
});

describe("F018-2 landmark cues: nothing is invented for unknown rows", () => {
  it("reports the origin as the origin, not as an x-axis crossing to the right", () => {
    const origin: CoordinateRow = { label: "Origin", x: 0, y: 0, speech: "" };
    expect(landmarkCue(origin, QUADRATIC_DEMO.coefficients)?.phrase).toBe("at the origin");
  });

  it("falls back to a spatial phrase for a row with no landmark meaning", () => {
    const plain: CoordinateRow = { label: "Sample", x: 1, y: -2, speech: "" };
    const cue = landmarkCue(plain, QUADRATIC_DEMO.coefficients);
    expect(cue).not.toBeNull();
    expect(cue?.phrase).toBe("quadrant IV");
    // No haptic or earcon is claimed for a point that is not on an axis.
    expect(cue?.haptic).toBeNull();
    expect(cue?.earcon).toBeNull();
  });

  it("returns null for a row without finite coordinates and appends no phrase", () => {
    const broken: CoordinateRow = { label: "Broken", x: Number.NaN, y: Number.NaN, speech: "" };
    expect(landmarkCue(broken, QUADRATIC_DEMO.coefficients)).toBeNull();
    expect(landmarkPhrase(null)).toBe("");
    expect(landmarkPhrase(landmarkCue(rowFor("Left root")))).toBe(", on the x-axis");
  });

  it("only ever names a haptic class the encoder defines", () => {
    const cues = rows.map((row) => landmarkCue(row, QUADRATIC_DEMO.coefficients));
    for (const cue of cues) {
      if (cue?.haptic) expect(HAPTIC_CLASSES).toContain(cue.haptic);
    }
    expect(cues.some((cue) => cue?.haptic === "intersection")).toBe(true);
  });

  it("gives each earcon a tone inside the 400-1400 Hz band", () => {
    const kinds = new Set(
      rows
        .map((row) => landmarkCue(row, QUADRATIC_DEMO.coefficients)?.earcon ?? null)
        .filter((kind): kind is "minimum" | "maximum" | "intersection" => kind !== null),
    );
    expect([...kinds].sort()).toEqual(["intersection", "minimum"]);
    for (const kind of kinds) {
      for (const tone of compileEarcon(kind)) {
        expect(tone.frequencyHz).toBeGreaterThanOrEqual(400);
        expect(tone.frequencyHz).toBeLessThanOrEqual(1400);
      }
    }
  });
});

describe("F018-2 landmark cues: a step sequence ends with a named role", () => {
  it("walks the four demo landmarks and gives each one a cue", () => {
    const seen: string[] = [];
    let label: string | null = null;
    for (let press = 0; press < rows.length; press += 1) {
      const step = stepNamedPoint(rows, label, 1);
      if (!step || step.atEdge) throw new Error("step went to an edge");
      label = step.row.label;
      seen.push(landmarkCue(step.row, QUADRATIC_DEMO.coefficients)?.phrase ?? "none");
    }
    expect(seen).toEqual(["on the x-axis", "a minimum", "on the x-axis", "on the y-axis"]);
  });

  it("keeps the intersection pattern a single 10 ms tick", () => {
    expect(HAPTIC_PATTERNS.intersection.pattern).toEqual([10]);
  });
});

describe("F018-2 landmark cues: shipped wiring and discoverability", () => {
  it("passes the cue haptic and plays the cue earcon from the named-point step", () => {
    expect(main).toContain("landmarkCue(step.row, graphModel.coefficients)");
    expect(main).toContain("cue?.haptic ?? \"\"");
    expect(main).toContain("compileEarcon(cue.earcon)");
    // The cue is announced through the same path that updates the mirror chip.
    expect(main).toContain("landmarkPhrase(cue)");
  });

  it("documents the landmark cue in the help table", () => {
    const row = helpRows().find((entry) => entry.keys === "[ / ]");
    expect(row?.action).toMatch(/on the x-axis or y-axis/);
    expect(row?.action).toMatch(/minimum or maximum/);
  });
});

/**
 * The haptic path is verifiable without a browser: Presenter owns the chip text
 * and the vibrate call, so a fake navigator records exactly what a device would
 * feel. No browser binary or listening test is implied by these assertions.
 */
type StubElement = {
  textContent: string;
  attributes: Record<string, string>;
  dataset: Record<string, string>;
  setAttribute(name: string, value: string): void;
};

function stubElement(): StubElement {
  const element: StubElement = {
    textContent: "",
    attributes: {},
    dataset: {},
    setAttribute(name: string, value: string): void {
      element.attributes[name] = value;
    },
  };
  return element;
}

function cuePresenter(options: { haptics: boolean; vibrated: number[][]; chip: StubElement }): Presenter {
  return new Presenter({
    mode: "instrument",
    register: "standard",
    haptics: options.haptics,
    announcer: stubElement() as unknown as HTMLElement,
    status: stubElement() as unknown as HTMLElement,
    hapticChip: options.chip as unknown as HTMLElement,
    navigatorLike: {
      vibrate: (pattern: number[]): boolean => {
        options.vibrated.push(pattern);
        return true;
      },
    },
    speech: new SpeechPlayer({ speak: (): void => {}, cancel: (): void => {} }),
    tonePlayer: { supported: true, play: (): void => {}, stop: (): void => {}, close: (): void => {} },
  });
}

describe("F018-2 landmark cues: the cue reaches the haptic channel", () => {
  const scope = globalThis as unknown as { window?: unknown };

  function withWindow<T>(run: () => T): T {
    const original = scope.window;
    scope.window = { setTimeout: (handler: () => void): number => setTimeout(handler, 0) as unknown as number };
    try {
      return run();
    } finally {
      scope.window = original;
    }
  }

  it("vibrates the 10 ms intersection tick and names it on the visible chip for a root", () => {
    withWindow(() => {
      const vibrated: number[][] = [];
      const chip = stubElement();
      const presenter = cuePresenter({ haptics: true, vibrated, chip });
      const cue = landmarkCue(rowFor("Left root"));
      presenter.announce("Left root, on the x-axis", cue?.haptic ?? null);
      expect(vibrated).toEqual([HAPTIC_PATTERNS.intersection.pattern]);
      expect(chip.textContent).toMatch(/intersection/);
      expect(chip.dataset.active).toBe("true");
    });
  });

  it("fires no pulse for a turning point and leaves the chip untouched", () => {
    withWindow(() => {
      const vibrated: number[][] = [];
      const chip = stubElement();
      chip.textContent = "no structural cue";
      const presenter = cuePresenter({ haptics: true, vibrated, chip });
      const cue = landmarkCue(rowFor("Vertex"));
      presenter.announce("Vertex, a minimum", cue?.haptic ?? null);
      expect(vibrated).toEqual([]);
      expect(chip.textContent).toBe("no structural cue");
    });
  });

  it("keeps the visible chip when the user has turned haptics off", () => {
    withWindow(() => {
      const vibrated: number[][] = [];
      const chip = stubElement();
      const presenter = cuePresenter({ haptics: false, vibrated, chip });
      presenter.announce("Right root, on the x-axis", "intersection");
      expect(vibrated).toEqual([]);
      expect(chip.textContent).toMatch(/haptics off/);
    });
  });
});
