import { formatNumber } from "../core/physics-studio";
import type { PhysicsStudio } from "../core/physics-studio";

/**
 * Pass 296: live time-based motion built on the real force calculator.
 *
 * The physics studio already solved `F = m a` from the document's mass
 * (pass 246), but the result was a static number and a "not to scale"
 * sketch: nothing ever *moved*, so a learner could hear "6 N" without ever
 * meeting the thing the force is for — displacement accumulating over time.
 *
 * This module is that missing half. It starts from rest (x0 = 0, v0 = 0,
 * stated on screen rather than smuggled in) under the constant signed
 * acceleration the studio just computed, and integrates analytically:
 *
 *   v(t) = v0 + a t
 *   x(t) = x0 + v0 t + ½ a t²
 *
 * Time is a wall-clock quantity, never a frame count: the driver advances
 * by measured frame deltas, so 30 Hz, 60 Hz and 120 Hz displays all reach
 * the same position at the same simulated second. A paused, stepped or
 * scrubbed stage holds an exact t and recomputes x and v from the formulas
 * above — there is no accumulated integration error to drift.
 *
 * Honesty rules:
 * - The parameters come only from a solved PhysicsStudio result (the document's
 *   positive mass, the student's force/acceleration). A refusal is shown
 *   as a refusal; no motion is invented for a missing or non-positive mass.
 * - Block position on the axis is to scale within the drawn extent; arrow
 *   lengths show direction and relative change, and the caption says so.
 * - Nothing autoplays. Play is always an explicit act, so reduced-motion
 *   learners meet a still frame 0 and choose what happens next.
 * - No backend, no model call, no idle loop: requestAnimationFrame runs
 *   only while playing, and stops on pause, on a hidden panel, on
 *   document hidden, and when the stage scrolls out of the viewport.
 */

export const MOTION_LIMITS = {
  /** Simulated seconds shown on the scrubber; the stage always covers 0..6 s. */
  durationSeconds: 6,
  /** Arrow-key / Step-button increment, in simulated seconds. */
  stepSeconds: 0.1,
  /** Shift+Arrow increment. */
  coarseStepSeconds: 1,
  /** Smallest half-extent (m) drawn either side of the origin. */
  minHalfExtentM: 8,
} as const;

export type MotionDirection = "right" | "left" | "none";

export type MotionParams = {
  /** Document mass (kg). Must be positive and finite. */
  mass: number;
  /** Net force (N), signed along +x. */
  force: number;
  /** Signed acceleration (m/s²) the calculator derived: a = F / m. */
  acceleration: number;
  /** Starting position (m). The stage starts every run at the origin. */
  x0: number;
  /** Starting velocity (m/s). Every run starts from rest. */
  v0: number;
};

export type MotionState = {
  /** Simulated seconds, clamped to 0..durationSeconds. */
  t: number;
  /** Position (m) along the signed +x axis. */
  x: number;
  /** Velocity (m/s), signed. */
  v: number;
  /** x − x0 (m). */
  displacement: number;
  velocityDirection: MotionDirection;
  forceDirection: MotionDirection;
};

export type MotionSnapshot = MotionState & {
  playing: boolean;
  params: MotionParams | null;
  durationSeconds: number;
};

function directionOf(value: number): MotionDirection {
  if (value > 1e-9) return "right";
  if (value < -1e-9) return "left";
  return "none";
}

/** True when these parameters describe a motion the stage may honestly show. */
export function motionParamsValid(params: MotionParams | null | undefined): params is MotionParams {
  return (
    params !== null &&
    params !== undefined &&
    Number.isFinite(params.mass) &&
    params.mass > 0 &&
    Number.isFinite(params.force) &&
    Number.isFinite(params.acceleration) &&
    Number.isFinite(params.x0) &&
    Number.isFinite(params.v0)
  );
}

/**
 * The stage's parameters from one solved studio result, or null when the
 * studio refused (no mass, non-positive mass, unreadable input). The mass
 * check repeats the studio's own rule so this module can never animate a
 * mass the calculator itself would reject.
 */
