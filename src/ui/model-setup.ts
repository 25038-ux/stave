/**
 * Pass 389: the live model layer STAVE boots with (marker: model-setup).
 *
 * The browser never holds a key. The only network provider is the same-origin
 * proxy served by `server.py`, and it is registered only after `/health`
 * answers, so a static file copy of the app spends no failed requests. Any
 * additional provider comes from `window.STAVE_MODEL_PROVIDERS`, which is data,
 * not code: the registry accepts any number of entries.
 */
import { createModelRouter, httpProvider, readProviderConfig, type ModelProvider, type ModelRouter } from "./model-router";

declare global {
  interface Window {
    STAVE_MODEL_PROVIDERS?: unknown;
    STAVE_MODEL_ENDPOINT?: unknown;
  }
}

export const ROUTER_LOCAL_FALLBACK =
  "I can still walk this through step by step. Ask me to repeat the last line.";

// The learner's brain. `noesis-tutor` is the gateway alias led by the fast
// healthy providers (Groq, Gemini); Ember and NIM are the development backbone
// for the STAVE agents, not the tutor. Flash and voice models join the same
// alias later through the provider registry, with no client change.
const PROXY_MODEL = "noesis-tutor";
const PROXY_PATH = "/v1/chat/completions";
const PROBE_MS = 1500;

type VoiceCaps = { tts: boolean; stt: boolean };
let voiceCaps: VoiceCaps = { tts: false, stt: false };

/** True once `/health` reports the server-side voice pipeline is available. */
export function serverVoiceReady(kind: "tts" | "stt"): boolean {
  return kind === "tts" ? voiceCaps.tts : voiceCaps.stt;
}

function readVoiceCaps(body: unknown): VoiceCaps {
  const voice = (body as { voice?: { tts?: unknown; stt?: unknown } } | null)?.voice;
  return {
    tts: Array.isArray(voice?.tts) && voice.tts.length > 0,
    stt: Array.isArray(voice?.stt) && voice.stt.length > 0,
  };
}

function canUseNetwork(): boolean {
  return typeof window !== "undefined" && /^https?:$/.test(window.location.protocol);
}

export type ServerSpeech = {
  stream: ReadableStream<Uint8Array>;
  sampleRate: number;
  provider: string;
};

/** Streams PCM16LE mono speech from the same-origin server proxy. */
export async function serverSpeak(
  input: string,
  opts: { signal?: AbortSignal; voice?: string } = {},
): Promise<ServerSpeech> {
  const payload: Record<string, unknown> = { model: "stave-voice", input, stream: true };
  if (opts.voice) payload.voice = opts.voice;
  const response = await fetch("/v1/audio/speech", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "audio/L16" },
    body: JSON.stringify(payload),
    signal: opts.signal,
    cache: "no-store",
  });
  if (!response.ok || !response.body) throw new Error("voice: speech unavailable");
  const type = response.headers.get("Content-Type") ?? "";
  const rate = /rate=(\d+)/i.exec(type);
  const sampleRate = rate ? Number(rate[1]) : 24000;
  return {
    stream: response.body,
    sampleRate: Number.isFinite(sampleRate) && sampleRate >= 8000 ? sampleRate : 24000,
    provider: response.headers.get("X-Voice-Provider") ?? "stave-voice",
  };
}

/** Sends a WAV clip to the same-origin Whisper transcription proxy. */
export async function serverTranscribe(
  wav: Blob,
  opts: { signal?: AbortSignal; language?: string } = {},
): Promise<{ text: string; provider: string }> {
  const form = new FormData();
  form.set("file", wav, "speech.wav");
  form.set("model", "stave-whisper");
  form.set("language", opts.language ?? "en");
  const response = await fetch("/v1/audio/transcriptions", {
    method: "POST",
    body: form,
    signal: opts.signal,
    cache: "no-store",
  });
  if (!response.ok) throw new Error("voice: transcription unavailable");
  const body = (await response.json()) as { text?: unknown };
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) throw new Error("voice: empty transcript");
  return { text, provider: response.headers.get("X-Voice-Provider") ?? "stave-whisper" };
}

/**
 * Starts the health probe. Resolves true once the proxy answers, and keeps
 * re-probing so a server that comes back is used again without a reload.
 */
export function watchProxy(): { ready(): boolean; stop(): void } {
  let ready = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  const probe = () => {
    if (stopped || !canUseNetwork()) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), PROBE_MS);
    fetch("/health", { method: "GET", signal: controller.signal, cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { status?: string } | null) => {
        ready = body?.status === "ready";
        voiceCaps = ready ? readVoiceCaps(body) : { tts: false, stt: false };
      })
      .catch(() => {
        ready = false;
        voiceCaps = { tts: false, stt: false };
      })
      .finally(() => {
        clearTimeout(timeout);
        if (!stopped) timer = setTimeout(probe, ready ? 30_000 : 10_000);
      });
  };

  probe();
  return {
    ready: () => ready,
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
  };
}

export function createStaveRouter(local: () => string = () => ROUTER_LOCAL_FALLBACK): ModelRouter {
  const probe = watchProxy();
  const providers: ModelProvider[] = [];

  const endpoint =
    typeof window !== "undefined" && typeof window.STAVE_MODEL_ENDPOINT === "string" && window.STAVE_MODEL_ENDPOINT !== ""
      ? window.STAVE_MODEL_ENDPOINT
      : PROXY_PATH;
  const proxy = httpProvider({ id: "stave-proxy", endpoint, model: PROXY_MODEL, priority: 10 });
  if (proxy) {
    providers.push({ ...proxy, available: () => probe.ready() });
  }

  const router = createModelRouter({
    local,
    providers,
    hedgeMs: 900,
    // The gateway hedges across providers and answers a small turn in 1-3 s,
    // sometimes longer when a free route is slow. Wait long enough for a real
    // answer, then answer locally instead of stalling.
    fallbackAfterMs: 9000,
    timeoutMs: 14000,
  });

  if (typeof window !== "undefined") {
    router.registerAll(readProviderConfig(window.STAVE_MODEL_PROVIDERS));
  }
  return router;
}
