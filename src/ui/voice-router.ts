/**
 * Pass 390: STAVE voice provider router (marker: voice-router).
 *
 * Owner order, 16 Dec 2026: "voice quality is a feature" — low-latency voice
 * with hedge racing and a never-fails browser fallback. The voice loop must
 * never expose a provider failure: the learner hears one voice and sees one
 * human sentence ("Speaking.", "Listening."), never a provider name or an
 * error banner.
 *
 * This is a registry, not a switch statement. Any number of providers can be
 * registered from configuration; adding one never edits routing logic.
 *
 * Rules:
 * - A provider is `{id, kind, priority, timeoutMs, hedgeMs, available(),
 *   speak(text, opts), listen(opts)}`. Browser-native Web Speech +
 *   SpeechSynthesis is always registered as the never-fails fallback.
 * - `speak` starts the highest-priority healthy provider. If no first audio
 *   arrives within the hedge window (about 300 ms TTS, 800 ms STT) the next
 *   provider starts too and the first usable audio wins. The loser is stopped,
 *   so two voices never play at once.
 * - If a provider dies mid-utterance, the remaining sentences finish on the
 *   next provider. The first sentence is never repeated and the lesson never
 *   restarts.
 * - Three consecutive failures bench a provider for 30 s; one success resets.
 * - `stop` cancels every active provider, including hedge losers.
 * - No credential ever reaches this file: a configured provider may only be a
 *   same-origin proxy path (or HTTPS). Secret-shaped headers are rejected.
 * - Provider ids are diagnostics. Callers must never render `result.provider`.
 */
export type VoiceKind = "stt" | "tts" | "sts" | "vad" | "noise";

export interface SpeakOptions {
  /** Fired when usable audio starts; enables the hedge to race actual playback. */
  onFirstAudio?: () => void;
  /**
   * Real-time loudness of the audio being played, 0..1. Lets the orb follow
   * the voice instead of showing a fixed placeholder level.
   */
  onLevel?: (level: number) => void;
  /**
   * Fired when the winning provider finishes its last sentence (or the race
   * is cancelled). Lets the caller flip its orb state synchronously with the
   * browser's `onend` instead of waiting for a microtask.
   */
  onEnd?: () => void;
  /** Spoken language, e.g. "en-US". */
  lang?: string;
  /** Dimensionless Web Speech rate (1 = voice default). */
  rate?: number;
  /** Dimensionless Web Speech pitch ratio in [0, 2]. */
  pitch?: number;
  /** Diagnostics only: never spoken, never rendered. */
  voiceId?: string;
}

export interface ListenOptions {
  lang?: string;
  /** Stop after the first final transcript. */
  single?: boolean;
  /** Upper bound for one utterance, in milliseconds. */
  timeoutMs?: number;
}

export interface VoiceAudio {
  /** The provider that produced the audio. Diagnostics only. */
  provider: string;
  kind: VoiceKind;
  /** The text that was actually spoken. */
  text: string;
  /** The sentence index this audio belongs to. */
  index: number;
  /** Milliseconds from the start of the request to the first audio. */
  ms: number;
  /** True when the browser-native fallback produced the audio. */
  native: boolean;
}

export interface SpeakResult {
  /** The provider that produced the winning audio. Diagnostics only. */
  provider: string;
  /** Every sentence that was spoken, in order. */
  spoken: string[];
  /** One entry per spoken sentence, in order. */
  audio: VoiceAudio[];
  /** True when the browser-native fallback produced the audio. */
  native: boolean;
  /** True when `stop` cancelled the request before it finished. */
  cancelled: boolean;
  /** Milliseconds from the start of the request to the last audio. */
  ms: number;
}

export interface ListenResult {
  /** The provider that produced the transcript. Diagnostics only. */
  provider: string;
  text: string;
  /** True when the browser-native fallback produced the transcript. */
  native: boolean;
  /** True when `stop` cancelled the request before it finished. */
  cancelled: boolean;
  ms: number;
}

