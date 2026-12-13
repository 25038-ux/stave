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

/**
 * The pitch map a sweep falls back to when the caller passes no viewport: the
 * sampled points' own extent. Shared with the pitch scale so a reference tone
 * and the sweep sample at the same height can never come out at different
 * pitches.
 */
export function seriesViewport(points: GraphPoint[]): Viewport {
  if (points.length === 0) return { xMin: 0, xMax: 0, yMin: 0, yMax: 0 };
  return {
    xMin: Math.min(...points.map((p) => p.x)),
    xMax: Math.max(...points.map((p) => p.x)),
    yMin: Math.min(...points.map((p) => p.y)),
    yMax: Math.max(...points.map((p) => p.y)),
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

  const viewport = options.viewport ?? seriesViewport(points);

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
 * Pass 194 (F109-1, pitch calibration). The standard sweep normalises pitch
 * across the sampled curve and plays it once, so a listener hears the shape
 * but has nothing to measure a single value against; the only reference tone in
 * the build belongs to the zero-line sweep, which uses a different (axis
 * anchored) map.
 *
 * This compiles the scale the standard sweep itself uses: a reference tone for
 * the lowest sample, the highest sample, plus y = 0 when it is far enough from
 * both to be its own cue. The tones are built with the same pointToTone call as
 * compileSeries and the same viewport, so "a pitch between the two reference
 * tones" and "a value between the two sample values" are the same statement.
 * Nothing here changes the sweep: this is a separate short cue the teacher can
 * play first.
 */
export const PITCH_SCALE = {
  /**
   * A zero reference closer than this to an end tone is inaudible as a
   * separate step and would misdescribe the axis as a third level, so it is
   * dropped from the cue (and from the spoken line) rather than played late.
   */
  minGapHz: 40,
} as const;

export type PitchAnchorRole = "lowest" | "zero" | "highest" | "only";
export type PitchAnchor = { role: PitchAnchorRole; y: number; frequencyHz: number };
export type PitchScale = { anchors: PitchAnchor[]; tones: Tone[]; speech: string };

/**
 * Compiles the reference scale for compileSeries over the same points and
 * viewport. Returns null when there is nothing to play (no points, or no
 * sample with a readable y). Gain and pan match the standard sweep's sampling
 * channel so the references and the samples are the same kind of sound.
 */
export function pitchScaleFor(
  points: GraphPoint[],
  options: { viewport?: Viewport; sampleIntervalMs?: number } = {},
): PitchScale | null {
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
  const readable = points.filter((point) => Number.isFinite(point.y));
  if (readable.length === 0) return null;

  const viewport = options.viewport ?? seriesViewport(points);
  const hz = (y: number) => pointToTone({ x: 0, y }, viewport).frequencyHz;
  const yMin = Math.min(...readable.map((point) => point.y));
  const yMax = Math.max(...readable.map((point) => point.y));

  const roles: PitchAnchorRole[] = [];
  let speech: string;
  if (yMin === yMax) {
    roles.push("only");
    speech =
      `Pitch scale: one reference tone for the Play sweep. Every sample is y equals ${formatCoordinate(yMin)}, ` +
      "so the whole sweep sounds at this one pitch.";
  } else if (yMin < 0 && yMax > 0) {
    const lowGap = Math.abs(hz(0) - hz(yMin));
    const highGap = Math.abs(hz(yMax) - hz(0));
    const zeroIsAudible = lowGap >= PITCH_SCALE.minGapHz && highGap >= PITCH_SCALE.minGapHz;
    if (zeroIsAudible) roles.push("lowest", "zero", "highest");
    else roles.push("lowest", "highest");
    const gap = lowGap < highGap ? { hz: lowGap, side: "below" } : { hz: highGap, side: "above" };
    speech = zeroIsAudible
      ? "Pitch scale: three reference tones for the Play sweep, low to high. " +
        `The lowest is y equals ${formatCoordinate(yMin)}, the middle tone is y equals 0, ` +
        `the highest is y equals ${formatCoordinate(yMax)}. ` +
        "The Play sweep uses the same pitch map, so a sample between two of these values sounds between their pitches."
      : "Pitch scale: two reference tones for the Play sweep, low then high. " +
        `The lowest is y equals ${formatCoordinate(yMin)}, the highest is y equals ${formatCoordinate(yMax)}. ` +
        `The ${gap.side === "below" ? "lowest sample" : "highest sample"} is only ${Math.round(gap.hz)} hertz ${gap.side} ` +
        "y equals zero, so the axis gets no tone of its own here. " +
        "The Play sweep uses the same pitch map.";
  } else {
    roles.push("lowest", "highest");
    speech =
      "Pitch scale: two reference tones for the Play sweep, low then high. " +
      `The lowest is y equals ${formatCoordinate(yMin)}, the highest is y equals ${formatCoordinate(yMax)}. ` +
      "The Play sweep uses the same pitch map, so a value between them sounds between the two tones.";
  }

  const anchors: PitchAnchor[] = roles.map((role) => {
    const y = role === "lowest" || role === "only" ? yMin : role === "highest" ? yMax : 0;
    return { role, y, frequencyHz: hz(y) };
  });
  // Lowest, then the axis, then highest: the cue climbs, which is the same
  // direction pitch moves with y in the sweep.
  const order: PitchAnchorRole[] = ["lowest", "only", "zero", "highest"];
  anchors.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));

  const tones: Tone[] = anchors.map((anchor, index) => ({
    index,
    startMs: index * interval,
    frequencyHz: clampFrequency(anchor.frequencyHz),
    pan: 0,
    gain: NO_DELTA_GAIN,
  }));

  return { anchors, tones, speech };
}

