import type { Tone, TonePlayer } from "../core/sonify";

/**
 * Web Audio tone player. The core owns tone compilation; this adapter only
 * schedules each tone. Browsers that block or lack Web Audio get a silent
 * no-op so authoring never depends on audio being available.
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

export function createWebAudioPlayer(options: { context?: AudioContextLike | null } = {}): TonePlayerHandle {
  let context: AudioContextLike | null = options.context ?? null;
  let closed = false;
  let resolveActive: (() => void) | null = null;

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

  function play(tone: Tone): Promise<void> {
    const ctx = ensureContext();
    if (!ctx) return Promise.resolve();
    try {
      if (ctx.state === "suspended") void ctx.resume?.();
      const now = ctx.currentTime;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = tone.frequencyHz;
      const peak = Math.min(0.25, Math.max(0.01, tone.gain * 0.25));
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(peak, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      let tail: AudioNode = gain;
      if (ctx.createStereoPanner) {
        const panner = ctx.createStereoPanner();
        panner.pan.value = tone.pan;
        gain.connect(panner);
        tail = panner;
      }
      oscillator.connect(gain);
      tail.connect(ctx.destination);
      oscillator.start(now);
      oscillator.stop(now + 0.12);
      return new Promise<void>((resolve) => {
        resolveActive = resolve;
        oscillator.onended = () => {
          resolveActive = null;
          resolve();
        };
      });
    } catch {
      return Promise.resolve();
    }
  }

  return {
    get supported() {
      return context !== null || !closed;
    },
    play,
    stop() {
      closed = true;
      resolveActive?.();
      resolveActive = null;
      try {
        void context?.close?.();
      } catch {
        // An already-closed context is harmless.
      }
      context = null;
    },
    close() {
      this.stop();
    },
  };
}
