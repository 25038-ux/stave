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

/**
 * The one member of `@ricky0123/vad-web` this module uses. Declaring it keeps
 * the lazy import honest (a real module namespace is assignable) and makes the
 * injected seam in tests a two-line mock.
 */
export type VadModule = {
  MicVAD: {
    /** Real vad-web: a class, `new MicVAD(options)`. */
    new (options: Record<string, unknown>): Promise<MicVadLike> | MicVadLike;
    /** Test doubles (and some hosts): the `MicVAD.new` factory form. */
    statik?: unknown;
  };
};

export type SileroVadDeps = {
  /**
   * Injected lazy module loader: the seam tests mock instead of the real
   * package. When present it is the ONLY loader used — `start()` never falls
   * back to the module-level dynamic import, so a mocked module cannot be
   * silently bypassed. Resolving `null` means "vad-web unavailable".
   */
  loadModule?: () => Promise<VadModule | null>;
  /**
   * Legacy alias of `loadModule` that yields the MicVAD *factory* rather than
   * the module namespace. Kept so existing callers keep working.
   */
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
export async function loadVadModule(): Promise<VadModule | null> {
  try {
    const mod = (await import("@ricky0123/vad-web")) as unknown as {
      MicVAD?: VadModule["MicVAD"];
      MicVAD_new?: (options: Record<string, unknown>) => Promise<MicVadLike>;
    };
    if (mod?.MicVAD) return { MicVAD: mod.MicVAD };
    if (typeof mod?.MicVAD_new === "function") {
      const legacy = mod.MicVAD_new;
      return {
        MicVAD: class {
          constructor(options: Record<string, unknown>) {
            return legacy(options) as unknown as MicVadLike;
          }
        } as unknown as VadModule["MicVAD"],
      };
    }
    return null;
  } catch {
    // A missing package or a blocked import is not fatal: the RMS fallback runs.
    return null;
  }
}

/**
 * Calls the one construction entry point a module namespace offers.
 *
 * `@ricky0123/vad-web` ships `MicVAD` as a class (call it with `new`), while
 * test doubles and a few hosts expose a static `MicVAD.new(options)`. Exactly
 * ONE path is taken, so a mocked module is never instantiated twice.
 */
function instantiateMicVad(mod: VadModule, options: Record<string, unknown>): Promise<MicVadLike> {
  const holder = mod.MicVAD as unknown as {
    new (o: Record<string, unknown>): unknown;
  };
  // `typeof === "function"` means `MicVAD` is a class (real vad-web) -> `new`.
  // Otherwise it is a `MicVAD.new(options)` factory (a test double / host shim).
  if (typeof (mod.MicVAD as unknown) === "function") {
    const made = new holder(options);
    return Promise.resolve(made as MicVadLike);
  }
  const asFactory = mod.MicVAD as unknown as {
    new?: (o: Record<string, unknown>) => Promise<MicVadLike> | MicVadLike;
  };
  if (typeof asFactory.new === "function") {
    return Promise.resolve(asFactory.new(options));
  }
  // Neither a class nor a `.new` factory: let the caller degrade to RMS.
  throw new Error("vad-web MicVAD is not constructible");
}

/** Builds the MicVAD factory `boot()` awaits out of a module namespace. */
function factoryFromModule(mod: VadModule): MicVadFactory {
  return async (options) => instantiateMicVad(mod, options);
}

/** Back-compat: a factory-shaped default loader built on the module loader. */
async function defaultLoadMicVad(): Promise<MicVadFactory> {
  const mod = await loadVadModule();
  if (!mod) throw new Error("vad-web unavailable");
  return factoryFromModule(mod);
}

export function createSileroVad(deps: SileroVadDeps = {}): SileroVad {
  const loadMicVad = deps.loadMicVad ?? defaultLoadMicVad;
  /**
   * `loadModule` is the primary seam (pass 19): when the host injects it, it is
   * the only loader used. Otherwise the legacy `loadMicVad` / default dynamic
   * import path runs.
   */
  const loadModule = deps.loadModule ?? null;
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
      // The injected seam wins unconditionally; the module loader is never
      // called when the host provided `loadModule` (the pass-8 failure mode).
      const factory: MicVadFactory | null = loadModule
        ? ((mod) => (mod ? factoryFromModule(mod) : null))(await loadModule())
        : await loadMicVad();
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