export type PointPitch = {
  y: number;
  frequencyHz: number;
  /** 0 at the bottom of the pitch map, 1 at the top. */
  mapPosition: number;
  speech: string;
};

/**
 * The question in the other direction from pitchScaleFor: not "which pitches
 * does the sweep run between" but "the sample I am on - what pitch is that?".
 * It reads the same linear map as pointToTone, so the frequency it speaks is
 * the one the Play sweep really uses for that sample; it adds no second scale.
 * Returns null when the sample carries no readable y.
 */
export function pitchOfPoint(
  point: GraphPoint,
  options: { viewport?: Viewport } = {},
): PointPitch | null {
  if (!Number.isFinite(point.y)) return null;
  const viewport =
    options.viewport ?? { xMin: point.x, xMax: point.x, yMin: point.y, yMax: point.y };
  const frequencyHz = pointToTone({ x: point.x, y: point.y }, viewport).frequencyHz;
  const mapPosition = normalizeTo(point.y, viewport.yMin, viewport.yMax);
  const hertz = Math.round(frequencyHz);
  let speech: string;
  if (viewport.yMax === viewport.yMin) {
    speech =
      `Point pitch: every sample is y equals ${formatCoordinate(viewport.yMin)}, ` +
      `so the sweep holds one pitch, ${hertz} hertz.`;
  } else {
    const percent = Math.round(mapPosition * 100);
    const place =
      percent === 0
        ? "at the bottom of the pitch map"
        : percent === 100
          ? "at the top of the pitch map"
          : `${percent} percent of the way from the bottom of the map to the top`;
    speech =
      `Point pitch: y equals ${formatCoordinate(point.y)} sounds at ${hertz} hertz on the Play sweep's pitch map, ` +
      `${place}. The map runs from y equals ${formatCoordinate(viewport.yMin)} at ${SONIFY_LIMITS.minHz} hertz ` +
      `to y equals ${formatCoordinate(viewport.yMax)} at ${SONIFY_LIMITS.maxHz} hertz.`;
  }
  return { y: point.y, frequencyHz, mapPosition, speech };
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
