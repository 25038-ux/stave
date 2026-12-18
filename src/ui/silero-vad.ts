/**
 * silero-vad — always-on speech detection with Silero (AudioWorklet + Worker).
 *
 * Marker: stave-silero-vad
 *
 * Loads `@ricky0123/vad-web` MicVAD lazily (only when the learner gives the
 * gesture that starts listening), pointing every asset at the same-origin
 * `/vad/` directory that ships in `public/vad` — no CDN, no external request.
 *
 * Contract:
 *   - `start()` is idempotent and never throws: a missing model, a blocked
 *     worklet or a denied mic all resolve to `status() === "fallback"` so the
 *     caller keeps the RMS VAD path that already works.
 *   - Emits `speechStart` when the learner starts talking and `speechEnd` when
 *     they stop; the voice loop turns `speechStart` into barge-in (stop agent
 *     TTS) and `speechEnd` into the turn boundary.
 *   - `stop()`/`dispose()` tear the MicVAD down and release the mic.
 */

export type SileroVadStatus = "idle" | "loading" | "active" | "fallback" | "stopped";

export type SileroVadEvent = "speechStart" | "speechEnd";

export type SileroVadListeners = {
  onSpeechStart?: () => void;
  onSpeechEnd?: () => void;
  /** Called when the model cannot load or the mic is denied. */
  onFallback?: (reason: string) => void;
  /** Called once the always-on detector is really running. */
  onActive?: () => void;
};

/** The subset of MicVAD we use (kept structural so tests can mock it). */
export type MicVadLike = {
  start(): Promise<void> | void;
  pause?(): void;
  destroy?(): Promise<void> | void;
};

export type MicVadFactory = (options: Record<string, unknown>) => Promise<MicVadLike>;

export type SileroVadDeps = {
  /** Injected lazy loader; defaults to a dynamic import of `@ricky0123/vad-web`. */
  loadMicVad?: () => Promise<MicVadFactory>;
  /** Same-origin asset directory; defaults to `/vad/`. */
  baseAssetPath?: string;
  /** Same-origin onnx runtime directory; defaults to `/vad/`. */
  onnxWASMBasePath?: string;
  listeners?: SileroVadListeners;
  /** True when the host has no mic permission or no audio stack at all. */
  micUnavailable?: () => boolean;
};

export type SileroVad = {
  /** Starts the detector on the learner gesture. Never rejects. */
  start(): Promise<SileroVadStatus>;
  /** Stops and releases the mic (the detector stays reusable). */
  stop(): void;
  /** Permanent teardown. */
  dispose(): void;
  /** Current status. */
  status(): SileroVadStatus;
  /** True while the Silero model (not the RMS fallback) owns detection. */
  active(): boolean;
};

export const SILERO_VAD_MARKER = "stave-silero-vad";
export const SILERO_VAD_ASSET_PATH = "/vad/";
export const SILERO_VAD_ONNX_PATH = "/vad/";

/** The default lazy loader: a dynamic import of the local npm package. */
async function defaultLoadMicVad(): Promise<MicVadFactory> {
  const mod = (await import("@ricky0123/vad-web")) as unknown as {
    MicVAD?: { new (options: Record<string, unknown>): Promise<MicVadLike> | MicVadLike };
    MicVAD_new?: (options: Record<string, unknown>) => Promise<MicVadLike>;
  };
  const ctor = mod.MicVAD;
  if (ctor) {
    return (options) => Promise.resolve(new ctor(options) as MicVadLike);
  }
  if (typeof mod.MicVAD_new === "function") return (options) => Promise.resolve(mod.MicVAD_new!(options));
  throw new Error("vad-web unavailable");
}

export function createSileroVad(deps: SileroVadDeps = {}): SileroVad {
  const loadMicVad = deps.loadMicVad ?? defaultLoadMicVad;
  const baseAssetPath = deps.baseAssetPath ?? SILERO_VAD_ASSET_PATH;
  const onnxWASMBasePath = deps.onnxWASMBasePath ?? SILERO_VAD_ONNX_PATH;
  const listeners = deps.listeners ?? {};

  let state: SileroVadStatus = "idle";
  let vad: MicVadLike | null = null;
  let inflight: Promise<SileroVadStatus> | null = null;
  let disposed = false;

  function degrade(reason: string): SileroVadStatus {
    state = "fallback";
    vad = null;
    try {
      listeners.onFallback?.(reason);
    } catch {
      // A listener failure never reaches the learner.
    }
    return state;
  }

  async function boot(): Promise<SileroVadStatus> {
    if (disposed) return state;
    if (state === "active" && vad) return state;
    if (deps.micUnavailable?.()) return degrade("mic-denied");
    state = "loading";
    try {
      const factory = await loadMicVad();
      if (disposed) {
        state = "stopped";
        return state;
      }
      if (typeof factory !== "function") return degrade("vad-web-missing");
      const instance = await factory({
        baseAssetPath,
        onnxWASMBasePath,
        model: "v5",
        startOnLoad: false,
        redemptionMs: 600,
        preSpeechPadMs: 120,
        onSpeechStart: () => {
          if (disposed || state !== "active") return;
          try {
            listeners.onSpeechStart?.();
          } catch {
            /* ignore */
          }
        },
        onSpeechEnd: () => {
          if (disposed || state !== "active") return;
          try {
            listeners.onSpeechEnd?.();
          } catch {
            /* ignore */
          }
        },
      });
      if (!instance || typeof instance.start !== "function") return degrade("vad-web-missing");
      if (disposed) {
        await safeDestroy(instance);
        state = "stopped";
        return state;
      }
      await instance.start();
      vad = instance;
      state = "active";
      try {
        listeners.onActive?.();
      } catch {
        /* ignore */
      }
      return state;
    } catch (error) {
      const reason = error instanceof Error ? error.message : "vad-load-failed";
      return degrade(reason || "vad-load-failed");
    }
  }

  async function safeDestroy(instance: MicVadLike | null): Promise<void> {
    if (!instance) return;
    try {
      if (typeof instance.pause === "function") instance.pause();
    } catch {
      /* ignore */
    }
    try {
      if (typeof instance.destroy === "function") await instance.destroy();
    } catch {
      /* ignore */
    }
  }

  return {
    start(): Promise<SileroVadStatus> {
      if (disposed) return Promise.resolve(state);
      if (state === "active") return Promise.resolve(state);
      if (inflight) return inflight;
      inflight = boot().finally(() => {
        inflight = null;
      });
      return inflight;
    },
    stop(): void {
      if (disposed) return;
      const instance = vad;
      vad = null;
      if (state === "active") state = "stopped";
      void safeDestroy(instance);
    },
    dispose(): void {
      disposed = true;
      const instance = vad;
      vad = null;
      if (state !== "fallback") state = "stopped";
      void safeDestroy(instance);
    },
    status(): SileroVadStatus {
      return state;
    },
    active(): boolean {
      return state === "active";
    },
  };
}