export function motionParamsFromSolution(solution: PhysicsStudio | null | undefined): MotionParams | null {
  if (!solution || !solution.ok) return null;
  const params: MotionParams = {
    mass: solution.mass.value,
    force: solution.force,
    acceleration: solution.acceleration,
    x0: 0,
    v0: 0,
  };
  return motionParamsValid(params) ? params : null;
}

/** Identity of one solved model; the stage resets t only when this changes. */
export function motionModelKey(params: MotionParams | null): string | null {
  if (!motionParamsValid(params)) return null;
  return `${params.mass}|${params.force}|${params.acceleration}`;
}

/** Clamps a simulated time into the stage's 0..duration window. */
export function clampMotionTime(t: number, durationSeconds: number = MOTION_LIMITS.durationSeconds): number {
  if (!Number.isFinite(t)) return 0;
  return Math.min(Math.max(t, 0), Math.max(0, durationSeconds));
}

/** One exact time step (play, step button, scrub), clamped at both ends. */
export function stepMotionTime(
  t: number,
  deltaSeconds: number,
  durationSeconds: number = MOTION_LIMITS.durationSeconds,
): number {
  const delta = Number.isFinite(deltaSeconds) ? deltaSeconds : 0;
  return clampMotionTime(t + delta, durationSeconds);
}

/**
 * Advances a clock by a measured wall-clock delta. Frame-rate independence
 * lives here: splitting one second into any number of frames lands on the
 * same simulated second, because only elapsed milliseconds are summed.
 */
export function advanceMotionTime(
  t: number,
  deltaMs: number,
  durationSeconds: number = MOTION_LIMITS.durationSeconds,
): number {
  const delta = Number.isFinite(deltaMs) ? deltaMs / 1000 : 0;
  return stepMotionTime(t, delta, durationSeconds);
}

/** Analytic state at time t: the two constant-acceleration equations, exactly. */
export function motionStateAt(
  params: MotionParams,
  tRaw: number,
  durationSeconds: number = MOTION_LIMITS.durationSeconds,
): MotionState {
  const t = clampMotionTime(tRaw, durationSeconds);
  const v = params.v0 + params.acceleration * t;
  const x = params.x0 + params.v0 * t + 0.5 * params.acceleration * t * t;
  return {
    t,
    x,
    v,
    displacement: x - params.x0,
    velocityDirection: directionOf(v),
    forceDirection: directionOf(params.force),
  };
}

/** Seconds at which v crosses zero (the turning point), or null when there is none in range. */
export function motionVelocityZeroAt(
  params: MotionParams,
  durationSeconds: number = MOTION_LIMITS.durationSeconds,
): number | null {
  if (params.acceleration === 0) return null;
  const t = -params.v0 / params.acceleration;
  return t > 0 && t < durationSeconds ? t : null;
}

/**
 * Half-extent (m) drawn either side of the origin: large enough for the
 * farthest excursion (end point or turning point), never below the minimum,
 * so a quiet motion still sits on a readable axis.
 */
export function motionHalfExtentM(
  params: MotionParams,
  durationSeconds: number = MOTION_LIMITS.durationSeconds,
): number {
  const end = motionStateAt(params, durationSeconds, durationSeconds);
  let farthest = Math.abs(end.x);
  const turn = motionVelocityZeroAt(params, durationSeconds);
  if (turn !== null) farthest = Math.max(farthest, Math.abs(motionStateAt(params, turn, durationSeconds).x));
  return Math.max(MOTION_LIMITS.minHalfExtentM, farthest * 1.08);
}

/** Block position as a fraction of the half-width: −1 at −extent, 0 at origin, +1 at +extent. */
export function motionBlockFraction(x: number, halfExtentM: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(halfExtentM) || halfExtentM <= 0) return 0;
  return Math.max(-1, Math.min(1, x / halfExtentM));
}

/** Velocity words for readouts and speech: direction first, signed value in the numbers. */
export function motionVelocityWords(direction: MotionDirection): string {
  if (direction === "right") return "moving right (+x)";
  if (direction === "left") return "moving left (−x)";
  return "still";
}

/** Force words for readouts and speech. */
export function motionForceWords(direction: MotionDirection): string {
  if (direction === "right") return "to the right (+x)";
  if (direction === "left") return "to the left (−x)";
  return "no push (0 N)";
}

