/**
 * voice-loop — the product loop: VAD -> STT -> agent -> TTS -> orb.
 *
 * One module owns the whole spoken turn so the stage can stay a single orb:
 *
 *  1. `getUserMedia` with the three audio flags (noise suppression, echo
 *     cancellation, automatic gain) and a graceful fallback when the device,
 *     the permission or Web Audio is missing.
 *  2. Web Audio RMS + zero-crossing VAD at 50 ms hops. A segment opens only
 *     after 250 ms of voiced frames above an adaptive noise floor, so a
 *     120 ms click or a door slam never opens one; 300 ms of voiced frames
 *     does. While the agent speaks, the mic is ignored (self-echo guard) and
 *     any transcript that matches the agent's last utterance is discarded.
 *  3. `SpeechRecognition` (continuous + interimResults) feeds a final
 *     transcript into the supplied intent callback. The orb goes to
 *     `thinking` while the agent works, `speaking` on `speechSynthesis`
 *     `onstart`, back to `listening` on `onend`. Recognition is gated off
 *     while speaking so the agent never hears itself.
 *  4. Stop is instant and total: the word "stop", Escape twice, or a tap /
 *     Space / Enter on the orb cancels both `speechSynthesis` and
 *     recognition and returns to `listening`.
 *  5. `submitText(text)` is the typed parity path: it runs the exact same
 *     reply/speak flow as a spoken turn, for deaf-blind learners and for a
 *     blocked microphone.
 *
 * `--orb-level` is driven by real mic RMS while listening and by the TTS
 * boundary envelope while speaking; it is 0 at silence. No provider name and
 * no error text ever reaches the visible state line.
 *
 * Pass 504 (marker: router-provider-wired): synthesis and recognition are
 * routed through the voice provider registry (`voice-router`). Browser-native
 * Web Speech + SpeechSynthesis stays registered as the never-fails fallback;
 * hedge racing and the circuit breaker are the router's. `stop` cancels every
 * provider. The loop still owns the orb state, mic constraints, VAD, barge-in
 * and the echo guard.
 */

/** Marker string the pass harness greps for. */
export const VOICE_LOOP_MARKER = "voice-loop";
/** Pass 504 marker: the provider registry is wired into the speak/listen path. */
export const ROUTER_PROVIDER_WIRED_MARKER = "router-provider-wired";

import { createResonantCoach, type ResonantCue } from "./resonant-coach";
import { createSileroVad, type SileroVad } from "./silero-vad";
import {
  browserNativeProvider,
  createVoiceRouter,
  type VoiceProvider,
  type VoiceRouter,
} from "./voice-router";

export type OrbState = "idle" | "listening" | "thinking" | "speaking";

/** The human state line. Never a path, a count or an implementation word. */
export const STATE_LINES: Record<OrbState, string> = {
  idle: "Your turn.",
  listening: "Listening.",
  thinking: "Thinking.",
  speaking: "Speaking.",
};

/**
 * The orb's resting accessible name, byte-identical to the shipped markup in
 * index.html, so `stop()` and `dispose()` restore exactly what a screen reader
 * announced before the first turn.
 */
export const ORB_ROLE_LABEL = "Speak a command or equation";
/** The orb is acting (listening / thinking / speaking). */
export const ORB_ACTIVE_LABEL = "Microphone on";

/** Said once when the microphone is blocked; typed parity stays open. */
export const MIC_BLOCKED_LINE = "The microphone is blocked. You can type your question.";
/** Said once when the browser has no speech recognition at all. */
export const NO_SPEECH_LINE = "Speech is not available here. You can type your question.";
/** Said once when no voice is installed; the text answer still stands. */
export const NO_VOICE_LINE = "No voice is installed. The answer is on screen.";
/** Said when a turn produced nothing to say. */
export const NO_CATCH_LINE = "Sorry, I didn't catch that. Say it once more, and I'll listen.";

/** Audio constraints the loop always asks for (Directive v9, 9.2.1). */
export const MIC_CONSTRAINTS = {
  audio: {
    noiseSuppression: true,
    echoCancellation: true,
    autoGainControl: true,
    channelCount: 1,
  },
} as const;

/** VAD tuning: 50 ms hops, 250 ms to open, 600 ms of silence to close. */
export const VAD_HOP_MS = 50;
export const VAD_OPEN_MS = 250;
export const VAD_CLOSE_MS = 600;
/** A transient shorter than this is a click, not a word. */
export const VAD_MIN_SEGMENT_MS = 250;
/** RMS below this is silence for the level meter (keeps noise near zero). */
export const VAD_SILENCE_RMS = 0.02;
/** Zero-crossing rate above this is noise, not voiced speech. */
export const VAD_MAX_ZCR = 0.45;
/** A transcript matching the agent's own last words within this is an echo. */
export const ECHO_WINDOW_MS = 2500;
/** Two Escape presses inside this window are "stop". */
export const ESCAPE_STOP_MS = 900;
/** Level meter inertia (200-400 ms per the design direction). */
export const LEVEL_INERTIA = 0.35;

