// PASS 90 (marker: perf-2) — offline voice fallback must never wedge.
//
// Reproducible failure measured on the built app with the network unreachable:
// the TTS provider leads and never answers (offline fetch hangs), the hedge
// timer fires and starts the browser-native provider, which speaks the
// sentence fine — and then the leader's own ceiling timer fires and calls
// startNext() even though the sentence already settled. With no provider left
// startNext() returns silently, the pending promise is never settled, and
// `speak()` awaits it forever: the orb sat on "Speaking." until reload.
//
// The invariant: once a race has settled, provider timers are inert, and a
// race always settles (a winner, or a rejection) — never a dangling promise.
import { describe, expect, it } from "vitest";
import { createVoiceRouter, type VoiceProvider } from "../src/ui/voice-router";

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("pass 90 perf-2 — offline voice fallback settles instead of wedging", () => {
  it("settles with the native fallback even when the benched leader's ceiling fires afterwards", async () => {
    let leaderCalls = 0;
    const offlineLeader: VoiceProvider = {
      id: "offline-leader",
      kind: "tts",
      priority: 1,
      // Short windows so the ceiling lands inside the test.
      hedgeMs: 20,
      timeoutMs: 200,
      speak: () => {
        leaderCalls += 1;
        // Offline: the request hangs forever and ignores the abort signal.
        return new Promise<void>(() => {});
      },
    };
    // The router registers the real browser-native fallback itself; measuring
    // its provider id tells us whose voice actually played.
    const router = createVoiceRouter({ providers: [offlineLeader] });

    const outcome = await Promise.race([
      router.speak("One half plus one half is one."),
      new Promise<"wedged">((resolve) => setTimeout(() => resolve("wedged"), 1500)),
    ]);

    expect(outcome).not.toBe("wedged");
    if (outcome === "wedged") return;
    expect(leaderCalls).toBe(1);
    expect(outcome.provider).toBe("browser-native");
    expect(outcome.native).toBe(true);
    expect(outcome.spoken).toEqual(["One half plus one half is one."]);

    // The offline leader is the only registered server-side TTS; the native
    // fallback answered the sentence and the text fallback stayed intact.
    expect(outcome.audio.length).toBe(1);
    await flush();
  }, 5000);
});

describe("pass 90 perf-2 — a hung last provider settles instead of dangling", () => {
  it("settles the race when the only provider hangs past its ceiling", async () => {
    const hung: VoiceProvider = {
      id: "hung-tts",
      kind: "tts",
      priority: 1,
      timeoutMs: 200,
      // Offline: the request hangs forever and ignores the abort signal.
      speak: () => new Promise<void>(() => {}),
    };
    const router = createVoiceRouter({ native: false, providers: [hung] });

    const outcome = await Promise.race([
      router
        .speak("One half plus one half is one.")
        .then((r) => ({ kind: "settled" as const, r }))
        .catch((e) => ({ kind: "rejected" as const, e })),
      new Promise<{ kind: "wedged" }>((resolve) => setTimeout(() => resolve({ kind: "wedged" }), 1200)),
    ]);

    expect(outcome.kind).not.toBe("wedged");
  }, 4000);
});
