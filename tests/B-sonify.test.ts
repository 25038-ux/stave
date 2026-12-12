import { describe, expect, it } from "vitest";
import {
  SONIFY_LIMITS,
  clampFrequency,
  normalizeRange,
  pointToTone,
  compileSeries,
  coordinateSpeech,
  compileEarcon,
  SonificationPlayer,
  type Tone,
} from "../src/core/sonify";

describe("sonification limits", () => {
  it("uses an inclusive 400-1400 Hz hard limit", () => {
    expect(SONIFY_LIMITS.minHz).toBe(400);
    expect(SONIFY_LIMITS.maxHz).toBe(1400);
    expect(clampFrequency(-50)).toBe(400);
    expect(clampFrequency(399.9)).toBe(400);
    expect(clampFrequency(400)).toBe(400);
    expect(clampFrequency(900)).toBe(900);
    expect(clampFrequency(1400)).toBe(1400);
    expect(clampFrequency(9999)).toBe(1400);
    expect(clampFrequency(Number.NaN)).toBe(400);
  });

  it("uses a 60 ms serial sample interval inside the 50-70 ms design band", () => {
    expect(SONIFY_LIMITS.sampleIntervalMs).toBe(60);
  });
});

describe("auto-scaling", () => {
  it("normalises a range to 0..1", () => {
    expect(normalizeRange([0, 5, 10])).toEqual([0, 0.5, 1]);
  });

  it("centres a flat range instead of dividing by zero", () => {
    expect(normalizeRange([4, 4, 4])).toEqual([0.5, 0.5, 0.5]);
    expect(normalizeRange([])).toEqual([]);
  });

  it("preserves order on descending input", () => {
    expect(normalizeRange([10, 0])).toEqual([1, 0]);
  });
});

describe("point mapping", () => {
  it("maps pitch to y, pan to x and gain to absolute delta", () => {
    const low = pointToTone({ x: 0, y: 0, delta: 0 }, { xMin: 0, xMax: 10, yMin: 0, yMax: 10 });
    const high = pointToTone({ x: 10, y: 10, delta: -10 }, { xMin: 0, xMax: 10, yMin: 0, yMax: 10 });
    expect(low.frequencyHz).toBe(400);
    expect(high.frequencyHz).toBe(1400);
    expect(low.pan).toBe(-1);
    expect(high.pan).toBe(1);
    expect(low.gain).toBe(0);
    expect(high.gain).toBe(1);
  });

  it("holds pitch and pan inside their bounds for out-of-viewport data", () => {
    const tone = pointToTone({ x: -100, y: 1e6, delta: 1e6 }, { xMin: 0, xMax: 10, yMin: 0, yMax: 10 });
    expect(tone.frequencyHz).toBe(1400);
    expect(tone.pan).toBe(-1);
    expect(tone.gain).toBe(1);
  });
});

describe("serial series", () => {
  it("emits one 60 ms-spaced sample per point in order", () => {
    const tones = compileSeries([
      { x: 0, y: 0, delta: 0 },
      { x: 5, y: 5, delta: 5 },
      { x: 10, y: 10, delta: 5 },
    ]);
    expect(tones).toHaveLength(3);
    expect(tones.map((t) => t.index)).toEqual([0, 1, 2]);
    expect(tones.map((t) => t.startMs)).toEqual([0, 60, 120]);
    expect(tones.map((t) => t.frequencyHz)).toEqual([400, 900, 1400]);
  });

  it("respects an explicit interval and auto-scales only the axes", () => {
    const tones = compileSeries(
      [
        { x: 0, y: 2, delta: 1 },
        { x: 4, y: 6, delta: 1 },
      ],
      { sampleIntervalMs: 50 },
    );
    expect(tones[1].startMs).toBe(50);
    expect(tones[0].frequencyHz).toBe(400);
    expect(tones[1].frequencyHz).toBe(1400);
  });

  it("rejects an interval outside the tested 50-70 ms band", () => {
    expect(() => compileSeries([], { sampleIntervalMs: 20 })).toThrow();
    expect(() => compileSeries([], { sampleIntervalMs: 100 })).toThrow();
  });

  it("returns no samples for no points", () => {
    expect(compileSeries([])).toEqual([]);
  });
});

