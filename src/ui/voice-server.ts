/**
 * Server TTS provider: plays the gateway's streamed PCM16LE mono audio through
 * Web Audio and reports the real-time RMS envelope so the orb follows the
 * voice as it is actually heard (not a fixed placeholder level).
 *
 * The provider is a plain `VoiceProvider`; the router races it against the
 * browser-native fallback and keeps whichever produces audio first.
 */
import { VoiceCancelledError, type VoiceProvider } from "./voice-router";

export type ServerSpeechResult = {
  stream: ReadableStream<Uint8Array>;
  sampleRate: number;
  provider: string;
};

export type ServerSpeak = (
  input: string,
  opts?: { signal?: AbortSignal; voice?: string },
) => Promise<ServerSpeechResult>;

export type ServerAudioScope = {
  AudioContext?: new () => AudioContext;
  webkitAudioContext?: new () => AudioContext;
  speechSynthesis?: { speaking?: boolean; cancel?: () => void };
};

const DEFAULT_RATE = 24000;
const LEVEL_GAIN = 3.2;
const POLL_MS = 50;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function createServerTtsProvider(speak: ServerSpeak, scope?: ServerAudioScope): VoiceProvider {
  return {
    id: "stave-voice-server",
    kind: "tts",
    priority: 5,
    // Give the streaming server voice a generous window before the browser
    // voice is started as a hedge: a native utterance that loses the race can
    // still leak a few syllables from `speechSynthesis.cancel()`.
    hedgeMs: 6000,
    timeoutMs: 25000,
    available: () => true,
    async speak(text, opts, signal) {
      const host = globalThis as unknown as ServerAudioScope;
      const Ctor = scope?.AudioContext ?? scope?.webkitAudioContext ?? host.AudioContext ?? host.webkitAudioContext;
      if (!Ctor) throw new Error("voice: no audio output");
      if (signal.aborted) throw new VoiceCancelledError();

      const ctx = new Ctor();
      let closed = false;
      let finished = false;
      let poll: ReturnType<typeof setInterval> | null = null;
      const sources = new Set<AudioBufferSourceNode>();

      const cleanup = (): void => {
        if (poll !== null) {
          clearInterval(poll);
          poll = null;
        }
        for (const source of sources) {
          try {
            source.onended = null;
            source.stop();
          } catch {
            // Already ended.
          }
        }
        sources.clear();
        if (!closed) {
          closed = true;
          try {
            void ctx.close?.().catch(() => {});
          } catch {
            // Already closed.
          }
        }
      };
      const onAbort = (): void => cleanup();
      signal.addEventListener("abort", onAbort, { once: true });

      // When the server voice wins the hedge, the router aborts the native
      // caller and calls speechSynthesis.cancel(); in a real browser cancel()
      // is asynchronous, so the first server buffer waits (bounded) until the
      // native engine reports silence. This closes the few-ms cancel race
      // where the first native syllable could paint over the server audio.
      const waitForNativeSilence = async (): Promise<void> => {
        const synth = scope?.speechSynthesis ?? host.speechSynthesis;
        if (!synth || typeof synth.speaking !== "boolean" || !synth.speaking) return;
        try {
          synth.cancel?.();
        } catch {
          // The engine is already silent.
        }
        const deadline = Date.now() + 250;
        while (synth.speaking && !signal.aborted && Date.now() < deadline) {
          await new Promise<void>((resolve) => setTimeout(resolve, 16));
        }
      };

      try {
        try {
          await ctx.resume?.();
        } catch {
          // A suspended context still plays after the user gesture.
        }
        const out = await speak(text, { signal });
        if (signal.aborted) throw new VoiceCancelledError();
        const rate =
          Number.isFinite(out.sampleRate) && out.sampleRate >= 8000 ? out.sampleRate : DEFAULT_RATE;

        // Output chain: source -> gain -> analyser -> destination. The
        // analyser measures what is actually being played, so pauses between
        // words and sentences fall back to zero naturally.
        let analyser: AnalyserNode | null = null;
        let floatBuf: Float32Array<ArrayBuffer> | null = null;
        let byteBuf: Uint8Array<ArrayBuffer> | null = null;
        let sink: AudioNode | null = null;
        try {
          if (typeof ctx.createAnalyser === "function") {
            analyser = ctx.createAnalyser();
            analyser.fftSize = 1024;
            if (typeof analyser.getFloatTimeDomainData === "function") {
              floatBuf = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
            } else if (typeof analyser.getByteTimeDomainData === "function") {
              byteBuf = new Uint8Array(new ArrayBuffer(analyser.fftSize));
            }
            if (typeof ctx.createGain === "function") {
              const gain = ctx.createGain();
              gain.gain.value = 1;
              gain.connect(analyser);
              analyser.connect(ctx.destination);
              sink = gain;
            } else {
              analyser.connect(ctx.destination);
              sink = analyser;
            }
          }
        } catch {
          analyser = null;
          floatBuf = null;
          byteBuf = null;
          sink = null;
        }

        let fallbackRms = 0;
        const emitLevel = (): void => {
          if (finished || signal.aborted) return;
          let rms = 0;
          if (analyser && floatBuf && typeof analyser.getFloatTimeDomainData === "function") {
            analyser.getFloatTimeDomainData(floatBuf);
            let sum = 0;
            for (let i = 0; i < floatBuf.length; i += 1) sum += floatBuf[i] * floatBuf[i];
            rms = Math.sqrt(sum / floatBuf.length);
          } else if (analyser && byteBuf && typeof analyser.getByteTimeDomainData === "function") {
            analyser.getByteTimeDomainData(byteBuf);
            let sum = 0;
            for (let i = 0; i < byteBuf.length; i += 1) {
              const v = (byteBuf[i] - 128) / 128;
              sum += v * v;
            }
            rms = Math.sqrt(sum / byteBuf.length);
          } else {
            fallbackRms *= 0.72;
            rms = fallbackRms;
          }
          opts.onLevel?.(clamp01(rms * LEVEL_GAIN));
        };
        poll = setInterval(emitLevel, POLL_MS);

        const reader = out.stream.getReader();
        let nextAt = 0;
        let pending = 0;
        let leftover: Uint8Array | null = null;
        let chunks = 0;
        let first = true;
        let resolveEnded: (() => void) | null = null;
        const allEnded = new Promise<void>((resolve) => {
          resolveEnded = resolve;
        });

        const schedule = (pcm: Int16Array): void => {
          if (!pcm.length || signal.aborted) return;
          const buffer = ctx.createBuffer(1, pcm.length, rate);
          const channel = buffer.getChannelData(0);
          let sum = 0;
          for (let i = 0; i < pcm.length; i += 1) {
            const v = pcm[i] / 32768;
            channel[i] = v;
            sum += v * v;
          }
          fallbackRms = Math.sqrt(sum / pcm.length);
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          if (sink) source.connect(sink);
          else source.connect(ctx.destination);
          const at = Math.max(ctx.currentTime + 0.02, nextAt);
          nextAt = at + buffer.duration;
          pending += 1;
          sources.add(source);
          source.onended = () => {
            pending -= 1;
            sources.delete(source);
            if (pending === 0) resolveEnded?.();
          };
          source.start(at);
        };

        while (true) {
          const { value, done } = await reader.read();
          if (signal.aborted) throw new VoiceCancelledError();
          if (done) break;
          if (!value || !value.length) continue;
          let bytes = value;
          if (leftover) {
            const merged = new Uint8Array(leftover.length + bytes.length);
            merged.set(leftover);
            merged.set(bytes, leftover.length);
            bytes = merged;
            leftover = null;
          }
          const even = bytes.length & ~1;
          if (even < bytes.length) leftover = bytes.slice(even);
          if (even === 0) continue;
          const view = new DataView(bytes.buffer, bytes.byteOffset, even);
          const pcm = new Int16Array(even >> 1);
          for (let i = 0; i < pcm.length; i += 1) pcm[i] = view.getInt16(i << 1, true);
          if (first) {
            first = false;
            opts.onFirstAudio?.();
            await waitForNativeSilence();
            if (signal.aborted) throw new VoiceCancelledError();
          }
          chunks += 1;
          schedule(pcm);
        }
        if (chunks === 0) throw new Error("voice: no audio");
        if (pending > 0) await allEnded;
        if (signal.aborted) throw new VoiceCancelledError();
        finished = true;
        cleanup();
        opts.onLevel?.(0);
      } catch (error) {
        finished = true;
        cleanup();
        if (signal.aborted) throw new VoiceCancelledError();
        throw error;
      } finally {
        signal.removeEventListener("abort", onAbort);
      }
    },
  };
}