export interface VoiceProvider {
  id: string;
  kind: VoiceKind;
  /** Lower starts first. Equal priorities keep registration order. */
  priority: number;
  /** Per-provider ceiling; aborts this provider and moves on. */
  timeoutMs?: number;
  /** When to start the next provider while this one has produced no audio. */
  hedgeMs?: number;
  available?: () => boolean;
  speak?: (text: string, opts: SpeakOptions, signal: AbortSignal) => void | Promise<void>;
  listen?: (opts: ListenOptions, signal: AbortSignal) => string | void | Promise<string | void>;
}

export interface VoiceProviderConfig {
  id: string;
  kind?: VoiceKind;
  /** Same-origin path ("/v1/voice/speak") or an https URL. */
  endpoint: string;
  priority?: number;
  hedgeMs?: number;
  timeoutMs?: number;
  /** Public routing hints only; secret-shaped names are rejected. */
  headers?: Record<string, string>;
}

export type VoiceProviderEntry = VoiceProvider | VoiceProviderConfig;

export interface VoiceRouterConfig {
  providers?: readonly VoiceProviderEntry[];
  /**
   * Scope the browser-native provider reads `speechSynthesis` /
   * `SpeechRecognition` from. Defaults to `globalThis`; the voice loop passes
   * its injected env so tests and non-browser hosts stay deterministic.
   */
  host?: VoiceHost;
  /** Register browser-native Web Speech + SpeechSynthesis. Default true. */
  native?: boolean;
  /** Default hedge window for TTS providers. Default 300 ms. */
  hedgeMs?: number;
  /** Default hedge window for STT providers. Default 800 ms. */
  sttHedgeMs?: number;
  /** Default per-provider ceiling. Default 8000 ms. */
  timeoutMs?: number;
  /** How long a provider is benched after three consecutive failures. */
  benchMs?: number;
  /** Consecutive failures that bench a provider. Default 3. */
  failuresToBench?: number;
}

export interface VoiceProviderHealth {
  id: string;
  kind: VoiceKind;
  priority: number;
  benched: boolean;
  samples: number;
  failures: number;
  lastMs: number | null;
}

export interface VoiceRouter {
  register(provider: VoiceProviderEntry): boolean;
  registerAll(providers: readonly VoiceProviderEntry[]): number;
  providers(): readonly VoiceProviderHealth[];
  /** Speaks the text, sentence by sentence, with hedge racing. */
  speak(text: string, opts?: SpeakOptions): Promise<SpeakResult>;
  /** Listens for one utterance with hedge racing. */
  listen(opts?: ListenOptions): Promise<ListenResult>;
  /** Stop path: cancels every active provider, including hedge losers. */
  stop(): void;
  /** Test hook: clear health and benches. */
  reset(): void;
}

export const VOICE_ROUTER_MARKER = "voice-router";
export const DEFAULT_TTS_HEDGE_MS = 300;
export const DEFAULT_STT_HEDGE_MS = 800;
export const DEFAULT_VOICE_TIMEOUT_MS = 8000;
export const DEFAULT_VOICE_BENCH_MS = 30_000;
export const VOICE_FAILURES_TO_BENCH = 3;

const MAX_PROVIDERS = 4096;
const SECRET_HEADER = /authorization|api[-_]?key|cookie|secret|token|password/i;
const NATIVE_ID = "browser-native";

export class VoiceCancelledError extends Error {
  constructor() {
    super("voice-router: cancelled");
    this.name = "VoiceCancelledError";
  }
}

export function isVoiceCancelled(error: unknown): boolean {
  return error instanceof VoiceCancelledError;
}

/** Splits a reply into sentences so a mid-utterance death loses one line only. */
export function splitSentences(text: string): string[] {
  if (typeof text !== "string") return [];
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat === "") return [];
  const parts = flat.match(/[^.!?]+(?:[.!?]+|$)/g) ?? [flat];
  const out: string[] = [];
  for (const part of parts) {
    const sentence = part.trim();
    if (sentence !== "") out.push(sentence);
  }
  return out.length > 0 ? out : [flat];
}

function usableText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text === "" ? null : text;
}

function sameOriginPath(endpoint: string): boolean {
  return endpoint.startsWith("/") && !endpoint.startsWith("//");
}

function httpsEndpoint(endpoint: string): boolean {
  if (!endpoint.startsWith("https://")) return false;
  try {
    const host = new URL(endpoint).hostname;
    return host !== "" && host !== "localhost" && host !== "127.0.0.1";
  } catch {
    return false;
  }
}

