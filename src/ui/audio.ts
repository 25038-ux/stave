import type { Tone, TonePlayer } from "../core/sonify";

/**
 * Web Audio tone player. The core owns tone compilation; this adapter only
 * schedules each tone. Browsers that block or lack Web Audio get a silent
 * no-op so authoring never depends on audio being available.
 *
 * Lifecycle contract:
 *  - `stop()` silences whatever is sounding right now (short fade so it does
 *    not click) and settles pending work, but leaves the context open and
 *    reusable: a stop followed by another play must still make sound.
 *  - `close()` is terminal. It stops playback, settles pending work and closes
 *    the context; afterwards every play is a silent no-op.
 */

type AudioContextLike = {
  currentTime: number;
  destination: AudioNode;
  state: string;
  createOscillator(): OscillatorNode;
  createGain(): GainNode;
  createStereoPanner?(): StereoPannerNode;
  resume?(): Promise<void>;
  close?(): Promise<void>;
};

export type TonePlayerHandle = TonePlayer & { supported: boolean; close(): void };

/** Fade applied on an explicit stop so the cut does not click. */
const STOP_FADE_S = 0.02;
/** Scheduled lifetime of one tone: 12 ms attack / 110 ms decay. */
const TONE_LIFE_S = 0.12;

type Voice = {
  oscillator: OscillatorNode;
  gain: GainNode;
  nodes: AudioNode[];
  settle: () => void;
  fadeOut: (afterS: number) => void;
};

export function createWebAudioPlayer(options: { context?: AudioContextLike | null } = {}): TonePlayerHandle {
  let context: AudioContextLike | null = options.context ?? null;
  let closed = false;
  /** Voices currently sounding; every entry settles exactly once. */
  const voices = new Set<Voice>();

  function ensureContext(): AudioContextLike | null {
    if (context || closed) return context;
    const host = globalThis as unknown as {
      AudioContext?: new () => AudioContextLike;
      webkitAudioContext?: new () => AudioContextLike;
    };
    try {
      const Ctor = host.AudioContext ?? host.webkitAudioContext;
      context = Ctor ? new Ctor() : null;
    } catch {
      context = null;
    }
    return context;
  }

  /**
   * Builds and starts one tone. `resolve` is called exactly once, either when
   * the tone ends naturally or when it is silenced by stop()/close().
   */
  function startVoice(ctx: AudioContextLike, tone: Tone, resolve: () => void): Voice {
    const now = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = tone.frequencyHz;
    const peak = Math.min(0.25, Math.max(0.01, tone.gain * 0.25));
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    const nodes: AudioNode[] = [oscillator, gain];
    let tail: AudioNode = gain;
    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = tone.pan;
      gain.connect(panner);
      tail = panner;
      nodes.push(panner);
    }
    oscillator.connect(gain);
    tail.connect(ctx.destination);

    let settled = false;
    /** Tear the graph down so long sessions cannot accumulate nodes. */
    const teardown = (): void => {
      for (const node of nodes) {
        try {
          node.disconnect();
        } catch {
          // A node that was never connected is harmless.
        }
      }
    };
    const voice: Voice = {
      oscillator,
      gain,
      nodes,
      settle: () => {
        if (settled) return;
        settled = true;
        voices.delete(voice);
        teardown();
        resolve();
      },
      /**
       * Stop with a fade: resolve now so the sweep driver never hangs, but keep
       * the graph connected until the scheduled fade has played out. Cutting
       * the gain node's downstream connection immediately (the pre-fix order)
       * silences the voice at full amplitude, which is the click the fade
       * exists to prevent.
       */
      fadeOut: (afterS: number) => {
        if (settled) return;
        settled = true;
        voices.delete(voice);
        resolve();
        setTimeout(teardown, Math.max(0, afterS * 1000) + 5);
      },
    };

    oscillator.onended = () => voice.settle();
    oscillator.start(now);
    oscillator.stop(now + TONE_LIFE_S);
    return voice;
  }

  /** Silence one sounding voice with a short fade instead of a hard cut. */
  function silence(voice: Voice): void {
    const ctx = context;
    const now = ctx ? ctx.currentTime : 0;
    try {
      voice.gain.gain.cancelScheduledValues?.(now);
      voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.gain.gain.value), now);
      voice.gain.gain.exponentialRampToValueAtTime(0.0001, now + STOP_FADE_S);
    } catch {
      // A partially scheduled envelope must never block the stop.
    }
    try {
      voice.oscillator.stop(now + STOP_FADE_S);
    } catch {
      // Already stopped: InvalidStateError is expected and harmless.
    }
    voice.fadeOut(STOP_FADE_S);
  }

  function stopVoices(): void {
    for (const voice of [...voices]) silence(voice);
    voices.clear();
  }

  function play(tone: Tone): Promise<void> {
    const ctx = ensureContext();
    if (!ctx) return Promise.resolve();
    return new Promise<void>((resolve) => {
      try {
        if (ctx.state === "suspended") void ctx.resume?.();
        voices.add(startVoice(ctx, tone, resolve));
      } catch {
        resolve();
      }
    });
  }

  return {
    get supported() {
      return !closed;
    },
    play,
    stop() {
      // Non-terminal: the context stays open so playback can resume.
      stopVoices();
      try {
        if (context?.state === "suspended") void context.resume?.();
      } catch {
        // Resuming a dead context is harmless.
      }
    },
    close() {
      stopVoices();
      closed = true;
      try {
        void context?.close?.();
      } catch {
        // An already-closed context is harmless.
      }
      context = null;
    },
  };
}
