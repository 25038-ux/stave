import { describe, expect, it, vi } from "vitest";
import {
  createSileroVad,
  SILERO_VAD_ASSET_PATH,
  SILERO_VAD_MARKER,
  SILERO_VAD_ONNX_PATH,
  type MicVadLike,
} from "../src/ui/silero-vad";

/** A mocked `@ricky0123/vad-web` MicVAD: records options and lets the test
 * fire onSpeechStart / onSpeechEnd. */
function makeMockVad() {
  const calls: Array<Record<string, unknown>> = [];
  const state = { started: 0, destroyed: 0, options: null as Record<string, unknown> | null };
  const factory = async (options: Record<string, unknown>): Promise<MicVadLike> => {
    state.options = options;
    calls.push(options);
    return {
      start: () => {
        state.started += 1;
      },
      pause: () => {},
      destroy: () => {
        state.destroyed += 1;
      },
    };
  };
  return { factory, state, calls };
}

describe("silero-vad (stave-silero-vad)", () => {
  it("exposes the marker and the same-origin asset paths", () => {
    expect(SILERO_VAD_MARKER).toBe("stave-silero-vad");
    expect(SILERO_VAD_ASSET_PATH).toBe("/vad/");
    expect(SILERO_VAD_ONNX_PATH).toBe("/vad/");
  });

  it("starts lazily on the gesture with /vad/ assets and no external base", async () => {
    const mock = makeMockVad();
    const loadMicVad = vi.fn(async () => mock.factory);
    const vad = createSileroVad({ loadMicVad: loadMicVad as never });
    expect(loadMicVad).not.toHaveBeenCalled();
    expect(vad.status()).toBe("idle");

    const status = await vad.start();
    expect(status).toBe("active");
    expect(vad.active()).toBe(true);
    expect(mock.state.started).toBe(1);
    expect(mock.state.options?.baseAssetPath).toBe("/vad/");
    expect(mock.state.options?.onnxWASMBasePath).toBe("/vad/");
    // No absolute external URL anywhere in the assets.
    expect(String(mock.state.options?.baseAssetPath)).toMatch(/^\//);
    expect(String(mock.state.options?.onnxWASMBasePath)).toMatch(/^\//);
  });

  it("emits speechStart and speechEnd", async () => {
    const mock = makeMockVad();
    const onSpeechStart = vi.fn();
    const onSpeechEnd = vi.fn();
    const vad = createSileroVad({
      loadMicVad: async () => mock.factory,
      listeners: { onSpeechStart, onSpeechEnd },
    });
    await vad.start();
    (mock.state.options!.onSpeechStart as () => void)();
    (mock.state.options!.onSpeechEnd as () => void)();
    expect(onSpeechStart).toHaveBeenCalledTimes(1);
    expect(onSpeechEnd).toHaveBeenCalledTimes(1);
  });

  it("stop() tears the mic down and is idempotent", async () => {
    const mock = makeMockVad();
    const vad = createSileroVad({ loadMicVad: async () => mock.factory });
    await vad.start();
    vad.stop();
    vad.stop();
    expect(vad.active()).toBe(false);
    expect(mock.state.destroyed).toBe(1);
  });

  it("falls back instead of throwing when the model cannot load", async () => {
    const onFallback = vi.fn();
    const vad = createSileroVad({
      loadMicVad: async () => {
        throw new Error("model missing");
      },
      listeners: { onFallback },
    });
    await expect(vad.start()).resolves.toBe("fallback");
    expect(vad.active()).toBe(false);
    expect(onFallback).toHaveBeenCalled();
  });

  it("falls back when the mic is denied", async () => {
    const loadMicVad = vi.fn(async () => makeMockVad().factory);
    const vad = createSileroVad({ loadMicVad: loadMicVad as never, micUnavailable: () => true });
    await expect(vad.start()).resolves.toBe("fallback");
    expect(loadMicVad).not.toHaveBeenCalled();
  });

  it("never leaves an unhandled rejection when a listener throws", async () => {
    const mock = makeMockVad();
    const vad = createSileroVad({
      loadMicVad: async () => mock.factory,
      listeners: {
        onSpeechStart: () => {
          throw new Error("boom");
        },
      },
    });
    await vad.start();
    expect(() => (mock.state.options!.onSpeechStart as () => void)()).not.toThrow();
  });
});