const fmt = formatNumber;

/**
 * The full spoken sentence for one moment: live values, the parameters that
 * produced them, and the numeric substitution for both equations, so a
 * learner who never sees the canvas still meets every step of the algebra.
 */
export function motionSpeech(params: MotionParams, state: MotionState): string {
  const t = fmt(state.t);
  const x = fmt(state.x);
  const v = fmt(state.v);
  const a = fmt(params.acceleration);
  const half = fmt(0.5 * params.acceleration);
  return [
    `At t equals ${t} seconds: position x equals ${x} metres, velocity v equals ${v} metres per second, ${motionVelocityWords(state.velocityDirection)}.`,
    `Force ${fmt(params.force)} newtons on mass ${fmt(params.mass)} kilograms gives acceleration ${a} metres per second squared, ${motionForceWords(state.forceDirection)}.`,
    `v equals v0 plus a times t: ${fmt(params.v0)} plus ${a} times ${t} equals ${v}.`,
    `x equals x0 plus v0 times t plus one half a t squared: ${fmt(params.x0)} plus ${fmt(params.v0)} times ${t} plus ${half} times ${t} squared equals ${x} metres.`,
  ].join(" ");
}

/** Spoken line for the Play button: parameters first, then where it starts. */
export function motionPlaySpeech(params: MotionParams, state: MotionState): string {
  return [
    `Playing motion. Force ${fmt(params.force)} newtons on ${fmt(params.mass)} kilograms, acceleration ${fmt(params.acceleration)} metres per second squared ${motionForceWords(state.forceDirection)}, starting from rest.`,
    `Now at t equals ${fmt(state.t)} seconds, x equals ${fmt(state.x)} metres, v equals ${fmt(state.v)} metres per second.`,
  ].join(" ");
}

type CanvasLike = {
  width: number;
  height: number;
  getContext(kind: "2d"): CanvasRenderingContext2D | null;
  dataset: DOMStringMap;
  setAttribute(name: string, value: string): void;
  addEventListener(type: string, listener: (event: never) => void): void;
  removeEventListener(type: string, listener: (event: never) => void): void;
};

type TextLike = {
  textContent: string | null;
  dataset: DOMStringMap;
  setAttribute(name: string, value: string): void;
};

export type MotionStage = {
  /** Feeds one solved studio result; resets t only when the model itself changed. */
  setSolution(solution: PhysicsStudio | null): void;
  /** Shows a studio refusal verbatim and stops the clock. */
  setRefusal(message: string): void;
  /** Pauses while the physics panel is hidden; never resumes by itself. */
  setVisible(visible: boolean): void;
  /** Reduced motion: pauses playback; Play stays available as an explicit act. */
  setReducedMotion(reduced: boolean): void;
  play(): void;
  pause(): void;
  step(deltaSeconds?: number): void;
  reset(): void;
  seek(seconds: number): void;
  /** Seeks without announcing, so the caller can speak one fuller explanation instead of two fragments. */
  seekSilent(seconds: number): MotionSnapshot;
  /** Advances by measured milliseconds; the rAF driver calls this, tests may too. */
  advance(deltaMs: number): MotionSnapshot;
  snapshot(): MotionSnapshot;
  draw(): void;
  destroy(): void;
};

/**
 * Binds the motion model to the #motion-stage elements. Rendering is on
 * demand except while playing, when a single rAF loop advances the clock
 * by real elapsed time and redraws. Every user action announces through
 * the one live path main.ts hands in; the per-frame readouts stay
 * aria-live="off" so playback never talks over the learner.
 */
