import type { NodeKind } from "./types";
import { echoValue } from "./labels";

/** ClearSpeak-derived registers. Wording is a design default, not a validated optimum. */
export type Register = "terse" | "standard" | "verbose";
export type SpeechEvent = "focus" | "enter" | "exit" | "move";
export type AnnouncementMode = "instrument" | "screen-reader" | "off";

export type Utterance = {
  text: string;
  /** Dimensionless Web Speech pitch ratio in [0,2]. Never a frequency in Hz. */
  pitch: number;
  rate: number;
  gapAfterMs: number;
};

export type SpeechNode = { kind: NodeKind; value?: string };

export const REGISTER_RATE: Record<Register, number> = {
  terse: 1.15,
  standard: 0.95,
  verbose: 0.9,
};

/**
 * User speech-speed multiplier.
 *
 * `REGISTER_RATE` is a per-register engineering default, not a reading speed
 * every listener wants: an experienced screen-reader user typically runs much
 * faster, and a first-time listener often wants slower. Web Speech `rate` is a
 * dimensionless ratio (1 = the voice default) and the browser accepts roughly
 * 0.1-10, so the author can scale the register rate instead of being stuck with
 * one fixed speed. The bounds are deliberately narrow enough that the scaled
 * rate stays inside that documented range for all three registers.
 */
export const SPEECH_SPEED = { min: 0.6, max: 1.8, step: 0.1, default: 1 } as const;

/** Clamps a speed multiplier; non-finite input falls back to the default. */
export function clampSpeechSpeed(value: number | null | undefined): number {
  const speed =
    typeof value === "number" && Number.isFinite(value) ? value : SPEECH_SPEED.default;
  const bounded = Math.min(SPEECH_SPEED.max, Math.max(SPEECH_SPEED.min, speed));
  // One decimal of resolution is what the control offers; rounding here keeps
  // e.g. 0.9 * 1.1 from leaking 0.9900000000000001 into a stored utterance.
  return Math.round(bounded * 10) / 10;
}

/**
 * Register order used by the V shortcut and the settings radio group: the same
 * three names, from fewest words to most. Declared here next to `Register` so a
 * key that cycles registers and the on-screen control cannot drift apart.
 */
export const REGISTER_ORDER: readonly Register[] = ["terse", "standard", "verbose"];

/** Display and spoken name for a register. */
export const REGISTER_LABEL: Record<Register, string> = {
  terse: "Terse",
  standard: "Standard",
  verbose: "Verbose",
};

/**
 * Next register in `REGISTER_ORDER`, wrapping verbose back to terse. An unknown
 * value (corrupt storage) resolves to the first register instead of throwing.
 */
export function nextRegister(register: Register): Register {
  const index = REGISTER_ORDER.indexOf(register);
  return REGISTER_ORDER[(index + 1) % REGISTER_ORDER.length];
}

/** The `rate` sent to the voice: register default times the author's speed. */
export function scaledRate(register: Register, speed?: number | null): number {
  return Math.round(REGISTER_RATE[register] * clampSpeechSpeed(speed) * 100) / 100;
}

/** Web Speech pitch is a 0-2 ratio; the spec's +/-8 Hz cannot be sent directly. */
export const SPEECH_PITCH = {
  min: 0,
  max: 2,
  base: 1,
  enterDelta: 0.08,
  exitDelta: -0.08,
} as const;

export const STRUCTURAL_GAP_MS = 90;

export const SPEECH_TEMPLATES: Record<NodeKind, Record<Register, string>> = {
  Row: { terse: "row", standard: "row", verbose: "row begins" },
  Term: { terse: "term {value}", standard: "term {value}", verbose: "term {value}, value" },
  Op: { terse: "op {value}", standard: "operator {value}", verbose: "operator {value}, binary operation" },
  Group: { terse: "paren", standard: "open paren", verbose: "grouping begins, open parenthesis" },
  Frac: { terse: "frac", standard: "numerator", verbose: "fraction begins, numerator" },
  Sup: { terse: "sup", standard: "exponent", verbose: "superscript, exponent" },
  Sub: { terse: "sub", standard: "subscript", verbose: "subscript, index" },
  Root: { terse: "root", standard: "square root", verbose: "radical, square root" },
  Func: { terse: "func {value}", standard: "function {value}", verbose: "function application, {value}" },
  Delim: { terse: "delim {value}", standard: "delimiter {value}", verbose: "delimiting bar, {value}" },
  Unit: { terse: "unit {value}", standard: "unit {value}", verbose: "unit of measure, {value}" },
  Vector: { terse: "vec {value}", standard: "vector {value}", verbose: "vector quantity, {value}" },
  Greek: { terse: "greek {value}", standard: "Greek letter {value}", verbose: "Greek symbol, {value}" },
  Charge: { terse: "charge {value}", standard: "charge {value}", verbose: "electrical charge, {value}" },
  Arrow: { terse: "arrow {value}", standard: "arrow {value}", verbose: "reaction arrow, {value}" },
  State: { terse: "state {value}", standard: "state {value}", verbose: "phase state, {value}" },
};

