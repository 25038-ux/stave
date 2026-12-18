/**
 * Pass 134 (marker: perf-2) — regression test for the measured resilience
 * defect: in the built app, a denied microphone (and the missing
 * `mediaDevices` case) left the visible state line on "Listening." while the
 * orb was already resting (`aria-pressed="false"`) and `onState` had reported
 * `idle`. Speech and text disagreed: the screen promised a listening mic the
 * browser had just refused.
 *
 * Contract asserted here:
 *  - denied microphone at start: the state line is the human blocked line, the
 *    orb is resting, and the orb's accessible name does not claim to listen;
 *  - the same holds when `navigator.mediaDevices` is absent entirely;
 *  - no provider name or raw error text reaches the visible line;
 *  - typed parity still speaks every reply after the block.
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
  removeEventListener() {}
  get textContent() {
    return "";
  }
  set textContent(_v: string) {}
}

const flush = () => new Promise((r) => setTimeout(r, 10));

function harness(opts: { denied?: boolean; noMediaDevices?: boolean } = {}) {
  const synth = new FakeSynth();
  const orb = new FakeOrb();
  const stateLine = { textContent: "Your turn." };
  const states: string[] = [];
  const constraints: unknown[] = [];
  const mic = { denied: !!opts.denied };
  const env: Record<string, unknown> = {
    AudioContext: undefined,
    speechSynthesis: synth,
    SpeechSynthesisUtterance: FakeUtterance,
    document: { addEventListener: () => {}, removeEventListener: () => {} },
    navigator: opts.noMediaDevices
      ? {}
      : {
          mediaDevices: {
            getUserMedia: (c: unknown) => {
              constraints.push(c);
              return mic.denied
                ? Promise.reject(new Error("NotAllowedError: Permission denied"))
                : Promise.reject(new Error("no device"));
            },
          },
        },
  };
  // The loop reads its browser surface from the injected `env`, so the test
  // never mutates the (getter-only) globals of the test runner.
  const loop = createVoiceLoop({
    orb: orb as never,
    stateLine: stateLine as never,
    env: env as never,
    onState: (s: string) => states.push(s),
    onIntent: async (t: string) => `You said ${t}.`,
    onReply: () => {},
  } as never);
  return { loop, orb, stateLine, states, synth, mic, constraints };
}

describe("pass 134 (perf-2): a blocked microphone never leaves the line claiming to listen", () => {
  test("denied getUM: state line, orb label/pressed and onState all agree", async () => {
    const h = harness({ denied: true });
    await h.loop.start();
    expect(h.stateLine.textContent).toBe(MIC_BLOCKED_LINE);
    expect(h.stateLine.textContent).not.toBe(STATE_LINES.listening);
    expect(h.stateLine.textContent).not.toMatch(/error|denied|provider|NotAllowed/i);
    expect(h.orb.getAttribute("aria-pressed")).toBe("false");
    expect(h.orb.getAttribute("aria-label")).not.toMatch(/Listening/i);
    expect(h.states.at(-1)).toBe("idle");
    h.loop.submitText("hello");
    await flush();
    expect(h.synth.spoken).toHaveLength(1);
    h.loop.dispose();
  });

  test("missing navigator.mediaDevices reports the same blocked line", async () => {
    const h = harness({ noMediaDevices: true });
    await h.loop.start();
    expect(h.stateLine.textContent).toBe(MIC_BLOCKED_LINE);
    expect(h.orb.getAttribute("aria-pressed")).toBe("false");
    expect(h.orb.getAttribute("aria-label")).not.toMatch(/Listening/i);
    h.loop.dispose();
  });
});