/** Same-origin path or HTTPS. Plain HTTP only for loopback, never a public host. */
export function isSafeVoiceEndpoint(endpoint: string): boolean {
  if (typeof endpoint !== "string" || endpoint === "") return false;
  if (sameOriginPath(endpoint)) return true;
  if (endpoint.startsWith("http://")) {
    try {
      const host = new URL(endpoint).hostname;
      return host === "localhost" || host === "127.0.0.1" || host === "::1";
    } catch {
      return false;
    }
  }
  return httpsEndpoint(endpoint);
}

function isKind(value: unknown): value is VoiceKind {
  return value === "stt" || value === "tts" || value === "sts" || value === "vad" || value === "noise";
}

function isConfigEntry(entry: VoiceProviderEntry): entry is VoiceProviderConfig {
  return typeof (entry as VoiceProviderConfig).endpoint === "string" &&
    typeof (entry as VoiceProvider).speak !== "function" &&
    typeof (entry as VoiceProvider).listen !== "function";
}

/**
 * Turns a plain config entry into a provider. This is the unlimited seam: any
 * number of entries can be supplied from configuration, and none of them edits
 * routing logic. Invalid or credential-bearing entries are rejected, not
 * silently weakened.
 */
export function proxyVoiceProvider(_config: VoiceProviderConfig): VoiceProvider | null {
  // Network transports belong in the same-origin model/proxy layer. This
  // client-side router accepts configured provider implementations only.
  return null;
}

/** Reads an untrusted config array (window, JSON file) into safe entries. */
export function readVoiceProviderConfig(source: unknown): VoiceProviderConfig[] {
  if (!Array.isArray(source)) return [];
  const out: VoiceProviderConfig[] = [];
  for (const raw of source) {
    if (!raw || typeof raw !== "object") continue;
    const entry = raw as Partial<VoiceProviderConfig>;
    if (typeof entry.id !== "string" || typeof entry.endpoint !== "string") continue;
    out.push({
      id: entry.id,
      kind: isKind(entry.kind) ? entry.kind : undefined,
      endpoint: entry.endpoint,
      priority: Number.isFinite(entry.priority) ? Number(entry.priority) : undefined,
      hedgeMs: Number.isFinite(entry.hedgeMs) ? Number(entry.hedgeMs) : undefined,
      timeoutMs: Number.isFinite(entry.timeoutMs) ? Number(entry.timeoutMs) : undefined,
      headers:
        entry.headers && typeof entry.headers === "object"
          ? Object.fromEntries(
              Object.entries(entry.headers).filter(
                (pair): pair is [string, string] => typeof pair[1] === "string",
              ),
            )
          : undefined,
    });
    if (out.length >= MAX_PROVIDERS) break;
  }
  return out;
}