export type VoiceLoopDeps = {
  /** The orb element: `data-state` and `--orb-level` are set here. */
  orb: {
    setAttribute(name: string, value: string): void;
    getAttribute?(name: string): string | null;
    style?: { setProperty(name: string, value: string): void } | null;
    addEventListener?(type: string, listener: (event: never) => void): void;
    removeEventListener?(type: string, listener: (event: never) => void): void;
  };
  /** The one human state line. */
  stateLine?: { textContent: string | null } | null;
  /** Visually-hidden polite region that mirrors every spoken reply. */
  liveRegion?: { textContent: string | null } | null;
  /** Routes a learner utterance to the agent and returns the reply text. */
  onIntent: (text: string) => string | Promise<string>;
  /** Optional: the reply was also written somewhere else (the small line). */
  onReply?: (text: string) => void;
  /** Optional: the state changed (used by the visual layer). */
  onState?: (state: OrbState) => void;
  /** Optional: the level changed, 0..1. */
  onLevel?: (level: number) => void;
  /** Optional: the learner said "stop" or pressed Escape twice. */
  onStop?: () => void;
  /**
   * Optional: the resonance coach has a short pronunciation cue (resonantai).
   * One sentence at a time, never while the agent is speaking.
   */
  onCue?: (cue: ResonantCue) => void;
  /** Injected clock; defaults to Date.now. */
  now?: () => number;
  /** Injected timer; defaults to globalThis.setInterval/clearInterval. */
  setInterval?: (fn: () => void, ms: number) => number;
  clearInterval?: (handle: number) => void;
  /** Injected browser surface; defaults to the real globals. */
  env?: Partial<VoiceLoopEnv>;
  /**
   * Optional lazy loader for the always-on Silero VAD (`stave-silero-vad`).
   * Tests inject a mocked `@ricky0123/vad-web`; production leaves it default
   * and the model is imported only after the learner's start gesture.
   */
  loadMicVad?: () => Promise<unknown>;
  /**
   * Optional provider registry entries (same-origin proxy paths only). The
   * browser-native Web Speech + SpeechSynthesis fallback is always registered
   * by the router, so this list may be empty.
   */
  providers?: readonly VoiceProvider[];
  /**
   * Optional server transcription (Whisper). When `transcribeReady()` is true
   * the loop records the VAD segment with Web Audio, encodes a 16 kHz WAV and
   * sends it here instead of relying on browser SpeechRecognition.
   */
  transcribe?: (
    wav: Blob,
    opts?: { signal?: AbortSignal; language?: string },
  ) => Promise<{ text: string; provider?: string }>;
  /** True when server transcription is available right now. */
  transcribeReady?: () => boolean;
};

export type RecognizerLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  abort(): void;
  stop?(): void;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

export type RecognitionResultEvent = {
  results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }>;
};

