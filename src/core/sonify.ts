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

/**
 * Gain for a sample that carries no delta channel. The zero-line sweep already
 * sounds its samples at SIGN_SWEEP.sampleGain; without this the standard sweep
 * of the same data collapsed onto the audio adapter's 0.01 floor, which
 * measured about 22 dB below every other cue the app plays.
 */
export const NO_DELTA_GAIN = 0.5;

export function pointToTone(
  point: GraphPoint,
  viewport: Viewport,
  options: { deltaScale?: number } = {},
): Omit<Tone, "index" | "startMs"> {
  const ny = normalizeTo(point.y, viewport.yMin, viewport.yMax);
  const nx = normalizeTo(point.x, viewport.xMin, viewport.xMax);
  const deltaScale = Math.max(1e-9, options.deltaScale ?? 1);
  // An absent (or unreadable) delta channel is not the claim "nothing changed":
  // only delta 0 means a flat step. Points that never carried a delta - every
  // sample of the demo curve - take the sampling level instead, so the standard
  // sweep and the zero-line sweep of the same curve sound at the same loudness.
  const gain =
    point.delta === undefined || !Number.isFinite(point.delta)
      ? NO_DELTA_GAIN
      : clamp(Math.abs(point.delta) / deltaScale, 0, 1);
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
 * Zero-line ("sign-aware") sweep defaults.
 *
 * The standard sweep normalises pitch across the curve's own minimum and
 * maximum, so the whole 400-1400 Hz band is always used. That keeps the shape
 * audible but hides the x-axis: a curve entirely above zero and a curve that
 * dips below it can produce the same descending contour. This second mapping
 * keeps pitch as the y channel and pan as x, reserves the middle of the band
 * for y = 0 and gives each sign its own side of it, so "below the x-axis" is
 * audible as "below the reference tone". Multi-reference pitch mappings for
 * negative coordinates are the technique described in the packet-013
 * literature; the exact frequencies are engineering defaults, not validated
 * optima, and the standard sweep is unchanged.
 */
export const SIGN_SWEEP = {
  /** Reference tone and the pitch of a sample that sits exactly on the axis. */
  anchorHz: 900,
  /** Highest pitch a below-zero sample can take: still below the anchor. */
  belowMaxHz: 820,
  /** Lowest pitch an above-zero sample can take: still above the anchor. */
  aboveMinHz: 980,
  /** The reference gets a touch more gain so it is easy to hold in memory. */
  referenceGain: 0.6,
  /** Sampling gain; the standard sweep leaves gain to the delta channel. */
  sampleGain: 0.5,
} as const;

/**
 * Compiles a zero-line sweep: one reference tone at y = 0, then one tone per
 * point. Points below zero fall in 400-820 Hz, points above zero in
 * 980-1400 Hz, and a point exactly on the axis sounds the anchor. Within each
 * side, pitch still rises with y. Every value is clamped to the hard band, so
 * an out-of-range or non-finite sample can never leave 400-1400 Hz.
 */
export function compileSignAwareSeries(
  points: GraphPoint[],
  options: { sampleIntervalMs?: number } = {},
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

  const xs = points.map((point) => point.x).filter((x) => Number.isFinite(x));
  const xMin = xs.length > 0 ? Math.min(...xs) : 0;
  const xMax = xs.length > 0 ? Math.max(...xs) : 0;
  // Each side of zero gets its own scale, so a tall positive branch cannot
  // squash the resolution of the negative one (and vice versa).
  const belowMagnitude = Math.max(
    0,
    ...points.map((point) => (Number.isFinite(point.y) && point.y < 0 ? -point.y : 0)),
  );
  const aboveMagnitude = Math.max(
    0,
    ...points.map((point) => (Number.isFinite(point.y) && point.y > 0 ? point.y : 0)),
  );

  const tones: Tone[] = [
    {
      index: 0,
      startMs: 0,
      frequencyHz: SIGN_SWEEP.anchorHz,
      pan: 0,
      gain: SIGN_SWEEP.referenceGain,
    },
  ];

  points.forEach((point, offset) => {
    const index = offset + 1;
    let frequencyHz = SIGN_SWEEP.anchorHz;
    if (Number.isFinite(point.y) && point.y > 0) {
      const share = aboveMagnitude > 0 ? clamp(point.y / aboveMagnitude, 0, 1) : 1;
      frequencyHz = SIGN_SWEEP.aboveMinHz + share * (SONIFY_LIMITS.maxHz - SIGN_SWEEP.aboveMinHz);
    } else if (Number.isFinite(point.y) && point.y < 0) {
      const share = belowMagnitude > 0 ? clamp(-point.y / belowMagnitude, 0, 1) : 1;
      frequencyHz = SIGN_SWEEP.belowMaxHz - share * (SIGN_SWEEP.belowMaxHz - SONIFY_LIMITS.minHz);
    }
    const pan = Number.isFinite(point.x) ? normalizeTo(point.x, xMin, xMax) * 2 - 1 : 0;
    tones.push({
      index,
      startMs: index * interval,
      frequencyHz: clampFrequency(frequencyHz),
      pan: clamp(pan, SONIFY_LIMITS.panMin, SONIFY_LIMITS.panMax),
      gain: SIGN_SWEEP.sampleGain,
    });
  });

  return tones;
}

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
