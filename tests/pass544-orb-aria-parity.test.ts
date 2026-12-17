import { describe, expect, test } from "vitest";
import {
  ORB_ACTIVE_LABEL,
  ORB_ROLE_LABEL,
  STATE_LINES,
  createVoiceLoop,
  type OrbState,
  type RecognitionResultEvent,
  type RecognizerLike,
  type UtteranceLike,
} from "../src/ui/voice-loop";

/**
 * F910-5 screen-reader parity for the orb.
 *
 * The resting markup says `aria-label="Speak a command or equation"` and
 * `aria-pressed="false"`. Before this pass the loop only rewrote
 * `data-state` + the state line, so a screen-reader learner who started a
 * turn heard the resting label forever and `aria-pressed` never told AT that
 * the microphone was open. The directory region is also written from setState,
 * so it must stay quiet (it cannot steal live-region ownership).
 *
 * No browser or screen reader is present here: this is attribute contract,
 * NOT assistive-technology usability evidence.
 */

type Attrs = Record<string, string>;

function orbStub(attrs: Attrs) {
  const listeners = new Map<string, (event: never) => void>();
  return {
    attrs,
    setAttribute(name: string, value: string) {
      attrs[name] = value;
    },
    getAttribute(name: string) {
      return attrs[name] ?? null;
    },
    style: { setProperty: () => {} },
    addEventListener(type: string, listener: (event: never) => void) {
      listeners.set(type, listener);
    },
    removeEventListener(type: string) {
      listeners.delete(type);
    },
  };
}

class Rec implements RecognizerLike {
  lang = "";
  interimResults = false;
  continuous = false;
  onresult: ((event: RecognitionResultEvent) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start() {}
  abort() {}
}

function makeLoop() {
  const attrs: Attrs = {
    "aria-label": ORB_ROLE_LABEL,
    "aria-pressed": "false",
    "data-state": "idle",
  };
  const orb = orbStub(attrs);
  const stateLine = { textContent: null as string | null };
  const liveRegion = { textContent: null as string | null };
  let at = 1000;
  const spoken: UtteranceLike[] = [];
  const loop = createVoiceLoop({
    orb: orb as never,
    stateLine,
    liveRegion,
    now: () => at,
    setInterval: () => 1,
    clearInterval: () => {},
    onIntent: () => "You said hello.",
    env: {
      getUserMedia: async () => ({ getTracks: () => [{ stop: () => {} }] }),
      AudioContext: class {
        createAnalyser() {
          return { fftSize: 512, frequencyBinCount: 256, getByteTimeDomainData: () => {} };
        }
        createMediaStreamSource() {
          return { connect: () => {} };
        }
        close() {
          return Promise.resolve();
        }
      } as never,
      SpeechRecognition: Rec as never,
      speechSynthesis: {
        speak: (utterance: unknown) => {
          spoken.push(utterance as UtteranceLike);
        },
        cancel: () => {},
        getVoices: () => [{ name: "Test", lang: "en-US", default: true }],
      },
      SpeechSynthesisUtterance: class {
        rate = 1;
        pitch = 1;
        lang = "";
        onstart: (() => void) | null = null;
        onboundary: (() => void) | null = null;
        onend: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor(public text: string) {}
      } as never,
      document: { addEventListener: () => {}, removeEventListener: () => {} },
    },
  });
  return { loop, attrs, stateLine, liveRegion, spoken };
}

describe("orb aria parity (F910-5)", () => {
  test("the resting markup label is the one the loop restores", () => {
    expect(ORB_ROLE_LABEL).toBe("Speak a command or equation");
    expect(ORB_ACTIVE_LABEL).not.toBe(ORB_ROLE_LABEL);
    for (const state of Object.keys(STATE_LINES) as OrbState[]) {
      expect(STATE_LINES[state].length).toBeGreaterThan(1);
    }
  });

  test("start() opens the mic: pressed true and the label names the live state", () => {
    const { loop, attrs, stateLine } = makeLoop();
    void loop.start();
    expect(attrs["aria-pressed"]).toBe("true");
    expect(attrs["aria-label"]).toContain(ORB_ACTIVE_LABEL);
    expect(attrs["aria-label"]).toContain(STATE_LINES.listening);
    // The label and the visible state line never disagree.
    expect(stateLine.textContent).toBe(STATE_LINES.listening);
    expect(attrs["data-state"]).toBe("listening");
  });

  test("dispose() closes the mic: pressed back to false and the single resting label", () => {
    const { loop, attrs } = makeLoop();
    void loop.start();
    loop.dispose();
    expect(attrs["aria-pressed"]).toBe("false");
    expect(attrs["aria-label"]).toBe(ORB_ROLE_LABEL);
    expect(attrs["data-state"]).toBe("idle");
  });

  test("a turn reports thinking and speaking, then returns to the resting label", async () => {
    const { loop, attrs, spoken } = makeLoop();
    void loop.start();
    const turn = loop.submitText("hello");
    await Promise.resolve();
    await Promise.resolve();
    expect(attrs["aria-pressed"]).toBe("true");
    expect(spoken).toHaveLength(1);
    // The registry flips the orb to `speaking` when the utterance starts.
    spoken[0].onstart?.();
    expect(attrs["aria-label"]).toContain(STATE_LINES.speaking);
    // The browser's `onend` is the honest end of the utterance.
    spoken[0].onend?.();
    await turn;
    expect(attrs["aria-label"]).toContain(STATE_LINES.listening);
    expect(attrs["aria-pressed"]).toBe("true");
    loop.dispose();
    expect(attrs["aria-label"]).toBe(ORB_ROLE_LABEL);
  });

  test("the loop never writes the self-describing label or the live region from setState", () => {
    const { loop, attrs, liveRegion } = makeLoop();
    void loop.start();
    expect(attrs["aria-roledescription"]).toBeUndefined();
    expect(liveRegion.textContent).toBeNull();
  });
});
