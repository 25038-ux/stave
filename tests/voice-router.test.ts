// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { createVoiceRouter, type VoiceProvider } from "../src/ui/voice-router";

function fake(id: string, priority: number, behaviour: (signal: AbortSignal) => Promise<void>, extra: Partial<VoiceProvider> = {}) {
  const state = { calls: 0, aborted: 0 };
  const provider: VoiceProvider = {
    id, kind: "tts", priority, hedgeMs: 20, timeoutMs: 1000,
    available: () => true,
    speak: async (_text, _opts, signal) => {
      state.calls += 1;
      signal.addEventListener("abort", () => { state.aborted += 1; }, { once: true });
      await behaviour(signal);
    },
    ...extra,
  };
  return { provider, state };
}

describe("voice-router", () => {
  it("leader throws and backup speaks once", async () => {
    const leader = fake("leader", 1, async () => { throw new Error("down"); });
    const backup = fake("backup", 2, async () => {});
    const router = createVoiceRouter({ native: false, providers: [leader.provider, backup.provider], hedgeMs: 20 });
    const result = await router.speak("One. Two.");
    expect(result.spoken).toEqual(["One.", "Two."]);
    expect(leader.state.calls).toBe(2);
    expect(backup.state.calls).toBe(2);
  });

  it("leader hangs and hedge wins", async () => {
    const leader = fake("leader", 1, (signal) => new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true })));
    const backup = fake("backup", 2, async () => {});
    const router = createVoiceRouter({ native: false, providers: [leader.provider, backup.provider], hedgeMs: 20 });
    const result = await router.speak("Hello.");
    expect(result.provider).toBe("backup");
    expect(leader.state.aborted).toBeGreaterThan(0);
  });

  it("all fail to browser-native", async () => {
    const leader = fake("leader", 1, async () => { throw new Error("down"); });
    const router = createVoiceRouter({ native: true, providers: [leader.provider], hedgeMs: 20 });
    const result = await router.speak("Hello.");
    expect(result.native).toBe(true);
    expect(result.provider).toBe("browser-native");
  });

  it("stop cancels active providers", async () => {
    const leader = fake("leader", 1, (signal) => new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true })));
    const router = createVoiceRouter({ native: false, providers: [leader.provider], hedgeMs: 20 });
    const pending = router.speak("Hello.");
    router.stop();
    const result = await pending;
    expect(result.cancelled).toBe(true);
    expect(leader.state.aborted).toBeGreaterThan(0);
  });

  it("circuit breaker opens after three failures and resets on success", async () => {
    let fail = true;
    const leader = fake("leader", 1, async () => { if (fail) throw new Error("down"); });
    const backup = fake("backup", 2, async () => {});
    const router = createVoiceRouter({ native: false, providers: [leader.provider, backup.provider], hedgeMs: 20, benchMs: 1000 });
    for (let i = 0; i < 3; i += 1) await router.speak("Hi.");
    expect(router.providers().find((p) => p.id === "leader")?.benched).toBe(true);
    fail = false;
    await router.speak("Hi.");
    expect(router.providers().find((p) => p.id === "leader")?.benched).toBe(true);
    router.reset();
    expect(router.providers().find((p) => p.id === "leader")?.benched).toBe(false);
  });

  it("contains no VOICE secret in client source", async () => {
    const source = readFileSync(new URL("../src/ui/voice-router.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/VOICE_[A-Z]+_KEY|VOICE_MODEL/);
  });

  // Pass 168 (marker: first-audio-wins): the hedge starts the next provider
  // when the leader is slow. The leader's first audio then arrives while the
  // hedged provider is already speaking. Before this fix the hedged voice was
  // only aborted when the leader's utterance finished, so both played.
  it("first audio aborts the hedged provider before the winner finishes", async () => {
    let hedgeSignal: AbortSignal | null = null;
    let hedgeAbortedWhileWinnerSpoke = false;
    const leader: VoiceProvider = {
      id: "server-stream",
      kind: "tts",
      priority: 5,
      hedgeMs: 10,
      timeoutMs: 2000,
      available: () => true,
      speak: async (_text, opts) => {
        await new Promise((resolve) => setTimeout(resolve, 30));
        opts.onFirstAudio?.();
        await new Promise((resolve) => setTimeout(resolve, 30));
        hedgeAbortedWhileWinnerSpoke = hedgeSignal?.aborted ?? false;
      },
    };
    const hedge: VoiceProvider = {
      id: "browser-native",
      kind: "tts",
      priority: 1000,
      hedgeMs: 10,
      timeoutMs: 2000,
      available: () => true,
      speak: (_text, _opts, signal) => {
        hedgeSignal = signal;
        return new Promise<void>((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("cancelled")), { once: true });
        });
      },
    };
    const router = createVoiceRouter({ native: false, providers: [leader, hedge], hedgeMs: 10 });
    const result = await router.speak("Hello.");
    expect(result.provider).toBe("server-stream");
    expect(result.spoken).toEqual(["Hello."]);
    expect(hedgeAbortedWhileWinnerSpoke).toBe(true);
  });

  // Pass 168 (marker: first-audio-wins): the reported overlap, reversed. The
  // browser voice wins the hedge and starts speaking; the slow server stream
  // must be cancelled at that instant instead of playing once its first chunk
  // arrives.
  it("a hedged voice that starts first cancels the slower server stream", async () => {
    let serverSignal: AbortSignal | null = null;
    let serverAbortedWhileNativeSpoke = false;
    const server: VoiceProvider = {
      id: "server-stream",
      kind: "tts",
      priority: 5,
      hedgeMs: 10,
      timeoutMs: 2000,
      available: () => true,
      speak: (_text, _opts, signal) => {
        serverSignal = signal;
        return new Promise<void>((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("cancelled")), { once: true });
        });
      },
    };
    const native: VoiceProvider = {
      id: "browser-native",
      kind: "tts",
      priority: 1000,
      hedgeMs: 10,
      timeoutMs: 2000,
      available: () => true,
      speak: async (_text, opts) => {
        opts.onFirstAudio?.();
        await new Promise((resolve) => setTimeout(resolve, 30));
        serverAbortedWhileNativeSpoke = serverSignal?.aborted ?? false;
      },
    };
    const router = createVoiceRouter({ native: false, providers: [server, native], hedgeMs: 10 });
    const result = await router.speak("Hello.");
    expect(result.provider).toBe("browser-native");
    expect(result.spoken).toEqual(["Hello."]);
    expect(serverAbortedWhileNativeSpoke).toBe(true);
  });

  // Pass 508: the browser-native provider fires `onEnd` on every utterance's
  // `onend`. Forwarded to every sentence, the reply ended after the first
  // sentence and the orb flipped back to "Listening." while three more
  // sentences were still being spoken.
  it("ends the reply once, and only after the last sentence", async () => {
    const ends: number[] = [];
    let spoken = 0;
    const solo: VoiceProvider = {
      id: "solo",
      kind: "tts",
      priority: 1,
      hedgeMs: 20,
      timeoutMs: 1000,
      available: () => true,
      speak: async (_text, opts) => {
        spoken += 1;
        opts.onEnd?.();
      },
    };
    const router = createVoiceRouter({ native: false, providers: [solo], hedgeMs: 20 });
    await router.speak("One. Two. Three.", { onEnd: () => ends.push(spoken) });
    expect(spoken).toBe(3);
    expect(ends).toEqual([3]);
  });
});
