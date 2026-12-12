/** Sonification defaults. Treated as tunable engineering defaults, not universal optima. */
export const SONIFY_LIMITS = {
  minHz: 400,
  maxHz: 1400,
  panMin: -1,
  panMax: 1,
  sampleIntervalMs: 60,
  minSampleIntervalMs: 50,
  maxSampleIntervalMs: 70,
} as const;

export type GraphPoint = { x: number; y: number; delta?: number };
export type Viewport = { xMin: number; xMax: number; yMin: number; yMax: number };

export type Tone = {
  index: number;
  startMs: number;
  frequencyHz: number;
  /** Stereo position: -1 hard left, 1 hard right. */
  pan: number;
  /** 0 silent, 1 full scale. */
  gain: number;
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Inclusive hard limit. Non-finite input falls back to the low bound. */
export function clampFrequency(hz: number): number {
  if (!Number.isFinite(hz)) return SONIFY_LIMITS.minHz;
  return clamp(hz, SONIFY_LIMITS.minHz, SONIFY_LIMITS.maxHz);
}

/** Min-max normalisation. A flat range maps to the centre, avoiding divide-by-zero. */
export function normalizeRange(values: number[]): number[] {
  if (values.length === 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return values.map(() => 0.5);
  if (max === min) return values.map(() => 0.5);
  return values.map((v) => (v - min) / (max - min));
}

function normalizeTo(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 0.5;
  if (max === min) return 0.5;
  return clamp((value - min) / (max - min), 0, 1);
}

export function pointToTone(
  point: GraphPoint,
  viewport: Viewport,
  options: { deltaScale?: number } = {},
): Omit<Tone, "index" | "startMs"> {
  const ny = normalizeTo(point.y, viewport.yMin, viewport.yMax);
  const nx = normalizeTo(point.x, viewport.xMin, viewport.xMax);
  const deltaScale = Math.max(1e-9, options.deltaScale ?? 1);
  const gain = clamp(Math.abs(point.delta ?? 0) / deltaScale, 0, 1);
  return {
    frequencyHz: clampFrequency(
      SONIFY_LIMITS.minHz + ny * (SONIFY_LIMITS.maxHz - SONIFY_LIMITS.minHz),
    ),
    pan: SONIFY_LIMITS.panMin + nx * (SONIFY_LIMITS.panMax - SONIFY_LIMITS.panMin),
    gain,
  };
}

/** Compiles one serial sweep. Samples are spaced by default at 60 ms. */
export function compileSeries(
  points: GraphPoint[],
  options: { viewport?: Viewport; sampleIntervalMs?: number; deltaScale?: number } = {},
): Tone[] {
  const interval = options.sampleIntervalMs ?? SONIFY_LIMITS.sampleIntervalMs;
  if (
    !Number.isFinite(interval) ||
    interval < SONIFY_LIMITS.minSampleIntervalMs ||
    interval > SONIFY_LIMITS.maxSampleIntervalMs
  ) {
    throw new RangeError(
      `sampleIntervalMs must be within ${SONIFY_LIMITS.minSampleIntervalMs}-${SONIFY_LIMITS.maxSampleIntervalMs} ms`,
    );
  }
  if (points.length === 0) return [];

  const viewport =
    options.viewport ??
    {
      xMin: Math.min(...points.map((p) => p.x)),
      xMax: Math.max(...points.map((p) => p.x)),
      yMin: Math.min(...points.map((p) => p.y)),
      yMax: Math.max(...points.map((p) => p.y)),
    };

  return points.map((point, index) => ({
    index,
    startMs: index * interval,
    ...pointToTone(point, viewport, { deltaScale: options.deltaScale }),
  }));
}

function formatCoordinate(value: number): string {
  return Number.isFinite(value) ? String(value) : "unknown";
}

/** Exact coordinate fallback for the S key; no sonified approximation or rounding. */
export function coordinateSpeech(
  point: { x: number; y: number },
  options: { intersection?: boolean } = {},
): string {
  const body = `x equals ${formatCoordinate(point.x)}, y equals ${formatCoordinate(point.y)}`;
  return options.intersection ? `intersection: ${body}` : body;
}

export type EarconKind = "minimum" | "maximum" | "intersection";

/** Earcon shape defaults, tunable and not a validated universal optimum. */
export const EARCON_DEFAULTS = {
  centerHz: 900,
  spreadHz: 120,
  stepMs: SONIFY_LIMITS.sampleIntervalMs,
} as const;

/**
 * Compiles the spec's three earcons: rising for a minimum, falling for a
 * maximum, and a single pop for an intersection. Frequencies and pan are
 * clamped to the same hard limits as swept samples.
 */
export function compileEarcon(
  kind: EarconKind,
  options: { centerHz?: number; pan?: number } = {},
): Tone[] {
  const center = clampFrequency(options.centerHz ?? EARCON_DEFAULTS.centerHz);
  const pan = clamp(options.pan ?? 0, SONIFY_LIMITS.panMin, SONIFY_LIMITS.panMax);

  if (kind === "intersection") {
    return [{ index: 0, startMs: 0, frequencyHz: center, pan, gain: 1 }];
  }

  const low = clampFrequency(center - EARCON_DEFAULTS.spreadHz);
  const high = clampFrequency(center + EARCON_DEFAULTS.spreadHz);
  const frequencies = kind === "minimum" ? [low, high] : [high, low];
  return frequencies.map((frequencyHz, index) => ({
    index,
    startMs: index * EARCON_DEFAULTS.stepMs,
    frequencyHz,
    pan,
    gain: 1,
  }));
}

export interface TonePlayer {
  play(tone: Tone): void | Promise<void>;
  stop(): void;
}

function isThenable(value: unknown): value is Promise<void> {
  return typeof (value as Promise<void> | undefined)?.then === "function";
}

/**
 * Serial playback: one sweep at a time; stop cancels the remainder.
 *
 * A sweep started while another is sounding replaces it. The replacement waits
 * for the previous sweep to settle so two tones never overlap, and returns how
 * many of its own tones it actually started.
 */
export class SonificationPlayer {
  isStopped = false;
  private generation = 0;
  private active: Promise<number> | null = null;

  constructor(private readonly player: TonePlayer) {}

  playSeries(tones: Tone[]): Promise<number> {
    const generation = ++this.generation;
    this.isStopped = false;
    const previous = this.active;
    if (previous) this.player.stop();

    const run = (async () => {
      if (previous) {
        try {
          await previous;
        } catch {
          // A failed earlier sweep must not block the replacement.
        }
      }
      let started = 0;
      for (const tone of tones) {
        if (generation !== this.generation || this.isStopped) break;
        started += 1;
        const result = this.player.play(tone);
        if (isThenable(result)) await result;
      }
      if (generation === this.generation) this.active = null;
      return started;
    })();

    this.active = run;
    return run;
  }

  stop(): void {
    this.isStopped = true;
    this.player.stop();
  }
}