describe("exact coordinate fallback", () => {
  it("speaks exact values rather than sonified approximations", () => {
    expect(coordinateSpeech({ x: 2, y: 4.25 })).toBe("x equals 2, y equals 4.25");
    expect(coordinateSpeech({ x: -0.125, y: 12.375 })).toBe(
      "x equals -0.125, y equals 12.375",
    );
  });

  it("identifies intersection coordinates", () => {
    expect(coordinateSpeech({ x: 1, y: 2 }, { intersection: true })).toBe(
      "intersection: x equals 1, y equals 2",
    );
  });

  it("never speaks NaN or Infinity as a coordinate", () => {
    expect(coordinateSpeech({ x: Number.NaN, y: Infinity })).toBe(
      "x equals unknown, y equals unknown",
    );
    expect(coordinateSpeech({ x: 0, y: Number.NEGATIVE_INFINITY })).toBe(
      "x equals 0, y equals unknown",
    );
  });
});

describe("sonification playback and stop", () => {
  const tone = (index: number): Tone => ({
    index,
    startMs: index * 60,
    frequencyHz: 400,
    pan: 0,
    gain: 1,
  });

  it("plays samples serially", async () => {
    const played: number[] = [];
    const player = new SonificationPlayer({
      play: (t) => {
        played.push(t.index);
      },
      stop: () => {},
    });
    expect(await player.playSeries([tone(0), tone(1), tone(2)])).toBe(3);
    expect(played).toEqual([0, 1, 2]);
  });

  it("stops remaining samples on cancel and reports zero remaining", async () => {
    const played: number[] = [];
    let release: (() => void) | undefined;
    let stopped = 0;
    const player = new SonificationPlayer({
      play: (t) =>
        t.index === 0
          ? new Promise<void>((resolve) => {
              release = resolve;
            })
          : undefined,
      stop: () => {
        stopped += 1;
      },
    });
    const pending = player.playSeries([tone(0), tone(1), tone(2)]);
    player.stop();
    release?.();
    expect(await pending).toBe(1);
    expect(played).toEqual([]);
    expect(stopped).toBe(1);
    expect(player.isStopped).toBe(true);
  });

  it("can restart after a stop", async () => {
    const player = new SonificationPlayer({ play: () => {}, stop: () => {} });
    player.stop();
    expect(await player.playSeries([tone(0)])).toBe(1);
    expect(player.isStopped).toBe(false);
  });

  it("queues a replacement sweep instead of overlapping the running one", async () => {
    const flush = async () => {
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    };
    const events: string[] = [];
    const releases = new Map<number, () => void>();
    const player = new SonificationPlayer({
      play: (t) => {
        events.push(`start:${t.index}`);
        return new Promise<void>((resolve) => {
          releases.set(t.index, resolve);
        });
      },
      stop: () => {},
    });

    const first = player.playSeries([tone(0), tone(1)]);
    const second = player.playSeries([tone(10), tone(11)]);
    await flush();
    // The replacement must not sound over the first sweep's in-flight tone.
    expect(events).toEqual(["start:0"]);

    releases.get(0)?.();
    await flush();
    expect(await first).toBe(1);
    expect(events).toEqual(["start:0", "start:10"]);

    releases.get(10)?.();
    await flush();
    releases.get(11)?.();
    expect(await second).toBe(2);
    expect(events).toEqual(["start:0", "start:10", "start:11"]);
    expect(player.isStopped).toBe(false);
  });
});

describe("earcons", () => {
  it("uses a rising pair for a minimum and a falling pair for a maximum", () => {
    const min = compileEarcon("minimum");
    const max = compileEarcon("maximum");
    expect(min).toHaveLength(2);
    expect(max).toHaveLength(2);
    expect(min[0].frequencyHz).toBeLessThan(min[1].frequencyHz);
    expect(max[0].frequencyHz).toBeGreaterThan(max[1].frequencyHz);
    expect(min.map((t) => t.startMs)).toEqual([0, 60]);
  });

  it("uses a single pop for an intersection", () => {
    const pop = compileEarcon("intersection");
    expect(pop).toHaveLength(1);
    expect(pop[0].frequencyHz).toBeGreaterThanOrEqual(400);
    expect(pop[0].frequencyHz).toBeLessThanOrEqual(1400);
  });

  it("keeps every earcon frequency and pan inside the hard limits", () => {
    for (const kind of ["minimum", "maximum", "intersection"] as const) {
      for (const tone of compileEarcon(kind, { centerHz: 10_000, pan: 9 })) {
        expect(tone.frequencyHz).toBeGreaterThanOrEqual(400);
        expect(tone.frequencyHz).toBeLessThanOrEqual(1400);
        expect(tone.pan).toBe(1);
      }
      for (const tone of compileEarcon(kind, { centerHz: -10_000, pan: -9 })) {
        expect(tone.frequencyHz).toBeGreaterThanOrEqual(400);
        expect(tone.frequencyHz).toBeLessThanOrEqual(1400);
        expect(tone.pan).toBe(-1);
      }
    }
  });
});