export function clampPitchRatio(value: number): number {
  if (!Number.isFinite(value)) return SPEECH_PITCH.base;
  return Math.min(SPEECH_PITCH.max, Math.max(SPEECH_PITCH.min, value));
}

export function compileUtterance(
  kind: NodeKind,
  register: Register,
  options: { event?: SpeechEvent; value?: string; pitchRatio?: number } = {},
): Utterance {
  const template = SPEECH_TEMPLATES[kind][register];
  // A pasted value can be thousands of characters; speech echoes a bounded
  // head plus the true length instead of queuing minutes of digits (Pass 138).
  const value = echoValue(options.value);
  let text = template;
  if (value) text = text.includes("{value}") ? text.replaceAll("{value}", value) : `${text} ${value}`;
  else text = text.replace(/\s*\{value\}/g, "").replace(/\s+/g, " ").trim();

  const event = options.event ?? "focus";
  const base = options.pitchRatio ?? SPEECH_PITCH.base;
  const delta = event === "enter" ? SPEECH_PITCH.enterDelta : event === "exit" ? SPEECH_PITCH.exitDelta : 0;
  const structural = event === "enter" || event === "exit";

  return {
    text,
    rate: REGISTER_RATE[register],
    pitch: clampPitchRatio(base + delta),
    gapAfterMs: structural ? STRUCTURAL_GAP_MS : 0,
  };
}

export function compileNode(node: SpeechNode, register: Register, event: SpeechEvent = "focus"): Utterance {
  return compileUtterance(node.kind, register, { event, value: node.value });
}

type QueueEntry = { utterance: Utterance; move: boolean };

/** FIFO utterance queue. Rapid cursor moves can coalesce to the latest node. */
export class UtteranceQueue {
  private entries: QueueEntry[] = [];
  private readonly maxSize: number;

  constructor(options: { maxSize?: number } = {}) {
    this.maxSize = Math.max(1, Math.floor(options.maxSize ?? 32));
  }

  get size(): number {
    return this.entries.length;
  }

  enqueue(utterance: Utterance): void {
    this.push({ utterance, move: false });
  }

  enqueueMove(utterance: Utterance): void {
    const last = this.entries[this.entries.length - 1];
    if (last?.move) {
      last.utterance = utterance;
      return;
    }
    this.push({ utterance, move: true });
  }

  private push(entry: QueueEntry): void {
    if (this.entries.length >= this.maxSize) this.entries.shift();
    this.entries.push(entry);
  }

  dequeue(): Utterance | undefined {
    return this.entries.shift()?.utterance;
  }

  drain(): Utterance[] {
    const out = this.entries.map((entry) => entry.utterance);
    this.entries = [];
    return out;
  }

  clear(): void {
    this.entries = [];
  }
}

export interface SpeechAdapter {
  speak(utterance: Utterance): void | Promise<void>;
  cancel(): void;
}

function isThenable(value: unknown): value is Promise<void> {
  return typeof (value as Promise<void> | undefined)?.then === "function";
}

/** Wraps an adapter with a generation token so cancelled speech cannot land later. */
export class CancellablePlayback {
  /** Token of the most recently started play; 0 means nothing has played. */
  private currentToken = 0;
  private tokenCounter = 0;
  /** Token cancelled by `cancel()`; stale plays must not overwrite newer state. */
  private cancelledToken: number | null = null;
  /** Token whose async speak has not settled yet, or null. Sync plays are never pending. */
  private pendingToken: number | null = null;

  constructor(private readonly adapter: SpeechAdapter) {}

  /** True only when the most recent play is the one that was cancelled. */
  get isCancelled(): boolean {
    return this.cancelledToken !== null && this.cancelledToken === this.currentToken;
  }

  async play(utterance: Utterance): Promise<boolean> {
    const token = ++this.tokenCounter;
    this.currentToken = token;
    const result = this.adapter.speak(utterance);
    if (!isThenable(result)) return true;
    this.pendingToken = token;
    await result;
    if (this.pendingToken === token) this.pendingToken = null;
    if (this.cancelledToken === token) return false;
    // A newer play supersedes this one even if it was never explicitly cancelled.
    if (token !== this.currentToken) return false;
    return true;
  }

  cancel(): void {
    // Only an in-flight play can be cancelled; a finished sync play stays uncancelled.
    if (this.pendingToken !== null) this.cancelledToken = this.pendingToken;
    this.adapter.cancel();
  }
}

export type AnnouncementRoute = {
  browserSpeechText: string | null;
  liveRegionText: string | null;
};

/** Exactly one channel owns an announcement, preventing duplicate competing voices. */
export function routeAnnouncement(mode: AnnouncementMode, text: string): AnnouncementRoute {
  if (mode === "instrument") return { browserSpeechText: text, liveRegionText: null };
  if (mode === "screen-reader") return { browserSpeechText: null, liveRegionText: text };
  return { browserSpeechText: null, liveRegionText: null };
}