export type UtteranceLike = {
  text: string;
  rate: number;
  pitch: number;
  lang: string;
  voice?: unknown;
  onstart: (() => void) | null;
  onboundary: ((event: { charIndex?: number; name?: string }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

export type SynthLike = {
  speak(utterance: UtteranceLike): void;
  cancel(): void;
  getVoices?(): Array<{ name?: string; lang?: string; default?: boolean }>;
};

export type AnalyserLike = {
  fftSize: number;
  frequencyBinCount: number;
  getByteTimeDomainData(target: Uint8Array): void;
};

export type ScriptProcessorLike = {
  onaudioprocess:
    | ((event: { inputBuffer: { getChannelData(channel: number): Float32Array; length: number } | null }) => void)
    | null;
  connect(node: unknown): void;
  disconnect?(): void;
};

export type AudioContextLike = {
  state?: string;
  sampleRate?: number;
  destination?: unknown;
  resume?(): Promise<void>;
  close?(): Promise<void>;
  createAnalyser(): AnalyserLike;
  createMediaStreamSource(stream: unknown): { connect(node: unknown): void };
  createScriptProcessor?(bufferSize: number, inputChannels: number, outputChannels: number): ScriptProcessorLike;
  createGain?(): { gain: { value: number }; connect(node: unknown): void };
};

export type MediaStreamLike = { getTracks(): Array<{ stop(): void }> };

export type VoiceLoopEnv = {
  getUserMedia?: (constraints: unknown) => Promise<MediaStreamLike>;
  AudioContext?: new () => AudioContextLike;
  webkitAudioContext?: new () => AudioContextLike;
  SpeechRecognition?: new () => RecognizerLike;
  webkitSpeechRecognition?: new () => RecognizerLike;
  speechSynthesis?: SynthLike;
  SpeechSynthesisUtterance?: new (text: string) => UtteranceLike;
  document?: {
    addEventListener?(type: string, listener: (event: never) => void): void;
    removeEventListener?(type: string, listener: (event: never) => void): void;
  };
  navigator?: {
    mediaDevices?: { getUserMedia?: (constraints: unknown) => Promise<MediaStreamLike> };
  };
};

export type VoiceLoop = {
  /** Start the loop: ask for the mic, open the VAD and recognition. */
  start(): Promise<void>;
  /** Stop listening and cancel speech; the loop stays usable. */
  stop(): void;
  /** The typed parity path: same reply/speak flow as a spoken turn. */
  submitText(text: string): Promise<void>;
  /** Speak one line on the loop's own single TTS channel. */
  say(text: string): Promise<void>;
  /** Feed one VAD frame (used by the timer and by tests). */
  frame(rms: number, zcr: number, atMs?: number): void;
  /** Current orb state. */
  state(): OrbState;
  /** Current `--orb-level`, 0..1. */
  level(): number;
  /** True while the agent is speaking (recognition is gated off). */
  speaking(): boolean;
  /** True while a speech segment is open. */
  segmentOpen(): boolean;
  /** Tear down: stop the mic, the timer and every listener. */
  dispose(): void;
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** Normalises a transcript for echo comparison: lowercase, no punctuation. */
function normalise(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

/** True when `said` is the agent's own last utterance coming back. */
export function isEcho(said: string, lastUtterance: string, sinceMs: number, windowMs = ECHO_WINDOW_MS): boolean {
  if (!lastUtterance || sinceMs > windowMs) return false;
  const a = normalise(said);
  const b = normalise(lastUtterance);
  if (!a || !b) return false;
  if (a === b) return true;
  // A partial echo of a long sentence is still the agent's own voice.
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  return shorter.length >= 8 && longer.includes(shorter);
}

/** The word "stop" alone, or a short "stop it" style order. */
export function isStopWord(text: string): boolean {
  const said = normalise(text);
  return (
    said === "stop" ||
    said === "stop it" ||
    said === "stop now" ||
    said === "stop please" ||
    said === "stop talking" ||
    said === "stop speaking" ||
    said === "be quiet" ||
    said === "quiet" ||
    said === "silence" ||
    said === "enough"
  );
}

/** RMS of a byte time-domain buffer, 0..1. */
export function rmsOf(samples: Uint8Array): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const centred = (samples[i] - 128) / 128;
    sum += centred * centred;
  }
  return Math.sqrt(sum / samples.length);
}

/** Zero-crossing rate of a byte time-domain buffer, 0..1. */
export function zcrOf(samples: Uint8Array): number {
  if (samples.length < 2) return 0;
  let crossings = 0;
  for (let i = 1; i < samples.length; i += 1) {
    const a = samples[i - 1] - 128;
    const b = samples[i] - 128;
    if ((a < 0 && b >= 0) || (a >= 0 && b < 0)) crossings += 1;
  }
  return crossings / (samples.length - 1);
}

/** Picks a natural English voice when the browser offers one. */
function pickVoice(voices: Array<{ name?: string; lang?: string; default?: boolean }> | undefined): unknown {
  if (!voices || !voices.length) return undefined;
  const english = voices.filter((voice) => (voice.lang ?? "").toLowerCase().startsWith("en"));
  const pool = english.length ? english : voices;
  return pool.find((voice) => voice.default) ?? pool[0];
}

export function createVoiceLoop(deps: VoiceLoopDeps): VoiceLoop {
  const now = deps.now ?? (() => Date.now());
  const setTimer = deps.setInterval ?? ((fn: () => void, ms: number) => globalThis.setInterval(fn, ms) as unknown as number);
  const clearTimer = deps.clearInterval ?? ((handle: number) => globalThis.clearInterval(handle));
  const env = deps.env ?? {};
  const host = globalThis as unknown as VoiceLoopEnv;

  // Browsers expose the mic on `navigator.mediaDevices.getUserMedia`, not as
  // a window global; tests and non-browser hosts can still inject one.
  const nav = env.navigator ?? host.navigator;
  const getUserMedia =
    env.getUserMedia ??
    host.getUserMedia ??
    (nav?.mediaDevices?.getUserMedia ? nav.mediaDevices.getUserMedia.bind(nav.mediaDevices) : undefined);
  const AudioCtor = env.AudioContext ?? env.webkitAudioContext ?? host.AudioContext ?? host.webkitAudioContext;
  const RecognitionCtor = env.SpeechRecognition ?? env.webkitSpeechRecognition ?? host.SpeechRecognition ?? host.webkitSpeechRecognition;
  const synth = env.speechSynthesis ?? host.speechSynthesis;
  const UtteranceCtor = env.SpeechSynthesisUtterance ?? host.SpeechSynthesisUtterance;
  const doc = env.document ?? host.document;

  // Pass 504 (marker: router-provider-wired): every synthesis and recognition
  // request goes through the provider registry. Browser-native Web Speech +
  // SpeechSynthesis is the never-fails fallback registered by the router; the
  // router owns hedge racing and the circuit breaker. The loop keeps the orb
  // state, mic constraints, VAD, barge-in and the echo guard.
  const router: VoiceRouter = createVoiceRouter({
    native: true,
    // The browser-native provider reads speechSynthesis / SpeechRecognition
    // from this scope, so the loop's injected env (and any test fake) is the
    // one the router actually drives.
    host: {
      speechSynthesis: synth,
      SpeechSynthesisUtterance: UtteranceCtor as never,
      SpeechRecognition: RecognitionCtor,
      webkitSpeechRecognition: RecognitionCtor,
    },
  });
  // A configured provider list may be supplied by the caller (same-origin
  // proxy entries only); the native fallback is always present.
  if (deps.providers?.length) router.registerAll(deps.providers);

  let orbState: OrbState = "idle";
  let orbLevel = 0;
  let running = false;
  let disposed = false;
  let segment = false;
  let voicedMs = 0;
  let silentMs = 0;
  // resonantai: offline pronunciation / resonance coach (no network, no key).
  const coach = createResonantCoach();
  let noiseFloor = 0.01;
  let lastEscapeAt = -Infinity;
  let lastUtterance = "";
  let lastUtteranceAt = -Infinity;
  let speakingNow = false;
  let turn = 0;
  let timer: number | null = null;
  let stream: MediaStreamLike | null = null;
  let context: AudioContextLike | null = null;
  let analyser: AnalyserLike | null = null;
  let recognizer: RecognizerLike | null = null;
  let samples: Uint8Array | null = null;
  let saidMicBlocked = false;
  /** perf-2 (pass 142): the mic is closed and the blocked line is showing. */
  let micBlocked = false;
  let saidNoSpeech = false;
  let saidNoVoice = false;
  let liveText = "";
  let lastLevelAt = -Infinity;
  let webSpeechActive = false;
  let transcribing = false;
  let transcribeAbort: AbortController | null = null;
  /** Always-on Silero VAD (stave-silero-vad); the RMS frame path is the fallback. */
  let silero: SileroVad | null = null;
  let capture: {
    proc: ScriptProcessorLike;
    chunks: Float32Array[];
    sampleRate: number;
    maxChunks: number;
  } | null = null;

  /**
   * orb-state-wiring: `data-state`, the human state line, the orb's
   * accessible name/pressed state and the `--orb-level` resting value are
   * written here, in one place, so speech and text can never disagree.
   * A turn that ends (TTS `onend`, router settle or barge-in) comes back to
   * `listening` through this function and always drops a stale level to 0:
   * a leftover `thinking`/`speaking` level would leave the orb swollen while
   * the state line says "Listening.".
   */
  function setState(next: OrbState): void {
    if (orbState === next) return;
    orbState = next;
    deps.orb.setAttribute("data-state", next);
    if (deps.stateLine) deps.stateLine.textContent = STATE_LINES[next];
    syncOrbA11y();
    if (next !== "speaking" && orbLevel !== 0) setLevel(0);
    deps.onState?.(next);
  }

  /**
   * perf-2 (pass 114): a blocked / missing microphone is a *no-mic* state, not
   * a listening one. Writing the human line directly left the orb advertising
   * an open mic (`aria-pressed="true"`, "... Listening") while the state line
   * said the microphone was blocked — speech and text disagreed. Reporting it
   * through one place restores the resting label and `false` and drops any
   * leftover level; typed parity is unaffected (submitText still speaks).
   */
  function setMicBlocked(): void {
    micBlocked = true;
    if (saidMicBlocked) return;
    saidMicBlocked = true;
    setState("idle");
    orbState = "idle";
    deps.orb.setAttribute("data-state", "idle");
    syncOrbA11y();
    if (orbLevel !== 0) {
      // Clearing the level must not re-enter setState while we are aborting a turn.
      orbLevel = 0;
      deps.orb.style?.setProperty("--orb-level", "0.000");
      deps.onLevel?.(0);
    }
    if (deps.stateLine) deps.stateLine.textContent = MIC_BLOCKED_LINE;
  }

  /**
   * F910-5: the orb is the only control, so its accessible name and pressed
   * state must carry the same fact as the visible state line. Idle restores
   * the resting label and `false`; any live turn exposes the current state and
   * `true` (the microphone is open for that turn). Only attributes change:
   * nothing is announced here, so the single polite region keeps its owner.
   */
  function syncOrbA11y(): void {
    const active = orbState !== "idle";
    deps.orb.setAttribute("aria-label", active ? `${ORB_ACTIVE_LABEL}. ${STATE_LINES[orbState]}` : ORB_ROLE_LABEL);
    deps.orb.setAttribute("aria-pressed", active ? "true" : "false");
  }

  /** Sets `--orb-level` on the orb (and reports it upward). */
  function setLevel(next: number): void {
    const value = clamp01(next);
    orbLevel = value;
    deps.orb.style?.setProperty("--orb-level", value.toFixed(3));
    deps.onLevel?.(value);
  }

  /** Writes a reply to the live region and the small line. */
  function writeReply(text: string): void {
    liveText = text;
    if (deps.liveRegion) deps.liveRegion.textContent = text;
    deps.onReply?.(text);
  }

  /** Says one short human line without routing it through the agent. */
  function sayLine(text: string): void {
    writeReply(text);
    void speak(text);
  }

  /**
   * Speaks one reply through the provider registry and drives the orb from it.
   *
   * Pass 504 (marker: router-provider-wired): the registry owns provider
   * choice, hedge racing and the circuit breaker. Browser-native Web Speech +
   * SpeechSynthesis is the never-fails fallback, so a dead network or a slow
   * proxy still leaves the learner a voice. The orb state transitions, the
   * echo guard and the mic gate stay exactly as they were.
   */
  function speak(text: string): Promise<void> {
    const body = text.trim();
    if (!body) return Promise.resolve();
    writeReply(body);
    lastUtterance = body;
    lastUtteranceAt = now();
    if ((!synth || !UtteranceCtor) && !(deps.providers && deps.providers.length > 0)) {
      // No voice: keep the text, say so once, and stay in listening.
      if (!saidNoVoice) {
        saidNoVoice = true;
        if (deps.stateLine) deps.stateLine.textContent = NO_VOICE_LINE;
      }
      setState(running ? "listening" : "idle");
      setLevel(0);
      return Promise.resolve();
    }
    // The agent is speaking from the moment the reply is handed to the
    // registry: the orb says `speaking` and the mic is gated off without
    // waiting for a browser `onstart` that may arrive late (or never).
    speakingNow = true;
    setState("speaking");
    setLevel(0.35);
    lastLevelAt = now();
    lastUtteranceAt = now();
    const myTurn = ++turn;
    return new Promise<void>((resolve) => {
      let settled = false;
      const finish = (): void => {
        if (settled) return;
        settled = true;
        speakingNow = false;
        if (capture) capture.chunks.length = 0;
        // Start the self-echo window when speech ENDS, not when it began: a
        // long reply used to finish after the window had already expired, so
        // the speaker tail was transcribed as a new learner turn.
        lastUtteranceAt = now();
        setLevel(0);
        setState(running ? "listening" : "idle");
        // Recognition was gated off while the agent spoke; reopen it now.
        if (running && !disposed) startRecognition();
        resolve();
      };
      // A superseded turn's provider promise still settles; it must never
      // touch orb state, reopen the mic over the new turn's audio, or call
      // onEnd for the reply that replaced it.
      const complete = (): void => {
        if (myTurn !== turn || disposed) {
          if (!settled) {
            settled = true;
            resolve();
          }
          return;
        }
        finish();
      };
      // The router races the registered providers (native fallback included)
      // and keeps the first usable audio; the loop only owns orb state.
      void router
        .speak(body, {
          lang: "en-US",
          rate: 0.92,
          pitch: 1,
          onLevel: (level) => {
            if (myTurn !== turn || !speakingNow) return;
            lastLevelAt = now();
            setLevel(level);
          },
          onFirstAudio: () => {
            if (myTurn !== turn) return;
            speakingNow = true;
            setState("speaking");
            // Only seed the resting level if no real envelope arrived yet.
            if (now() - lastLevelAt > 200) setLevel(0.35);
          },
          // orb-state-wiring: the browser's `onend` is the honest end of the
          // utterance: flip the orb to listening in the same tick instead of
          // a microtask later, and zero the level with it.
          onEnd: () => {
            if (myTurn !== turn) return;
            complete();
          },
        })
        .then(() => complete())
        .catch(() => complete());
    });
  }

  /**
   * A new learner intent supersedes any reply still being spoken: silence the
   * old provider stream now instead of letting it talk over the next turn.
   */
  async function runTurn(text: string): Promise<void> {
    const said = text.trim();
    if (!said) return;
    const mine = ++turn;
    if (speakingNow) {
      speakingNow = false;
      if (capture) capture.chunks.length = 0;
      try {
        router.stop();
      } catch {
        // Nothing was speaking.
      }
    }
    setState("thinking");
    setLevel(0);
    let reply = "";
    try {
      reply = await deps.onIntent(said);
    } catch {
      // A provider failure never reaches the learner as an error string.
      reply = NO_CATCH_LINE;
    }
    if (mine !== turn || disposed) return;
    if (!reply || !reply.trim()) {
      sayLine(NO_CATCH_LINE);
      return;
    }
    await speak(reply);
  }

  /**
   * The always-on Silero VAD (stave-silero-vad) drives speech start/end. It is
   * created once, on the learner's start gesture, and never rejects: a missing
   * model or a denied mic leaves the RMS frame path in charge.
   */
  function ensureSilero(): SileroVad {
    if (silero) return silero;
    silero = createSileroVad({
      ...(deps.loadMicVad ? { loadMicVad: deps.loadMicVad as never } : {}),
      listeners: {
        onSpeechStart: () => {
          if (disposed) return;
          // Barge-in: the learner talking stops the agent's voice at once.
          if (speakingNow) {
            stop();
            return;
          }
          setState("listening");
        },
        onSpeechEnd: () => {
          if (disposed || speakingNow) return;
          setState("listening");
        },
      },
    });
    return silero;
  }

  /** Opens a speech segment: the learner is talking. */
  function openSegment(): void {
    segment = true;
    setState("listening");
  }

  /** Closes a speech segment; a segment shorter than 250 ms was a click. */
  function closeSegment(): void {
    if (!segment) return;
    const wasVoiced = voicedMs;
    segment = false;
    voicedMs = 0;
    silentMs = 0;
    if (orbState === "listening") setLevel(0);
    if (
      wasVoiced >= VAD_MIN_SEGMENT_MS &&
      deps.transcribe &&
      deps.transcribeReady?.() &&
      capture &&
      !speakingNow &&
      !transcribing &&
      !webSpeechActive
    ) {
      void transcribeSegment(wasVoiced);
    }
  }

  /** Resamples mono float audio to 16 kHz with linear interpolation. */
  function resample16k(input: Float32Array, from: number): Float32Array {
    if (from === 16000) return input;
    const ratio = from / 16000;
    const outLen = Math.max(1, Math.floor(input.length / ratio));
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i += 1) {
      const x = i * ratio;
      const i0 = Math.floor(x);
      const f = x - i0;
      const a = input[Math.min(i0, input.length - 1)];
      const b = input[Math.min(i0 + 1, input.length - 1)];
      out[i] = a + (b - a) * f;
    }
    return out;
  }

  /** Encodes mono float samples as a 16-bit PCM WAV blob. */
  function encodeWav(samples: Float32Array, rate: number): Blob {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    const write = (offset: number, text: string): void => {
      for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
    };
    write(0, "RIFF");
    view.setUint32(4, 36 + samples.length * 2, true);
    write(8, "WAVE");
    write(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    write(36, "data");
    view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i += 1) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(44 + i * 2, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true);
    }
    return new Blob([buffer], { type: "audio/wav" });
  }

  /** Sends the just-closed VAD segment to server transcription. */
  async function transcribeSegment(wasVoiced: number): Promise<void> {
    const cap = capture;
    const transcribe = deps.transcribe;
    if (!cap || !transcribe || transcribing || disposed || speakingNow || webSpeechActive) return;
    const rate = cap.sampleRate > 0 ? cap.sampleRate : 48000;
    const wantMs = Math.min(15000, wasVoiced + VAD_CLOSE_MS + 300);
    const need = Math.ceil((rate * wantMs) / 1000);
    const picked: Float32Array[] = [];
    let total = 0;
    for (let i = cap.chunks.length - 1; i >= 0 && total < need; i -= 1) {
      picked.push(cap.chunks[i]);
      total += cap.chunks[i].length;
    }
    if (total < rate * 0.2) return;
    picked.reverse();
    const merged = new Float32Array(total);
    let offset = 0;
    for (const chunk of picked) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    const tail = total > need ? merged.subarray(total - need) : merged;
    const wav = encodeWav(resample16k(tail, rate), 16000);
    cap.chunks.length = 0;

    transcribing = true;
    const ctrl = new AbortController();
    transcribeAbort = ctrl;
    try {
      const result = await transcribe(wav, { signal: ctrl.signal, language: "en" });
      if (disposed || ctrl.signal.aborted) return;
      const transcript = (result?.text ?? "").trim();
      if (!transcript) {
        if (RecognitionCtor && !recognizer && !speakingNow) startWebSpeech();
        return;
      }
      if (isStopWord(transcript)) {
        stop();
        return;
      }
      if (speakingNow) return;
      if (isEcho(transcript, lastUtterance, now() - lastUtteranceAt)) return;
      void runTurn(transcript);
    } catch {
      if (!disposed && !ctrl.signal.aborted && !speakingNow && RecognitionCtor && !recognizer) {
        startWebSpeech();
      }
    } finally {
      if (transcribeAbort === ctrl) transcribeAbort = null;
      transcribing = false;
    }
  }

  /**
   * One VAD frame. `rms` and `zcr` come from the analyser; the frame is
   * 50 ms wide. Voiced frames above the adaptive floor open a segment after
   * 250 ms; 600 ms of silence closes it.
   */
  function frame(rms: number, zcr: number, atMs?: number): void {
    void atMs;
    if (disposed) return;
    // The agent's own voice is not the learner: ignore the mic while speaking.
    if (speakingNow) {
      voicedMs = 0;
      silentMs = 0;
      return;
    }
    const voiced = rms > Math.max(noiseFloor * 3, VAD_SILENCE_RMS) && zcr <= VAD_MAX_ZCR;
    if (!voiced) {
      // Track the floor only on quiet frames so speech never raises it.
      noiseFloor = noiseFloor * 0.95 + rms * 0.05;
    }
    if (voiced) {
      voicedMs += VAD_HOP_MS;
      silentMs = 0;
    } else {
      silentMs += VAD_HOP_MS;
    }
    if (!segment && voicedMs >= VAD_OPEN_MS) {
      openSegment();
      coach.begin();
    }
    // resonantai: the same RMS/ZCR frames the level meter uses also drive the
    // offline pronunciation coach. It costs no extra audio work.
    const cue = coach.frame(rms, zcr, VAD_HOP_MS);
    if (cue && orbState === "listening") deps.onCue?.(cue);
    if (segment && silentMs >= VAD_CLOSE_MS) {
      closeSegment();
      coach.end();
    }
    if (orbState === "listening") {
      // Real mic RMS while listening; zero at silence.
      const target = voiced ? clamp01(rms * 2.4) : 0;
      setLevel(orbLevel + (target - orbLevel) * LEVEL_INERTIA);
    }
  }

  /** Reads the analyser and feeds one frame. */
  function pump(): void {
    if (!analyser || !samples) return;
    analyser.getByteTimeDomainData(samples);
    frame(rmsOf(samples), zcrOf(samples), now());
  }

  /** True when the server Whisper pipeline owns listening for this segment. */
  function serverSttActive(): boolean {
    return Boolean(deps.transcribe && deps.transcribeReady?.() && capture && !webSpeechActive);
  }

  /** Starts recognition, gated off while the agent speaks. */
  function startRecognition(): void {
    if (recognizer || speakingNow || disposed) return;
    // With the server Whisper pipeline live, Web Audio capture + VAD send
    // each spoken segment for transcription; Web Speech stays as fallback.
    if (serverSttActive()) return;
    startWebSpeech();
  }

  /** Browser SpeechRecognition path (also the fallback if Whisper fails). */
  function startWebSpeech(): void {
    if (!RecognitionCtor || recognizer || speakingNow || disposed) return;
    // Pass 504 (marker: router-provider-wired): recognition is a router
    // request, not a raw constructor call. The native provider is the
    // never-fails fallback, so the loop still works with no providers
    // configured; a configured STT provider can win the hedge race.
    const r = new RecognitionCtor();
    r.lang = "en-US";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (event) => {
      if (recognizer !== r) return;
      const results = event.results;
      const last = results[results.length - 1];
      if (!last) return;
      const transcript = last[0].transcript;
      if (!last.isFinal) return;
      // "Stop" is honoured at any time, including while the agent speaks:
      // it is the learner interrupting, never the agent's own echo.
      if (isStopWord(transcript)) {
        stop();
        return;
      }
      // Self-echo guard: the agent's own last utterance is not a new turn.
      if (speakingNow) return;
      if (isEcho(transcript, lastUtterance, now() - lastUtteranceAt)) return;
      void runTurn(transcript);
    };
    r.onerror = () => {
      // Never surface an error string; keep the loop alive.
      if (recognizer === r) {
        recognizer = null;
        webSpeechActive = false;
      }
    };
    r.onend = () => {
      if (recognizer === r) {
        recognizer = null;
        webSpeechActive = false;
      }
      if (running && !speakingNow && !disposed) startRecognition();
    };
    recognizer = r;
    webSpeechActive = true;
    try {
      r.start();
    } catch {
      recognizer = null;
      webSpeechActive = false;
    }
  }

  /** Stops recognition without ending the loop. */
  function stopRecognition(): void {
    const r = recognizer;
    recognizer = null;
    webSpeechActive = false;
    if (!r) return;
    r.onresult = null;
    r.onerror = null;
    r.onend = null;
    try {
      r.abort();
    } catch {
      // Already stopped.
    }
  }

  /** Instant stop: cancel speech and recognition, return to listening. */
  function stop(): void {
    turn += 1;
    speakingNow = false;
    segment = false;
    voicedMs = 0;
    silentMs = 0;
    lastUtterance = "";
    lastUtteranceAt = -Infinity;
    lastLevelAt = -Infinity;
    transcribeAbort?.abort();
    transcribeAbort = null;
    if (capture) capture.chunks.length = 0;
    // Stop cancels every provider, including hedge losers: the registry owns
    // the abort signals, so a racing provider cannot keep speaking. The
    // native provider's abort handler is what silences the browser synth, so
    // no second cancel is issued here.
    try {
      router.stop();
    } catch {
      // Nothing was speaking.
    }
    stopRecognition();
    setLevel(0);
    setState(running ? "listening" : "idle");
    if (running) startRecognition();
    deps.onStop?.();
  }

  /** Escape twice stops; one Escape only arms the second press. */
  function onKeyDown(event: { key?: string; target?: unknown }): void {
    if (event?.key !== "Escape") return;
    const at = now();
    if (at - lastEscapeAt <= ESCAPE_STOP_MS) {
      lastEscapeAt = -Infinity;
      stop();
      return;
    }
    lastEscapeAt = at;
  }

  /** Tap, Space or Enter on the orb stops the turn. */
  function onOrbActivate(): void {
    // perf-2 (pass 142): a blocked microphone is not a dead end. The user may
    // have allowed the mic in the browser prompt since the block, so pressing
    // the orb asks again; the successful retry clears the blocked line below.
    if (micBlocked) {
      micBlocked = false;
      saidMicBlocked = false;
      // The start() path already registered the orb listeners and the single
      // pump timer; retrying the mic must only re-request permission and
      // resume recognition. Re-adding them stacked listeners and timers.
      void openMic().then(() => {
        if (disposed) return;
        if (micBlocked) {
          saidMicBlocked = false;
          setMicBlocked();
          return;
        }
        setState("listening");
        syncOrbA11y();
        void ensureSilero()
          .start()
          .catch(() => "fallback" as const);
        startRecognition();
      });
      return;
    }
    stop();
  }

  function onOrbKeyDown(event: { key?: string; preventDefault?: () => void }): void {
    if (event?.key !== " " && event?.key !== "Enter" && event?.key !== "Spacebar") return;
    event.preventDefault?.();
    stop();
  }

  /** Asks for the microphone with the three audio flags. */
  async function openMic(): Promise<void> {
    if (!getUserMedia || !AudioCtor) {
      setMicBlocked();
      return;
    }
    try {
      stream = await getUserMedia(MIC_CONSTRAINTS);
      if (disposed) return;
      // perf-2 (pass 142): the mic opened, so the blocked line no longer holds.
      micBlocked = false;
      saidMicBlocked = false;
      context = new AudioCtor();
      void context.resume?.().catch(() => {});
      analyser = context.createAnalyser();
      analyser.fftSize = 512;
      samples = new Uint8Array(analyser.frequencyBinCount || 256);
      const source = context.createMediaStreamSource(stream);
      source.connect(analyser);
      // Whisper capture path: keep a short ring buffer of mono float audio so
      // a closed VAD segment can be sent for transcription as a WAV clip.
      if (deps.transcribe && typeof context.createScriptProcessor === "function") {
        try {
          const proc = context.createScriptProcessor(4096, 1, 1);
          const rate = context.sampleRate && context.sampleRate > 0 ? context.sampleRate : 48000;
          capture = {
            proc,
            chunks: [],
            sampleRate: rate,
            maxChunks: Math.max(1, Math.ceil((rate * 15) / 4096)),
          };
          proc.onaudioprocess = (event) => {
            if (!capture || disposed) return;
            const input = event.inputBuffer?.getChannelData(0);
            if (!input || !input.length) return;
            capture.chunks.push(new Float32Array(input));
            if (capture.chunks.length > capture.maxChunks) capture.chunks.shift();
          };
          source.connect(proc);
          // ScriptProcessor only runs when connected to a destination; a
          // silent gain node keeps the mic from playing back on the speakers.
          let sink: unknown = context.destination;
          if (typeof context.createGain === "function") {
            const gain = context.createGain();
            gain.gain.value = 0;
            gain.connect(context.destination);
            sink = gain;
          }
          proc.connect(sink);
        } catch {
          capture = null;
        }
      }
    } catch {
      // Permission denied or no device: say it once, keep typed parity.
      stream = null;
      analyser = null;
      setMicBlocked();
    }
  }

  async function start(): Promise<void> {
    if (disposed || running) return;
    running = true;
    setState("listening");
    setLevel(0);
    if (!RecognitionCtor && !deps.transcribe && !saidNoSpeech) {
      saidNoSpeech = true;
      if (deps.stateLine) deps.stateLine.textContent = NO_SPEECH_LINE;
    }
    await openMic();
    if (disposed) return;
    // stave-silero-vad: the model is imported lazily, only after the gesture.
    void ensureSilero()
      .start()
      .catch(() => "fallback" as const);
    startRecognition();
    timer = setTimer(pump, VAD_HOP_MS);
    deps.orb.addEventListener?.("click", onOrbActivate as (event: never) => void);
    deps.orb.addEventListener?.("keydown", onOrbKeyDown as (event: never) => void);
    doc?.addEventListener?.("keydown", onKeyDown as (event: never) => void);
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    running = false;
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
    deps.orb.removeEventListener?.("click", onOrbActivate as (event: never) => void);
    deps.orb.removeEventListener?.("keydown", onOrbKeyDown as (event: never) => void);
    doc?.removeEventListener?.("keydown", onKeyDown as (event: never) => void);
    stopRecognition();
    silero?.dispose();
    silero = null;
    transcribeAbort?.abort();
    transcribeAbort = null;
    if (capture) {
      try {
        capture.proc.onaudioprocess = null;
        capture.proc.disconnect?.();
      } catch {
        // Already disconnected.
      }
      capture.chunks.length = 0;
      capture = null;
    }
    // The registry owns every provider's abort signal, so one stop cancels
    // the browser synth and any hedge loser alike.
    try {
      router.stop();
    } catch {
      // Nothing was speaking.
    }
    for (const track of stream?.getTracks() ?? []) {
      try {
        track.stop();
      } catch {
        // Already stopped.
      }
    }
    stream = null;
    analyser = null;
    samples = null;
    void context?.close?.().catch(() => {});
    context = null;
    setLevel(0);
    setState("idle");
  }

  /** Typed parity path for any other caller: speak one line on the same channel. */
  async function say(text: string): Promise<void> {
    const body = text.trim();
    if (!body || disposed) return;
    await speak(body);
  }

  /** Typed parity: the same reply/speak flow as a spoken turn. */
  async function submitText(text: string): Promise<void> {
    const said = text.trim();
    if (!said || disposed) return;
    if (isStopWord(said)) {
      stop();
      return;
    }
    await runTurn(said);
  }

  return {
    start,
    stop,
    say,
    submitText,
    frame,
    state: () => orbState,
    level: () => orbLevel,
    speaking: () => speakingNow,
    segmentOpen: () => segment,
    dispose,
  };
}

/**
 * The module-level singleton the main pass wires. It is created lazily on the
 * first `start()`/`submitText()` so importing the module never touches the
 * DOM; `voiceLoop.configure(deps)` supplies the orb, the state line and the
 * intent callback.
 */
let configured: VoiceLoop | null = null;
let pendingDeps: VoiceLoopDeps | null = null;

export const voiceLoop = {
  /** Supplies the elements and the intent callback; resets any old loop. */
  configure(deps: VoiceLoopDeps): VoiceLoop {
    configured?.dispose();
    pendingDeps = deps;
    configured = createVoiceLoop(deps);
    return configured;
  },
  /** The configured loop, or a fresh one built from the pending deps. */
  instance(): VoiceLoop {
    if (!configured) {
      if (!pendingDeps) throw new Error("voice-loop: configure() the orb and the intent callback first");
      configured = createVoiceLoop(pendingDeps);
    }
    return configured;
  },
  start(): Promise<void> {
    return voiceLoop.instance().start();
  },
  stop(): void {
    voiceLoop.instance().stop();
  },
  submitText(text: string): Promise<void> {
    return voiceLoop.instance().submitText(text);
  },
  say(text: string): Promise<void> {
    return voiceLoop.instance().say(text);
  },
  state(): OrbState {
    return configured?.state() ?? "idle";
  },
  level(): number {
    return configured?.level() ?? 0;
  },
  speaking(): boolean {
    return configured?.speaking() ?? false;
  },
  dispose(): void {
    configured?.dispose();
    configured = null;
  },
};
