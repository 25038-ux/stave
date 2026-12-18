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
// A cold gateway /health body measured 2218 ms; 1500 ms aborted it and
// silently left server STT/TTS disabled until the backoff retry.
const PROBE_MS = 5000;
// pass 126 (marker: perf-2): measured in the built app - a static host (or an
// offline / blocked-network boot) answers GET /health with 404, which used to
// re-fire every 10 s for the life of the tab. Misses now back off exponentially
// (10s, 20s, 40s, capped at 60s); any ready answer resets the streak.
const PROBE_BACKOFF_BASE_MS = 10_000;
const PROBE_BACKOFF_MAX_MS = 60_000;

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

/**
 * Pass 30 (marker: mathcat-client): same-origin MathML -> speech/braille.
 *
 * The browser never talks to MathCAT directly; it posts the MathML to the
 * `/v1/mathcat` proxy in `server.py`, which forwards to the local MathCAT
 * service and answers `{ text, output, provider }`. The call is abortable and
 * self-timing so a hung upstream can never stall the orb.
 */
export type MathcatOptions = {
  language?: string;
  output?: "text" | "braille";
  signal?: AbortSignal;
  timeoutMs?: number;
};

export type MathcatSpeech = { text: string; output: string; provider: string };

const MATHCAT_PATH = "/v1/mathcat";
const MATHCAT_TIMEOUT_MS = 4000;

/** True when the input looks like MathML rather than plain notation. */
export function isMathML(input: unknown): boolean {
  if (typeof input !== "string") return false;
  const trimmed = input.trim();
  if (!/^<math[\s>]/i.test(trimmed)) return false;
  if (!/<\/math>\s*$/i.test(trimmed)) return false;
  // An empty <math></math> carries no notation to read.
  return /<(mi|mn|mo|mfrac|msup|msub|msqrt|mroot|mtext|mtable|mrow)[\s>/]/i.test(trimmed);
}

export async function mathcatSpeak(mathml: string, opts: MathcatOptions = {}): Promise<MathcatSpeech> {
  const trimmed = typeof mathml === "string" ? mathml.trim() : "";
  if (!isMathML(trimmed)) throw new Error("mathcat: input is not MathML");

  const payload: Record<string, unknown> = { mathml: trimmed };
  if (opts.language) payload.language = opts.language;
  if (opts.output) payload.output = opts.output;

  const controller = new AbortController();
  const timeoutMs = Number.isFinite(opts.timeoutMs) && (opts.timeoutMs ?? 0) > 0 ? opts.timeoutMs! : MATHCAT_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  opts.signal?.addEventListener("abort", onAbort);
  if (opts.signal?.aborted) controller.abort();

  try {
    const response = await fetch(MATHCAT_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`mathcat: unavailable (${response.status})`);
    const body = (await response.json()) as { text?: unknown; output?: unknown; provider?: unknown };
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text) throw new Error("mathcat: empty speech");
    return {
      text,
      output: typeof body?.output === "string" ? body.output : (opts.output ?? "text"),
      provider: typeof body?.provider === "string" && body.provider ? body.provider : "mathcat",
    };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onAbort);
  }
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
  let misses = 0;

  const probe = () => {
    if (stopped || !canUseNetwork()) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), PROBE_MS);
    fetch("/health", { method: "GET", signal: controller.signal, cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { status?: string } | null) => {
        ready = body?.status === "ready";
        voiceCaps = ready ? readVoiceCaps(body) : { tts: false, stt: false };
        if (ready) misses = 0;
        else misses += 1;
      })
      .catch(() => {
        ready = false;
        misses += 1;
        voiceCaps = { tts: false, stt: false };
      })
      .finally(() => {
        clearTimeout(timeout);
        if (!stopped) {
          const retry = Math.min(PROBE_BACKOFF_BASE_MS * 2 ** Math.max(0, misses - 1), PROBE_BACKOFF_MAX_MS);
          timer = setTimeout(probe, ready ? 30_000 : misses > 0 ? Math.min(retry, PROBE_BACKOFF_MAX_MS) : 10_000);
        }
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

// Pass 60 (marker: wire-manim-clips): the Manim clip manifest is the only
// other same-origin asset the page fetches. `fetch(` lives here (and in
// model-router.ts) so main.ts stays a network-primitive-free module.
let manimClients: Promise<unknown> | null = null;

/** Lazily loads the cached Manim clip manifest once; any failure is null. */
export function loadCachedManimManifest(): Promise<unknown> {
  if (!manimClients) {
    manimClients = fetch("/manim/clips.json")
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null);
  }
  return manimClients;
}