/** Emits a position announcement every N moves; finalize guarantees the final node. */
export class CursorAnnouncer {
  private moves = 0;
  private finalized = false;

  constructor(private readonly everyMoves = 3) {
    if (!Number.isInteger(everyMoves) || everyMoves <= 0) {
      throw new RangeError("everyMoves must be a positive integer");
    }
  }

  move(): boolean {
    this.moves += 1;
    this.finalized = false;
    return this.moves % this.everyMoves === 0;
  }

  finalize(): boolean {
    if (this.finalized) return false;
    this.finalized = true;
    return true;
  }
}

type UtteranceCtor = new (text: string) => SpeechSynthesisUtterance;
type SynthLike = { speak(u: SpeechSynthesisUtterance): void; cancel(): void };

/** Browser adapter. Returns a no-op adapter when speech synthesis is unavailable. */
export function createBrowserSpeechAdapter(synth?: SynthLike): SpeechAdapter {
  const host = globalThis as unknown as {
    speechSynthesis?: SynthLike;
    SpeechSynthesisUtterance?: UtteranceCtor;
  };
  const target = synth ?? host.speechSynthesis;
  const Ctor = host.SpeechSynthesisUtterance;
  if (!target || !Ctor) return { speak: () => {}, cancel: () => {} };
  return {
    speak(utterance) {
      const u = new Ctor(utterance.text);
      u.rate = utterance.rate;
      u.pitch = utterance.pitch;
      target.speak(u);
    },
    cancel() {
      target.cancel();
    },
  };
}

export const SPEECH_MODE_STORAGE_KEY = "stave.speech.mode";
const ANNOUNCEMENT_MODES: readonly AnnouncementMode[] = ["instrument", "screen-reader", "off"];

export type SpeechModeStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

/** One owning channel by default; unknown or unreadable storage keeps the default. */
export function readAnnouncementMode(storage?: SpeechModeStorage | null): AnnouncementMode {
  try {
    const store = storage ??
      (globalThis as unknown as { localStorage?: SpeechModeStorage }).localStorage;
    const raw = store?.getItem(SPEECH_MODE_STORAGE_KEY);
    if (ANNOUNCEMENT_MODES.includes(raw as AnnouncementMode)) return raw as AnnouncementMode;
  } catch {
    // Blocked storage must not break announcement routing.
  }
  return "instrument";
}

export function writeAnnouncementMode(
  storage: SpeechModeStorage | null | undefined,
  mode: AnnouncementMode,
): AnnouncementMode {
  try {
    const store = storage ??
      (globalThis as unknown as { localStorage?: SpeechModeStorage }).localStorage;
    store?.setItem(SPEECH_MODE_STORAGE_KEY, mode);
  } catch {
    // Persistence is best effort; the mode still applies for this session.
  }
  return mode;
}

export type SpeechPlayerOptions = {
  /** Injectable delay so structural gaps are testable without real timers. */
  wait?: (ms: number) => Promise<void>;
};

/**
 * FIFO speaker over the utterance queue. Owner of one channel: the caller must
 * not also feed a live region for the same event (see routeAnnouncement).
 */
export class SpeechPlayer {
  private queue: Utterance[] = [];
  private current: Utterance | null = null;
  private generation = 0;
  private pumpPromise: Promise<void> | null = null;
  private readonly wait: (ms: number) => Promise<void>;

  constructor(private readonly adapter: SpeechAdapter, options: SpeechPlayerOptions = {}) {
    this.wait = options.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  get isSpeaking(): boolean {
    return this.current !== null || this.queue.length > 0;
  }

  get currentUtterance(): Utterance | null {
    return this.current;
  }

  enqueue(utterance: Utterance): void {
    this.queue.push(utterance);
    if (!this.pumpPromise) this.startPump();
  }

  async flush(): Promise<void> {
    while (this.pumpPromise) {
      const running = this.pumpPromise;
      await running;
      if (this.pumpPromise === running) this.pumpPromise = null;
    }
  }

  cancel(): void {
    this.generation += 1;
    this.queue = [];
    this.current = null;
    this.adapter.cancel();
  }

  private startPump(): void {
    const generation = this.generation;
    const run = this.pump(generation);
    this.pumpPromise = run;
    void run.then(() => {
      if (this.pumpPromise === run) this.pumpPromise = null;
      if (this.queue.length > 0) this.startPump();
    });
  }

  private async pump(generation: number): Promise<void> {
    while (this.queue.length > 0) {
      const next = this.queue.shift()!;
      this.current = next;
      const result = this.adapter.speak(next);
      // A synchronous speak still yields once so rapid enqueues batch FIFO.
      if (isThenable(result)) await result;
      else await Promise.resolve();
      if (generation !== this.generation) break;
      if (next.gapAfterMs > 0) await this.wait(next.gapAfterMs);
      if (generation !== this.generation) break;
      this.current = null;
    }
    if (generation === this.generation) this.current = null;
  }
}