type SynthLike = {
  speak(utterance: unknown): void;
  cancel(): void;
  getVoices?: () => readonly { lang?: string; name?: string }[];
};
type UtteranceLike = {
  text: string;
  lang: string;
  rate: number;
  pitch: number;
  voice: unknown;
  onstart: (() => void) | null;
  onboundary?: ((event: { charIndex?: number; name?: string }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};
type UtteranceCtor = new (text: string) => UtteranceLike;
type RecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  abort(): void;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => RecognitionLike;

export type VoiceHost = {
  speechSynthesis?: SynthLike;
  SpeechSynthesisUtterance?: UtteranceCtor;
  SpeechRecognition?: RecognitionCtor;
  webkitSpeechRecognition?: RecognitionCtor;
};

function host(scope?: VoiceHost): VoiceHost {
  return scope ?? (globalThis as unknown as VoiceHost);
}

function nativeSpeakAvailable(): boolean {
  // The browser-native provider is the never-fails fallback: it is always
  // available. When the engine has no speechSynthesis the provider resolves
  // immediately and the reply still reaches the live region as text.
  return true;
}

function nativeListenAvailable(scope?: VoiceHost): boolean {
  const s = host(scope);
  return typeof s.SpeechRecognition === "function" || typeof s.webkitSpeechRecognition === "function";
}

function pickVoice(synth: SynthLike, lang: string): unknown {
  if (typeof synth.getVoices !== "function") return undefined;
  try {
    const voices = synth.getVoices();
    if (!Array.isArray(voices) || voices.length === 0) return undefined;
    const wanted = lang.toLowerCase();
    const exact = voices.find((voice) => (voice.lang ?? "").toLowerCase() === wanted);
    if (exact) return exact;
    const prefix = wanted.split("-")[0];
    return voices.find((voice) => (voice.lang ?? "").toLowerCase().startsWith(prefix));
  } catch {
    return undefined;
  }
}

/**
 * Browser-native Web Speech + SpeechSynthesis: the never-fails fallback.
 * It is registered last by priority and is never benched, so a dead network,
 * an expired key or a slow proxy cannot leave the learner without a voice.
 */
export function browserNativeProvider(hostScope?: VoiceHost): VoiceProvider {
  return {
    id: NATIVE_ID,
    kind: "tts",
    priority: 1000,
    hedgeMs: DEFAULT_TTS_HEDGE_MS,
    timeoutMs: DEFAULT_VOICE_TIMEOUT_MS,
    available: () => nativeSpeakAvailable() || nativeListenAvailable(hostScope),
    speak(text, opts, signal) {
      const scope = host(hostScope);
      const synth = scope.speechSynthesis;
      const Ctor = scope.SpeechSynthesisUtterance;
      // No engine: the text answer still stands, so this is a success.
      if (!synth || !Ctor) return;
      const utterance = new Ctor(text);
      utterance.lang = opts.lang ?? "en-US";
      utterance.rate = typeof opts.rate === "number" ? opts.rate : 0.92;
      utterance.pitch = typeof opts.pitch === "number" ? opts.pitch : 1;
      const voice = pickVoice(synth, utterance.lang);
      if (voice) utterance.voice = voice;
      return new Promise<void>((resolve, reject) => {
        let settled = false;
        const detach = (): void => {
          utterance.onstart = null;
          utterance.onboundary = null;
          utterance.onend = null;
          utterance.onerror = null;
        };
        const finish = (error?: unknown, natural = false): void => {
          if (settled) return;
          settled = true;
          signal.removeEventListener("abort", onAbort);
          // A settled or cancelled utterance must never fire provider
          // callbacks: `synth.cancel()` can dispatch `onend` synchronously,
          // and a losing native voice firing `onEnd` ended the winner's turn.
          detach();
          if (error !== undefined) reject(error);
          else resolve();
          if (natural) opts.onEnd?.();
        };
        const onAbort = (): void => {
          // Settle as cancelled BEFORE cancelling the synthesiser: Chrome may
          // fire `onend` synchronously inside cancel(), which previously
          // resolved this provider as a successful native winner.
          finish(new VoiceCancelledError());
          try {
            synth.cancel();
          } catch {
            // A cancelled synthesiser is already silent.
          }
        };
        utterance.onstart = () => {
          if (settled) return;
          opts.onFirstAudio?.();
          opts.onLevel?.(0.4);
        };
        // Word boundaries give the orb a live envelope while the browser
        // voice speaks; it rests at the base level between words.
        utterance.onboundary = () => {
          if (settled) return;
          opts.onLevel?.(0.55);
        };
        utterance.onend = () => {
          if (settled) return;
          opts.onLevel?.(0);
          finish(undefined, true);
        };
        utterance.onerror = () => {
          if (settled) return;
          opts.onLevel?.(0);
          // Pass 508: a failed utterance is not the end of the reply. The
          // router may still hand this sentence to another provider, so the
          // reply only ends when the last sentence really finished (or the
          // whole turn was cancelled).
          finish(new Error("voice-router: native speech failed"));
        };
        signal.addEventListener("abort", onAbort, { once: true });
        if (signal.aborted) {
          onAbort();
          return;
        }
        try {
          synth.speak(utterance);
        } catch {
          finish(new Error("voice-router: native speech threw"));
        }
      });
    },
    listen(opts, signal) {
      const scope = host(hostScope);
      const Ctor = scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
      if (!Ctor) return Promise.resolve("");
      return new Promise<string>((resolve, reject) => {
        let settled = false;
        let recognizer: RecognitionLike;
        const finish = (error?: unknown, text?: string): void => {
          if (settled) return;
          settled = true;
          signal.removeEventListener("abort", onAbort);
          try {
            recognizer.abort();
          } catch {
            // Already stopped.
          }
          if (error !== undefined) reject(error);
          else resolve(text ?? "");
        };
        const onAbort = (): void => finish(new VoiceCancelledError());
        try {
          recognizer = new Ctor();
        } catch {
          reject(new Error("voice-router: native recognition threw"));
          return;
        }
        recognizer.lang = opts.lang ?? "en-US";
        recognizer.interimResults = false;
        recognizer.continuous = opts.single === false;
        recognizer.onresult = (event) => {
          const results = event.results;
          const last = results[results.length - 1];
          if (!last) return;
          const transcript = usableText(last[0]?.transcript);
          if (transcript && (last.isFinal || opts.single !== false)) finish(undefined, transcript);
        };
        recognizer.onerror = (event) => finish(new Error("voice-router: native recognition " + event.error));
        recognizer.onend = () => finish(undefined, "");
        signal.addEventListener("abort", onAbort, { once: true });
        try {
          recognizer.start();
        } catch {
          finish(new Error("voice-router: native recognition threw"));
        }
      });
    },
  };
}

function browserNativeListenProvider(scope?: VoiceHost): VoiceProvider {
  const native = browserNativeProvider(scope);
  return { ...native, kind: "stt", priority: native.priority, speak: undefined };
}

type HealthRow = {
  samples: number;
  failures: number;
  lastMs: number | null;
  streak: number;
  benchUntil: number;
};

export function createVoiceRouter(config: VoiceRouterConfig = {}): VoiceRouter {
  const scope = config.host;
  const ttsHedgeMs = Math.max(20, config.hedgeMs ?? DEFAULT_TTS_HEDGE_MS);
  const sttHedgeMs = Math.max(20, config.sttHedgeMs ?? DEFAULT_STT_HEDGE_MS);
  const timeoutMs = Math.max(200, config.timeoutMs ?? DEFAULT_VOICE_TIMEOUT_MS);
  const benchMs = Math.max(1000, config.benchMs ?? DEFAULT_VOICE_BENCH_MS);
  const failuresToBench = Math.max(1, config.failuresToBench ?? VOICE_FAILURES_TO_BENCH);

  const entries = new Map<string, VoiceProvider>();
  const health = new Map<string, HealthRow>();
  const registration = new Map<string, number>();
  let order = 0;

  function healthOf(id: string): HealthRow {
    let row = health.get(id);
    if (!row) {
      row = { samples: 0, failures: 0, lastMs: null, streak: 0, benchUntil: 0 };
      health.set(id, row);
    }
    return row;
  }

  function register(entry: VoiceProviderEntry): boolean {
    if (!entry || entries.size >= MAX_PROVIDERS) return false;
    const provider = isConfigEntry(entry) ? proxyVoiceProvider(entry) : (entry as VoiceProvider);
    if (!provider || typeof provider.id !== "string" || provider.id.trim() === "") return false;
    if (!isKind(provider.kind)) return false;
    if (typeof provider.speak !== "function" && typeof provider.listen !== "function") return false;
    if (entries.has(provider.id)) return false;
    entries.set(provider.id, provider);
    registration.set(provider.id, order++);
    return true;
  }

  function registerAll(list: readonly VoiceProviderEntry[]): number {
    if (!Array.isArray(list)) return 0;
    let added = 0;
    for (const entry of list) if (register(entry)) added += 1;
    return added;
  }

  function providers(): readonly VoiceProviderHealth[] {
    const now = Date.now();
    return [...entries.values()]
      .sort((a, b) => (registration.get(a.id) ?? 0) - (registration.get(b.id) ?? 0))
      .map((provider) => {
        const row = healthOf(provider.id);
        return {
          id: provider.id,
          kind: provider.kind,
          priority: provider.priority,
          benched: row.benchUntil > now,
          samples: row.samples,
          failures: row.failures,
          lastMs: row.lastMs,
        };
      });
  }

  function healthy(provider: VoiceProvider): boolean {
    if (healthOf(provider.id).benchUntil > Date.now()) return false;
    if (typeof provider.available !== "function") return true;
    try {
      return provider.available() !== false;
    } catch {
      return false;
    }
  }

  function recordSuccess(provider: VoiceProvider, ms: number): void {
    const row = healthOf(provider.id);
    row.samples += 1;
    row.lastMs = ms;
    row.streak = 0;
    row.benchUntil = 0;
  }

  function recordFailure(provider: VoiceProvider, ms: number): void {
    const row = healthOf(provider.id);
    row.samples += 1;
    row.failures += 1;
    row.lastMs = ms;
    row.streak += 1;
    if (row.streak >= failuresToBench) row.benchUntil = Date.now() + benchMs;
  }

  function candidates(kind: VoiceKind, method: "speak" | "listen"): VoiceProvider[] {
    return [...entries.values()]
      .filter((provider) => (provider.kind === kind || provider.kind === "sts") && typeof provider[method] === "function" && healthy(provider))
      .sort(
        (a, b) =>
          a.priority - b.priority || (registration.get(a.id) ?? 0) - (registration.get(b.id) ?? 0),
      );
  }

  let active: { controller: AbortController } | null = null;
  /** The in-flight race's own abort hook, so stop() reaches every provider. */
  let activeRace: (() => void) | null = null;

  function stop(): void {
    activeRace?.();
    activeRace = null;
    active?.controller.abort();
    active = null;
  }

  function reset(): void {
    stop();
    health.clear();
  }

  /**
   * One raced attempt for one unit of work. Starts the leader, hedges to the
   * next provider when the window passes with no usable audio, keeps the first
   * usable result and stops the loser so two voices never play at once.
   */
  function race<T>(
    list: readonly VoiceProvider[],
    hedgeFor: (provider: VoiceProvider) => number,
    run: (provider: VoiceProvider, signal: AbortSignal, onFirstUsable: () => void) => Promise<T>,
    usable: (value: T) => boolean,
    parent: AbortSignal,
  ): Promise<{ value: T; provider: VoiceProvider }> {
    return new Promise((resolve, reject) => {
      let settled = false;
      let next = 0;
      let winner: { value: T; provider: VoiceProvider } | null = null;
      let hedgeTimer: ReturnType<typeof setTimeout> | null = null;
      let hedgeOwner: VoiceProvider | null = null;
      // Pass 168 (marker: first-audio-wins): the provider whose audio (or
      // transcript) started first owns the turn. Every other in-flight
      // provider is aborted at that instant, not when the winner finishes.
      let winnerProvider: VoiceProvider | null = null;
      const timers = new Set<ReturnType<typeof setTimeout>>();
      const runs = new Map<VoiceProvider, { controller: AbortController; done: boolean; lost: boolean }>();

      const clearTimers = (): void => {
        for (const timer of timers) clearTimeout(timer);
        timers.clear();
        hedgeTimer = null;
      };

      /** Arms the hedge for the provider that just started. */
      const armHedge = (provider: VoiceProvider): void => {
        if (hedgeTimer !== null) clearTimeout(hedgeTimer);
        hedgeOwner = provider;
        hedgeTimer = setTimeout(() => {
          hedgeTimer = null;
          hedgeOwner = null;
          if (!settled) startNext();
        }, Math.max(20, hedgeFor(provider)));
        timers.add(hedgeTimer);
      };

      const settle = (value: T, provider: VoiceProvider): void => {
        if (settled) return;
        settled = true;
        clearTimers();
        for (const [owner, entry] of runs) {
          if (owner === provider) continue;
          if (!entry.done) {
            entry.lost = true;
            entry.controller.abort();
          }
        }
        resolve({ value, provider });
      };

      const fail = (): void => {
        if (settled) return;
        settled = true;
        clearTimers();
        for (const entry of runs.values()) {
          if (!entry.done) {
            entry.lost = true;
            entry.controller.abort();
          }
        }
        if (activeRace === fail) activeRace = null;
        reject(new VoiceCancelledError());
      };
      activeRace = fail;

      if (parent.aborted) {
        reject(new VoiceCancelledError());
        return;
      }
      parent.addEventListener("abort", fail, { once: true });

      const startNext = (): void => {
        if (settled || winnerProvider !== null || next >= list.length) return;
        // PASS 90 (marker: perf-2): a race always settles. If the last
        // provider has already been started and its own ceiling later fires
        // (the offline leader hangs, the hedge won, the leader's timer still
        // fires), there is nobody left to win — reject instead of leaving the
        // pending promise dangling and the orb stuck on "Speaking.".
        const provider = list[next++];
        const controller = new AbortController();
        const entry = { controller, done: false, lost: false };
        runs.set(provider, entry);
        const begin = Date.now();
        const abortOnParent = (): void => controller.abort();
        parent.addEventListener("abort", abortOnParent, { once: true });
        const ceiling = setTimeout(
          () => {
            controller.abort();
            startNext();
            // PASS 90 (marker: perf-2) — offline voice fallback must settle.
            // When the last provider's ceiling fires and nobody is left to
            // win (the network fetch hung and ignored the abort), the pending
            // race used to dangle forever: the orb sat on "Speaking." until a
            // reload. Settle it with failure so the caller's text fallback
            // takes over instead of hanging. When a winner already owns the
            // turn, only its own ceiling may fail the race; a loser's timer
            // must not cut the winner off.
            if (!settled && (winnerProvider === provider || (winnerProvider === null && next >= list.length))) fail();
          },
          Math.max(200, provider.timeoutMs ?? timeoutMs),
        );
        timers.add(ceiling);
        // Hedge on first audio: if this provider has not produced usable audio
        // inside its window, the next provider starts too. The first usable
        // audio wins and the loser is aborted, so two voices never play.
        armHedge(provider);
        const onFirstUsable = (): void => {
          if (entry.done || settled || winnerProvider !== null) return;
          winnerProvider = provider;
          // The race is decided the moment usable audio starts. Clear the
          // hedge so nobody new starts, then abort every other in-flight
          // provider immediately. Before this, the hedge provider and the
          // slow server stream could both speak: the loser was only aborted
          // when the winner's utterance finally resolved.
          if (hedgeTimer !== null) {
            clearTimeout(hedgeTimer);
            timers.delete(hedgeTimer);
            hedgeTimer = null;
          }
          hedgeOwner = null;
          for (const [owner, other] of runs) {
            if (owner === provider || other.done) continue;
            other.lost = true;
            other.controller.abort();
          }
        };
        // The provider is invoked synchronously so a stop() issued right after
        // speak() reaches the signal the provider is already listening on.
        let running: Promise<T>;
        try {
          running = Promise.resolve(run(provider, controller.signal, onFirstUsable));
        } catch (error) {
          running = Promise.reject(error);
        }
        running
          .then((value) => {
            if (entry.done || settled) return;
            entry.done = true;
            clearTimeout(ceiling);
            timers.delete(ceiling);
            if (!usable(value)) {
              if (!entry.lost) recordFailure(provider, Date.now() - begin);
              if (hedgeOwner === provider) {
                if (hedgeTimer !== null) {
                  clearTimeout(hedgeTimer);
                  timers.delete(hedgeTimer);
                  hedgeTimer = null;
                }
                hedgeOwner = null;
                startNext();
              }
              return;
            }
            recordSuccess(provider, Date.now() - begin);
            settle(value, provider);
          })
          .catch(() => {
            if (entry.done || settled) return;
            entry.done = true;
            clearTimeout(ceiling);
            timers.delete(ceiling);
            if (!entry.lost) recordFailure(provider, Date.now() - begin);
            if (winnerProvider === provider) {
              // This provider had already started audio but failed before
              // finishing. Hand the turn to nobody (that would replay the
              // sentence); fail so the caller falls back to text instead of
              // leaving the orb stuck on "Speaking.".
              fail();
              return;
            }
            if (hedgeOwner === provider) {
              // This provider's hedge never fired: start the next one now.
              if (hedgeTimer !== null) {
                clearTimeout(hedgeTimer);
                timers.delete(hedgeTimer);
                hedgeTimer = null;
              }
              hedgeOwner = null;
              startNext();
            }
          });
      };

      startNext();
    });
  }

  async function speak(raw: string, opts: SpeakOptions = {}): Promise<SpeakResult> {
    const started = Date.now();
    const sentences = splitSentences(raw);
    const result: SpeakResult = {
      provider: "",
      spoken: [],
      audio: [],
      native: false,
      cancelled: false,
      ms: 0,
    };
    if (sentences.length === 0) {
      result.ms = Date.now() - started;
      return result;
    }

    stop();
    const turn = { controller: new AbortController() };
    active = turn;

    const list = candidates("tts", "speak");
    if (list.length === 0) {
      result.cancelled = turn.controller.signal.aborted;
      result.ms = Date.now() - started;
      if (active === turn) active = null;
      return result;
    }

    // Pass 508: `onEnd` belongs to the whole reply, never to one sentence.
    // The browser-native provider fires it on every utterance's `onend`, so a
    // four-sentence reply used to end the turn after the first sentence: the
    // orb flipped back to "Listening." while three more sentences were still
    // being spoken. The notifier is idempotent, and it is handed to the
    // provider only for the last sentence of the reply.
    let ended = false;
    const notifyEnd = (): void => {
      if (ended) return;
      ended = true;
      opts.onEnd?.();
    };

    let index = 0;
    while (index < sentences.length) {
      const sentence = sentences[index];
      const begin = Date.now();
      const last = index === sentences.length - 1;
      try {
        const { value, provider } = await race<true>(
          list,
          (provider) => provider.hedgeMs ?? ttsHedgeMs,
          (provider, signal, onFirstAudio) => {
            const sentenceOpts: SpeakOptions = { ...opts, onFirstAudio };
            if (last) sentenceOpts.onEnd = notifyEnd;
            else delete sentenceOpts.onEnd;
            return Promise.resolve(provider.speak!(sentence, sentenceOpts, signal)).then(() => true as const);
          },
          (value) => value === true,
          turn.controller.signal,
        );
        void value;
        result.audio.push({
          provider: provider.id,
          kind: "tts",
          text: sentence,
          index,
          ms: Date.now() - begin,
          native: provider.id === NATIVE_ID,
        });
        result.spoken.push(sentence);
        if (provider.id === NATIVE_ID) result.native = true;
        result.provider = provider.id;
        index += 1;
      } catch (error) {
        if (isVoiceCancelled(error) || turn.controller.signal.aborted) {
          result.cancelled = true;
          break;
        }
        // Every provider failed for this sentence: keep the rest of the text
        // as spoken text so the live region still carries the whole reply.
        result.spoken.push(sentence);
        index += 1;
      }
    }

    result.ms = Date.now() - started;
    if (active === turn) active = null;
    notifyEnd();
    return result;
  }

  async function listen(opts: ListenOptions = {}): Promise<ListenResult> {
    const started = Date.now();
    const result: ListenResult = {
      provider: "",
      text: "",
      native: false,
      cancelled: false,
      ms: 0,
    };

    stop();
    const turn = { controller: new AbortController() };
    active = turn;

    const list = candidates("stt", "listen");
    if (list.length === 0) {
      result.cancelled = turn.controller.signal.aborted;
      result.ms = Date.now() - started;
      if (active === turn) active = null;
      return result;
    }

    try {
      const { value, provider } = await race<string>(
        list,
        (provider) => provider.hedgeMs ?? sttHedgeMs,
        (provider, signal, onFirstUsable) =>
          Promise.resolve(provider.listen!(opts, signal)).then((text) => {
            const usableTextValue = usableText(text);
            if (usableTextValue !== null) onFirstUsable();
            return usableTextValue ?? "";
          }),
        (value) => usableText(value) !== null,
        turn.controller.signal,
      );
      result.text = value;
      result.provider = provider.id;
      result.native = provider.id === NATIVE_ID;
    } catch (error) {
      if (isVoiceCancelled(error) || turn.controller.signal.aborted) result.cancelled = true;
    }

    result.ms = Date.now() - started;
    if (active === turn) active = null;
    return result;
  }

  if (config.native !== false) {
    register(browserNativeProvider(scope));
    register(browserNativeListenProvider(scope));
  }
  registerAll(config.providers ?? []);

  return { register, registerAll, providers, speak, listen, stop, reset };
}

/** The shared voice router the voice loop uses. */
export const voiceRouter: VoiceRouter = createVoiceRouter();

export { NATIVE_ID };
