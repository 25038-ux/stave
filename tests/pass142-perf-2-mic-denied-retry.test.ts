/**
 * Pass 142 (marker: perf-2) — regression test for the measured resilience
 * defect in the built app: after a denied microphone the loop reported the
 * blocked line *once* (`saidMicBlocked` latch) and never asked again.
 *
 * Measured: in the built app under a denied microphone the probe reached
 * `stateLine: "Listening."` (i.e. the orb looked open) after the blocked
 * report. The user therefore had no path back to voice: activating the orb
 * after they allowed the microphone in the browser prompt left the blocked
 * line and never re-requested `getUserMedia`. Resilience means the voice path
 * recovers once the user unblocks the mic.
 *
 * Contract asserted here (new):
 *  - a denied microphone asks exactly once per activation attempt;
 *  - activating the orb again after the block re-requests the microphone;
 *  - when the retry succeeds the line stops claiming the mic is blocked and
 *    the orb is live again (`aria-pressed="true"`, "Listening.");
 *  - a second denial does not stack announcements (still one blocked line, mic
 *    still closed, typed parity intact).
 */
import { describe, expect, test } from "vitest";
import { MIC_BLOCKED_LINE, STATE_LINES, createVoiceLoop } from "../src/ui/voice-loop";

class FakeUtterance {
  text: string;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

class FakeSynth {
  spoken: FakeUtterance[] = [];
  speak(u: FakeUtterance) {
    this.spoken.push(u);
    u.onstart?.();
    setTimeout(() => u.onend?.(), 0);
  }
  cancel() {}
  getVoices() {
    return [];
  }
  addEventListener() {}
  removeEventListener() {}
}

class FakeOrb {
  attrs = new Map<string, string>();
  style = { setProperty: (_k: string, _v: string) => {} };
  listeners = new Map<string, unknown[]>();
  setAttribute(k: string, v: string) {
    this.attrs.set(k, v);
  }
  getAttribute(k: string) {
    return this.attrs.get(k) ?? null;
  }
  addEventListener(type: string, fn: unknown) {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }
  removeEventListener(type: string, fn: unknown) {
    const list = this.listeners.get(type) ?? [];
    this.listeners.set(
      type,
      list.filter((f) => f !== fn),
    );
  }
  /** Activates the orb the way a user does (click). */
  click() {
    for (const fn of this.listeners.get("click") ?? []) (fn as () => void)();
  }
}

class FakeAnalyser {
  fftSize = 512;
  frequencyBinCount = 256;
  getByteTimeDomainData(buf: Uint8Array) {
    buf.fill(128);
  }
}

class FakeAudioContext {
  sampleRate = 48000;
  destination = {};
  createAnalyser() {
    return new FakeAnalyser();
  }
  createMediaStreamSource() {
    return { connect() {} };
  }
  resume() {
    return Promise.resolve();
  }
  close() {
    return Promise.resolve();
  }
}

const flush = () => new Promise((r) => setTimeout(r, 10));

function harness() {
  const synth = new FakeSynth();
  const orb = new FakeOrb();
  const stateLine = { textContent: "Your turn." };
  const states: string[] = [];
  let allows = false;
  let attempts = 0;
  const env: Record<string, unknown> = {
    AudioContext: FakeAudioContext,
    speechSynthesis: synth,
    SpeechSynthesisUtterance: FakeUtterance,
    document: { addEventListener: () => {}, removeEventListener: () => {} },
    navigator: {
      mediaDevices: {
        getUserMedia: () => {
          attempts += 1;
          return allows
            ? Promise.resolve({ getTracks: () => [{ stop() {} }] })
            : Promise.reject(new Error("NotAllowedError: Permission denied"));
        },
      },
    },
  };
  const loop = createVoiceLoop({
    orb: orb as never,
    stateLine: stateLine as never,
    env: env as never,
    onState: (s: string) => states.push(s),
    onIntent: async (t: string) => `You said ${t}.`,
    onReply: () => {},
  } as never);
  return {
    loop,
    orb,
    stateLine,
    states,
    synth,
    get attempts() {
      return attempts;
    },
    allow() {
      allows = true;
    },
  };
}

describe("pass 142 (perf-2): a blocked microphone is retried when the user activates the orb", () => {
  test("denied mic, then the user unblocks it: voice comes back", async () => {
    const h = harness();
    await h.loop.start();
    expect(h.stateLine.textContent).toBe(MIC_BLOCKED_LINE);
    expect(h.orb.getAttribute("aria-pressed")).toBe("false");

    // The user allows the microphone in the browser prompt and presses the orb.
    h.allow();
    h.orb.click();
    await flush();

    expect(h.attempts).toBe(2);
    expect(h.stateLine.textContent).not.toBe(MIC_BLOCKED_LINE);
    expect(h.stateLine.textContent).toBe(STATE_LINES.listening);
    expect(h.orb.getAttribute("aria-pressed")).toBe("true");
    h.loop.dispose();
  });

  test("a second denial keeps one blocked line and typed parity stays open", async () => {
    const h = harness();
    await h.loop.start();
    h.orb.click();
    await flush();
    expect(h.attempts).toBe(2);
    expect(h.stateLine.textContent).toBe(MIC_BLOCKED_LINE);
    expect(h.orb.getAttribute("aria-pressed")).toBe("false");
    h.loop.submitText("still here");
    await flush();
    expect(h.synth.spoken).toHaveLength(1);
    h.loop.dispose();
  });
});