export function createMotionStage(opts: {
  stage: HTMLElement;
  canvas: CanvasLike;
  readoutEl: TextLike;
  modelEl: TextLike;
  statusEl: TextLike;
  timeEl: TextLike;
  playEl: HTMLButtonElement;
  pauseEl: HTMLButtonElement;
  stepEl: HTMLButtonElement;
  resetEl: HTMLButtonElement;
  scrubEl: HTMLInputElement;
  onAnnounce(text: string): void;
}): MotionStage {
  const { stage, canvas, readoutEl, modelEl, statusEl, timeEl, playEl, pauseEl, stepEl, resetEl, scrubEl } = opts;
  const duration = MOTION_LIMITS.durationSeconds;
  let params: MotionParams | null = null;
  let modelKey: string | null = null;
  let refusal: string | null = null;
  let t = 0;
  let playing = false;
  let reducedMotion = false;
  let visible = true;
  // Pass 324: viewport presence, separate from the panel-hidden `visible`
  // flag above. Both pause playback; neither ever resumes it by itself.
  let inViewport = true;
  let viewportObserver: IntersectionObserver | null = null;
  let scrubHeld = false;
  let rafId: number | null = null;
  let lastTs = 0;
  let destroyed = false;

  function currentState(): MotionState {
    return params
      ? motionStateAt(params, t, duration)
      : { t: 0, x: 0, v: 0, displacement: 0, velocityDirection: "none" as MotionDirection, forceDirection: "none" as MotionDirection };
  }

  function snapshot(): MotionSnapshot {
    const state = currentState();
    return { ...state, playing, params: params ? { ...params } : null, durationSeconds: duration };
  }

  function cancelLoop(): void {
    if (rafId !== null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(rafId);
    rafId = null;
    lastTs = 0;
  }

  function stopPlayback(): void {
    playing = false;
    cancelLoop();
  }

  function tick(ts: number): void {
    rafId = null;
    if (destroyed || !playing) return;
    if (!inViewport) {
      // Scrolled out of view since Play: stop rather than burn frames on an
      // unseen canvas. The learner presses Play again to resume.
      stopPlayback();
      return;
    }
    const delta = lastTs > 0 ? ts - lastTs : 0;
    lastTs = ts;
    advance(delta);
    if (playing && !destroyed && typeof requestAnimationFrame === "function") {
      rafId = requestAnimationFrame(tick);
    }
  }

  function startLoop(): void {
    if (rafId !== null || destroyed) return;
    if (typeof requestAnimationFrame !== "function") return;
    lastTs = 0;
    rafId = requestAnimationFrame(tick);
  }

  function advance(deltaMs: number): MotionSnapshot {
    if (playing && params && !destroyed) {
      const before = t;
      t = advanceMotionTime(t, deltaMs, duration);
      if (t >= duration && before < duration) {
        stopPlayback();
        const state = currentState();
        opts.onAnnounce(`Motion finished at t equals ${fmt(state.t)} seconds. ${motionSpeech(params, state)}`);
      }
    }
    draw();
    return snapshot();
  }

  function modelLine(): string {
    if (!params) return refusal ? `No motion yet. ${refusal}` : "No motion yet: solve the studio above first.";
    return [
      `F = ${fmt(params.force)} N on m = ${fmt(params.mass)} kg → a = ${fmt(params.acceleration)} m/s² ${motionForceWords(directionOf(params.force))}.`,
      `From rest: x₀ = 0 m, v₀ = 0 m/s. v = v₀ + a t · x = x₀ + v₀t + ½a t².`,
    ].join(" ");
  }

  function readoutLine(state: MotionState): string {
    if (!params) return refusal ? "No motion yet. " + refusal : "No motion yet — give the studio a mass and a value above.";
    return `t = ${fmt(state.t)} s · x = ${fmt(state.x)} m · v = ${fmt(state.v)} m/s · ${motionVelocityWords(state.velocityDirection)}`;
  }

  function syncControls(state: MotionState): void {
    const ready = params !== null;
    playEl.disabled = !ready || playing;
    pauseEl.disabled = !ready || !playing;
    stepEl.disabled = !ready;
    resetEl.disabled = !ready;
    scrubEl.disabled = !ready;
    playEl.dataset.motionPlaying = String(playing);
    stage.dataset.motionState = ready ? "ready" : refusal ? "refused" : "idle";
    stage.dataset.motionT = fmt(state.t);
    stage.dataset.motionX = fmt(state.x);
    stage.dataset.motionV = fmt(state.v);
    stage.dataset.motionPlaying = String(playing);
    stage.dataset.motionVelocityDirection = state.velocityDirection;
    stage.dataset.motionForceDirection = state.forceDirection;
    canvas.dataset.motionT = fmt(state.t);
    canvas.dataset.motionX = fmt(state.x);
    canvas.dataset.motionV = fmt(state.v);
    canvas.dataset.motionPlaying = String(playing);
    canvas.setAttribute(
      "aria-label",
      params
        ? `Motion stage: block at x equals ${fmt(state.x)} metres, velocity ${fmt(state.v)} metres per second, ${motionVelocityWords(state.velocityDirection)}, at t equals ${fmt(state.t)} of ${fmt(duration)} seconds.`
        : "Motion stage: no motion yet.",
    );
    timeEl.textContent = `${fmt(state.t)} s`;
    if (!scrubHeld) scrubEl.value = String(Math.round(state.t * 100));
    scrubEl.setAttribute("aria-valuetext", `${fmt(state.t)} seconds of ${fmt(duration)}`);
  }

  function draw(): void {
    const state = currentState();
    readoutEl.textContent = readoutLine(state);
    modelEl.textContent = modelLine();
    syncControls(state);
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    const w = canvas.width || 640;
    const h = canvas.height || 220;
    const axisY = Math.round(h * 0.72);
    const pad = 36;
    const cx = w / 2;
    const halfPx = w / 2 - pad;
    ctx.clearRect(0, 0, w, h);
    const extent = params ? motionHalfExtentM(params, duration) : MOTION_LIMITS.minHalfExtentM;
    const toPx = (x: number): number => cx + motionBlockFraction(x, extent) * halfPx;
    // Axis and ticks: origin, half-extent and full extent, labelled in metres.
    ctx.strokeStyle = "#3f5876";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad - 12, axisY);
    ctx.lineTo(w - pad + 12, axisY);
    ctx.stroke();
    ctx.fillStyle = "#8fa8c2";
    ctx.font = "11px system-ui, sans-serif";
    ctx.textAlign = "center";
    for (const tickX of [-extent, -extent / 2, 0, extent / 2, extent]) {
      const px = toPx(tickX);
      ctx.beginPath();
      ctx.moveTo(px, axisY - (tickX === 0 ? 8 : 5));
      ctx.lineTo(px, axisY + (tickX === 0 ? 8 : 5));
      ctx.stroke();
      if (tickX === 0 || Math.abs(tickX) === extent) {
        ctx.fillText(tickX === 0 ? "0" : `${fmt(tickX)} m`, px, axisY + 22);
      }
    }
    ctx.fillText("+x →", w - pad + 4, axisY - 10);
    const blockPx = toPx(state.x);
    const originPx = toPx(0);
    // Trail from the origin to the block: displacement you can see.
    if (params) {
      ctx.strokeStyle = "#7fdcff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(originPx, axisY);
      ctx.lineTo(blockPx, axisY);
      ctx.stroke();
    }
    // The block sits on the axis, centred on its true position.
    const bw = 52;
    const bh = 36;
    ctx.fillStyle = "#1d344c";
    ctx.strokeStyle = "#7fdcff";
    ctx.lineWidth = 1.5;
    ctx.fillRect(blockPx - bw / 2, axisY - bh, bw, bh);
    ctx.strokeRect(blockPx - bw / 2, axisY - bh, bw, bh);
    ctx.fillStyle = "#dceaf7";
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillText(params ? `m = ${fmt(params.mass)} kg` : "m = ?", blockPx, axisY - bh / 2 + 4);
    if (params) {
      // Force arrow: constant direction and size for this run.
      const fDir = directionOf(params.force);
      if (fDir !== "none") {
        const sign = fDir === "right" ? 1 : -1;
        const len = 34 + Math.min(1, Math.abs(params.force) / 20) * 56;
        const y = axisY - bh - 26;
        const startX = blockPx + sign * (bw / 2 + 4);
        const tipX = startX + sign * len;
        ctx.strokeStyle = "#ffd08a";
        ctx.fillStyle = "#ffd08a";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(startX, y);
        ctx.lineTo(tipX - sign * 10, y);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(tipX, y);
        ctx.lineTo(tipX - sign * 11, y - 6);
        ctx.lineTo(tipX - sign * 11, y + 6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#dceaf7";
        ctx.font = "12px system-ui, sans-serif";
        ctx.fillText(`F = ${fmt(params.force)} N`, (startX + tipX) / 2, y - 10);
      }
      // Velocity arrow: grows with |v|, points along the current motion.
      const vDir = state.velocityDirection;
      if (vDir !== "none") {
        const endState = motionStateAt(params, duration, duration);
        const vMax = Math.max(1, Math.abs(endState.v), Math.abs(params.v0));
        const sign = vDir === "right" ? 1 : -1;
        const len = 18 + Math.min(1, Math.abs(state.v) / vMax) * 84;
        const y = axisY - bh - 58;
        const startX = blockPx;
        const tipX = startX + sign * len;
        ctx.strokeStyle = "#c6f24e";
        ctx.fillStyle = "#c6f24e";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(startX, y);
        ctx.lineTo(tipX - sign * 10, y);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(tipX, y);
        ctx.lineTo(tipX - sign * 11, y - 6);
        ctx.lineTo(tipX - sign * 11, y + 6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#dceaf7";
        ctx.font = "12px system-ui, sans-serif";
        ctx.fillText(`v = ${fmt(state.v)} m/s`, startX + sign * len * 0.55, y - 10);
      }
      ctx.fillStyle = "#a9c8e0";
      ctx.font = "12px ui-monospace, monospace";
      ctx.textAlign = "left";
      ctx.fillText(`t = ${fmt(state.t)} s`, pad - 12, 22);
      ctx.textAlign = "center";
    }
  }

  function announcePaused(prefix: string): void {
    if (!params) return;
    opts.onAnnounce(`${prefix} ${motionSpeech(params, currentState())}`);
  }

  function play(): void {
    if (!params || destroyed) return;
    if (t >= duration) t = 0;
    playing = true;
    lastTs = 0;
    draw();
    opts.onAnnounce(motionPlaySpeech(params, currentState()));
    startLoop();
  }

  function pause(): void {
    if (!playing) return;
    stopPlayback();
    draw();
    announcePaused("Paused.");
  }

  function step(deltaSeconds: number = MOTION_LIMITS.stepSeconds): void {
    if (!params || destroyed) return;
    stopPlayback();
    t = stepMotionTime(t, deltaSeconds, duration);
    draw();
    announcePaused("Stepped.");
  }

  function reset(): void {
    if (!params || destroyed) return;
    stopPlayback();
    t = 0;
    draw();
    announcePaused("Reset to the start.");
  }

  function seek(seconds: number): void {
    if (!params || destroyed) return;
    stopPlayback();
    t = clampMotionTime(seconds, duration);
    draw();
    announcePaused("Time set.");
  }

  function seekSilent(seconds: number): MotionSnapshot {
    if (!params || destroyed) return snapshot();
    stopPlayback();
    t = clampMotionTime(seconds, duration);
    draw();
    return snapshot();
  }

  function setSolution(solution: PhysicsStudio | null): void {
    const next = motionParamsFromSolution(solution);
    if (!next) {
      params = null;
      modelKey = null;
      refusal = solution && !solution.ok ? solution.message : "The studio has not solved a motion yet.";
      stopPlayback();
      t = 0;
      statusEl.textContent = refusal;
      draw();
      return;
    }
    const key = motionModelKey(next);
    refusal = null;
    statusEl.textContent = "";
    if (key !== modelKey) {
      // The model changed under the clock: restart from rest rather than
      // letting old seconds describe a new force.
      stopPlayback();
      t = 0;
    }
    params = next;
    modelKey = key;
    draw();
  }

  function setRefusal(message: string): void {
    params = null;
    modelKey = null;
    refusal = message;
    stopPlayback();
    t = 0;
    statusEl.textContent = message;
    draw();
  }

  function setVisible(next: boolean): void {
    visible = next;
    if (!next) stopPlayback();
    draw();
  }

  function setReducedMotion(next: boolean): void {
    reducedMotion = next;
    if (next) stopPlayback();
    draw();
  }

  const onPlayClick = (): void => play();
  const onPauseClick = (): void => pause();
  const onStepClick = (): void => step(MOTION_LIMITS.stepSeconds);
  const onResetClick = (): void => reset();
  const onScrubInput = (): void => {
    if (!params) return;
    stopPlayback();
    scrubHeld = true;
    t = clampMotionTime(Number(scrubEl.value) / 100, duration);
    draw();
  };
  const onScrubChange = (): void => {
    scrubHeld = false;
    if (!params) return;
    t = clampMotionTime(Number(scrubEl.value) / 100, duration);
    draw();
    announcePaused("Time set.");
  };
  const onScrubRelease = (): void => {
    scrubHeld = false;
  };
  const onCanvasKey = (event: KeyboardEvent): void => {
    if (!params || destroyed) return;
    if (event.key === " " || event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (playing) pause();
      else play();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      step(event.shiftKey ? MOTION_LIMITS.coarseStepSeconds : MOTION_LIMITS.stepSeconds);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      step(event.shiftKey ? -MOTION_LIMITS.coarseStepSeconds : -MOTION_LIMITS.stepSeconds);
    } else if (event.key.toLowerCase() === "r") {
      // preventDefault: the document handler maps R to "repeat-announcement"; without this the reset sentence is spoken twice (pass 346).
      event.preventDefault();
      reset();
    } else if (event.key === "Home") {
      event.preventDefault();
      seek(0);
    }
  };
  const onVisibility = (): void => {
    // Pass 344: stopPlayback alone leaves the last drawn frame on screen, so
    // the Play button stayed disabled and stage/canvas datasets kept
    // reporting playing=true while t was frozen (measured live: playing
    // "true" at t=0.75 after the hidden event) — a screen-reader learner
    // exploring by touch reads a motion that is not moving. Redraw, exactly
    // as setVisible/setReducedMotion already do on a pause, so datasets,
    // buttons and the readout all tell the truth. Never auto-resumes.
    if (typeof document !== "undefined" && document.hidden) {
      stopPlayback();
      draw();
    }
  };

  playEl.addEventListener("click", onPlayClick as never);
  pauseEl.addEventListener("click", onPauseClick as never);
  stepEl.addEventListener("click", onStepClick as never);
  resetEl.addEventListener("click", onResetClick as never);
  scrubEl.addEventListener("input", onScrubInput as never);
  scrubEl.addEventListener("change", onScrubChange as never);
  scrubEl.addEventListener("pointerup", onScrubRelease as never);
  scrubEl.addEventListener("pointercancel", onScrubRelease as never);
  canvas.addEventListener("keydown", onCanvasKey as never);
  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("visibilitychange", onVisibility);
  }

  // Pass 324: the stage can leave the viewport by scrolling while its panel
  // stays visible and the document stays unhidden — the globe (#earth) and
  // the molecule viewer already pause/defer in exactly that case, but this
  // stage kept its rAF loop running below the fold. Mirror them: leaving
  // the viewport pauses (never auto-resumes); returning only re-arms Play.
  // Guarded like the molecule viewer's observer, so non-DOM harnesses and
  // very old engines simply keep the panel/document rules above.
  if (typeof IntersectionObserver !== "undefined") {
    viewportObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        inViewport = entry.isIntersecting;
        if (!entry.isIntersecting) {
          stopPlayback();
          draw();
        }
      }
    });
    viewportObserver.observe(stage);
  }

  draw();

  return {
    setSolution,
    setRefusal,
    setVisible,
    setReducedMotion,
    play,
    pause,
    step,
    reset,
    seek,
    seekSilent,
    advance,
    snapshot,
    draw,
    destroy(): void {
      destroyed = true;
      stopPlayback();
      viewportObserver?.disconnect();
      viewportObserver = null;
      playEl.removeEventListener("click", onPlayClick as never);
      pauseEl.removeEventListener("click", onPauseClick as never);
      stepEl.removeEventListener("click", onStepClick as never);
      resetEl.removeEventListener("click", onResetClick as never);
      scrubEl.removeEventListener("input", onScrubInput as never);
      scrubEl.removeEventListener("change", onScrubChange as never);
      scrubEl.removeEventListener("pointerup", onScrubRelease as never);
      scrubEl.removeEventListener("pointercancel", onScrubRelease as never);
      canvas.removeEventListener("keydown", onCanvasKey as never);
      if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
    },
  };
}
