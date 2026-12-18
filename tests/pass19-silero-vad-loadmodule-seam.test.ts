/**
 * pass 19 — regression for the pass-8 failure mode.
 *
 * Pass 8 shipped `start()` calling the module-level loader unconditionally, so
 * a test that injected a mocked `@ricky0123/vad-web` through the seam named in
 * the priority (`loadModule`) was never used and the mock never booted.
 *
 * The contract asserted here is the priority's, verbatim:
 *   `loadModule?: () => Promise<VadModule | null>` on SileroVadOptions and
 *   `options.loadModule ? await options.loadModule() : await loadVadModule()`
 *   inside start().
 */
import { describe, expect, it, vi } from "vitest";
import {
  createSileroVad,
  SILERO_VAD_MARKER,
  type MicVadLike,
  type VadModule,
} from "../src/ui/silero-vad";

/**
 * Reads `src/ui/silero-vad.ts` without depending on `@types/node` (the client
 * tsconfig does not ship Node globals, and this file is type-checked with it).
 */
function readOwnSource(): Promise<string> {
  return import(
    // `@types/node` is not part of the client tsconfig, so the specifier is
    // resolved at runtime (vitest) via a non-literal import.
    "node:fs" as string
  ).then((fs: { readFileSync: (p: string, e: string) => string }) =>
    fs.readFileSync("src/ui/silero-vad.ts", "utf8"),
  );
}

/** A mocked `@ricky0123/vad-web` module namespace: only `MicVAD` matters. */
function makeMockVadModule() {
  const state = {
    options: null as Record<string, unknown> | null,
    constructed: 0,
    started: 0,
    destroyed: 0,
  };
  const MicVAD = {
    new: async (options: Record<string, unknown>): Promise<MicVadLike> => {
      state.constructed += 1;
      state.options = options;
      return {
        start: () => {
          state.started += 1;
        },
        pause: () => {},
        destroy: () => {
          state.destroyed += 1;
        },
      };
    },
  };
  const mod: VadModule = { MicVAD: MicVAD as unknown as VadModule["MicVAD"] };
  return { mod, state };
}

describe("pass19 silero-vad loadModule seam (stave-silero-vad)", () => {
  it("keeps the stave-silero-vad marker in the owning module", async () => {
    expect(SILERO_VAD_MARKER).toBe("stave-silero-vad");
    const source = await readOwnSource();
    expect(source).toContain("stave-silero-vad");
  });

  it("start() uses the injected loadModule seam, not the real module loader", async () => {
    const mock = makeMockVadModule();
    const loadModule = vi.fn(async () => mock.mod);
    const vad = createSileroVad({ loadModule });

    // Lazy: nothing is loaded before the learner gesture.
    expect(loadModule).not.toHaveBeenCalled();
    expect(vad.status()).toBe("idle");

    await expect(vad.start()).resolves.toBe("active");
    expect(loadModule).toHaveBeenCalledTimes(1);
    expect(mock.state.constructed).toBe(1);
    expect(mock.state.started).toBe(1);
    expect(vad.active()).toBe(true);
    // Same-origin assets only.
    expect(mock.state.options?.baseAssetPath).toBe("/vad/");
    expect(mock.state.options?.onnxWASMBasePath).toBe("/vad/");
  });

  it("the injected seam drives speechStart -> barge-in and speechEnd", async () => {
    const mock = makeMockVadModule();
    const onSpeechStart = vi.fn();
    const onSpeechEnd = vi.fn();
    const vad = createSileroVad({
      loadModule: async () => mock.mod,
      listeners: { onSpeechStart, onSpeechEnd },
    });
    await vad.start();
    const options = mock.state.options!;
    (options.onSpeechStart as () => void)();
    (options.onSpeechEnd as () => void)();
    expect(onSpeechStart).toHaveBeenCalledTimes(1);
    expect(onSpeechEnd).toHaveBeenCalledTimes(1);
  });

  it("stop() destroys the mic obtained through the seam and start() is idempotent", async () => {
    const mock = makeMockVadModule();
    const loadModule = vi.fn(async () => mock.mod);
    const vad = createSileroVad({ loadModule });
    await vad.start();
    await vad.start();
    expect(loadModule).toHaveBeenCalledTimes(1);
    expect(mock.state.constructed).toBe(1);
    vad.stop();
    vad.stop();
    expect(vad.active()).toBe(false);
    expect(mock.state.destroyed).toBe(1);
  });

  it("falls back to the RMS path when the seam resolves null", async () => {
    const onFallback = vi.fn();
    const vad = createSileroVad({
      loadModule: async () => null,
      listeners: { onFallback },
    });
    await expect(vad.start()).resolves.toBe("fallback");
    expect(vad.active()).toBe(false);
    expect(onFallback).toHaveBeenCalledWith("vad-web-missing");
  });

  it("falls back when the seam throws and never leaves an unhandled rejection", async () => {
    const onFallback = vi.fn();
    const vad = createSileroVad({
      loadModule: async () => {
        throw new Error("vad-web unavailable");
      },
      listeners: { onFallback },
    });
    await expect(vad.start()).resolves.toBe("fallback");
    expect(vad.active()).toBe(false);
    expect(onFallback).toHaveBeenCalled();
  });

  it("falls back when the mic is denied, without loading the module", async () => {
    const mock = makeMockVadModule();
    const loadModule = vi.fn(async () => mock.mod);
    const vad = createSileroVad({ loadModule, micUnavailable: () => true });
    await expect(vad.start()).resolves.toBe("fallback");
    expect(loadModule).not.toHaveBeenCalled();
  });

  it("no unhandled rejection and no console output in the client source", async () => {
    const source = await readOwnSource();
    expect(source).not.toMatch(/\bconsole\s*\.\s*(log|info|warn|error|debug)\s*\(/);
    expect(source).not.toMatch(/\bfetch\s*\(/);
  });
});

/**
 * The real `@ricky0123/vad-web` namespace exposes `MicVAD` as a *class*
 * (`new MicVAD(options)`), not as a `{ new: fn }` object. Both shapes must
 * construct exactly once — a seam that only understood one of them would
 * silently fall back to RMS in production while its tests stayed green.
 */
describe("pass19 silero-vad accepts the real vad-web class shape", () => {
  it("constructs a class-form MicVAD exactly once via the seam", async () => {
    const state = {
      constructed: 0,
      started: 0,
      options: null as Record<string, unknown> | null,
    };
    class FakeMicVAD {
      constructor(options: Record<string, unknown>) {
        state.constructed += 1;
        state.options = options;
      }
      start() {
        state.started += 1;
      }
      pause() {}
      destroy() {}
    }
    const vad = createSileroVad({
      loadModule: async () =>
        ({ MicVAD: FakeMicVAD }) as unknown as VadModule,
    });
    await expect(vad.start()).resolves.toBe("active");
    expect(state.constructed).toBe(1);
    expect(state.started).toBe(1);
    expect(state.options?.baseAssetPath).toBe("/vad/");
    expect(state.options?.onnxWASMBasePath).toBe("/vad/");
    vad.stop();
    expect(vad.active()).toBe(false);
  });
});
