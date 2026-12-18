import { describe, expect, test } from "vitest";
import {
  ECHO_WINDOW_MS,
  MIC_BLOCKED_LINE,
  MIC_CONSTRAINTS,
  STATE_LINES,
  VAD_HOP_MS,
  createVoiceLoop,
  isEcho,
  isStopWord,
  rmsOf,
  zcrOf,
  voiceLoop,
  type AudioContextLike,
  type OrbState,
  type RecognizerLike,
  type RecognitionResultEvent,
  type SynthLike,
  type UtteranceLike,
  type VoiceLoopDeps,
} from "../src/ui/voice-loop";

/**
 * voice-loop: the whole spoken turn (VAD -> STT -> agent -> TTS -> orb) with
 * fake SpeechRecognition, speechSynthesis, AudioContext/AnalyserNode and
 * getUserMedia. No jsdom: the element surface is a stub, as in
 * tests/pass321-molecule-keyboard.test.ts.
 */

type StubOrb = {
  attributes: Record<string, string>;
  style: { properties: Record<string, string>; setProperty(name: string, value: string): void };
  listeners: Map<string, (event: never) => void>;
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
  addEventListener(type: string, listener: (event: never) => void): void;
  removeEventListener(type: string, listener: (event: never) => void): void;
  click(): void;
  keydown(key: string): void;
};

function stubOrb(): StubOrb {
  const orb: StubOrb = {
    attributes: {},
    style: {
      properties: {},
      setProperty(name, value) {
        orb.style.properties[name] = value;
      },
    },
    listeners: new Map(),
    setAttribute(name, value) {
      orb.attributes[name] = value;
    },
    getAttribute(name) {
      return orb.attributes[name] ?? null;
    },
    addEventListener(type, listener) {
      orb.listeners.set(type, listener);
    },
    removeEventListener(type) {
      orb.listeners.delete(type);
    },
    click() {
      orb.listeners.get("click")?.({} as never);
    },
    keydown(key) {
      orb.listeners.get("keydown")?.({ key, preventDefault: () => {} } as never);
    },
  };
  return orb;
}

class FakeRecognizer implements RecognizerLike {
  lang = "";
  interimResults = false;
  continuous = false;
  starts = 0;
  aborts = 0;
  onresult: ((event: RecognitionResultEvent) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  constructor(private readonly log: FakeRecognizer[]) {}
  start() {
    this.starts += 1;
    this.log.push(this);
  }
  abort() {
    this.aborts += 1;
  }
  /** Feeds one final transcript as the browser would. */
  say(transcript: string, isFinal = true) {
    this.onresult?.({
      results: [{ 0: { transcript }, isFinal }],
    });
  }
}

class FakeUtterance implements UtteranceLike {
  text: string;
  rate = 1;
  pitch = 1;
  lang = "";
  voice?: unknown;
  onstart: (() => void) | null = null;
  onboundary: ((event: { charIndex?: number; name?: string }) => void) | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

function fakeSynth() {
  const spoken: FakeUtterance[] = [];
  let cancels = 0;
  const synth: SynthLike = {
    speak(utterance) {
      spoken.push(utterance as FakeUtterance);
    },
    cancel() {
      cancels += 1;
    },
    getVoices() {
      return [{ name: "Fake English", lang: "en-US", default: true }];
    },
  };
  return {
    synth,
    spoken,
    cancels: () => cancels,
    /** Drives the utterance the loop is currently speaking. */
    start: () => spoken.at(-1)?.onstart?.(),
    boundary: (name = "word") => spoken.at(-1)?.onboundary?.({ charIndex: 0, name }),
    end: () => spoken.at(-1)?.onend?.(),
  };
}

function fakeAudio() {
  const samples = new Uint8Array(256);
  let context: AudioContextLike | null = null;
  let connected: unknown[] = [];
  const analyser = {
    fftSize: 0,
    frequencyBinCount: 256,
    getByteTimeDomainData(target: Uint8Array) {
      target.set(samples);
    },
  };
  const Ctor = class implements AudioContextLike {
    state = "running";
    resumeCalls = 0;
    closeCalls = 0;
    resume() {
      this.resumeCalls += 1;
      return Promise.resolve();
    }
    close() {
      this.closeCalls += 1;
      return Promise.resolve();
    }
    createAnalyser() {
      return analyser;
    }
    createMediaStreamSource() {
      return {
        connect(node: unknown) {
          connected.push(node);
        },
      };
    }
  };
  return {
    Ctor,
    analyser,
    samples,
    setContext(value: AudioContextLike | null) {
      context = value;
    },
    getContext: () => context,
    connected: () => connected,
    /** Writes a sine-ish voiced buffer (high RMS, low zero-crossing rate). */
    voiced(amplitude = 0.5) {
      for (let i = 0; i < samples.length; i += 1) {
        samples[i] = Math.round(128 + Math.sin((i / samples.length) * Math.PI * 2) * amplitude * 127);
      }
    },
    /** Writes a flat silence buffer. */
    silence() {
      samples.fill(128);
    },
  };
}

type Harness = {
  orb: StubOrb;
  stateLine: { textContent: string | null };
  liveRegion: { textContent: string | null };
  loop: ReturnType<typeof createVoiceLoop>;
  recognizers: FakeRecognizer[];
  synth: ReturnType<typeof fakeSynth>;
  audio: ReturnType<typeof fakeAudio>;
  constraints: unknown[];
  replies: string[];
  states: OrbState[];
  levels: number[];
  stops: number;
  intents: string[];
  clock: { at: number };
  mic: { denied: boolean };
};

function harness(overrides: Partial<VoiceLoopDeps> = {}): Harness {
  const orb = stubOrb();
  const stateLine = { textContent: null as string | null };
  const liveRegion = { textContent: null as string | null };
  const recognizers: FakeRecognizer[] = [];
  const synth = fakeSynth();
  const audio = fakeAudio();
  const constraints: unknown[] = [];
  const replies: string[] = [];
  const states: OrbState[] = [];
  const levels: number[] = [];
  const intents: string[] = [];
  const clock = { at: 1000 };
  const mic = { denied: false };
  const h: Harness = {
    orb,
    stateLine,
    liveRegion,
    loop: null as never,
    recognizers,
    synth,
    audio,
    constraints,
    replies,
    states,
    levels,
    stops: 0,
    intents,
    clock,
    mic,
  };
  const baseEnv = {
    getUserMedia: async (asked: unknown) => {
      constraints.push(asked);
      if (mic.denied) throw new Error("Permission denied");
      return { getTracks: () => [{ stop: () => {} }] };
    },
    AudioContext: audio.Ctor,
    SpeechRecognition: class extends FakeRecognizer {
      constructor() {
        super(recognizers);
      }
    },
    speechSynthesis: synth.synth,
    SpeechSynthesisUtterance: FakeUtterance,
    document: { addEventListener: () => {}, removeEventListener: () => {} },
  };
  h.loop = createVoiceLoop({
    orb,
    stateLine,
    liveRegion,
    now: () => clock.at,
    setInterval: () => 1,
    clearInterval: () => {},
    onIntent: (text) => {
      intents.push(text);
      return `You said ${text}.`;
    },
    onReply: (text) => replies.push(text),
    onState: (state) => states.push(state),
    onLevel: (level) => levels.push(level),
    onStop: () => {
      h.stops += 1;
    },
    ...overrides,
    // Merge so an override that supplies only `document` keeps the fakes.
    env: { ...baseEnv, ...(overrides.env ?? {}) },
  });
  return h;
}

/** Feeds `count` VAD frames of voiced speech (50 ms each). */
function voicedFrames(h: Harness, count: number, amplitude = 0.5) {
  h.audio.voiced(amplitude);
  for (let i = 0; i < count; i += 1) {
    h.clock.at += VAD_HOP_MS;
    h.loop.frame(rmsOf(h.audio.samples), zcrOf(h.audio.samples), h.clock.at);
  }
}

function silentFrames(h: Harness, count: number) {
  h.audio.silence();
  for (let i = 0; i < count; i += 1) {
    h.clock.at += VAD_HOP_MS;
    h.loop.frame(rmsOf(h.audio.samples), zcrOf(h.audio.samples), h.clock.at);
  }
}

/** Lets the loop's promise chain settle (onIntent -> speak). */
async function flush(): Promise<void> {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
}

/** A harness whose env has no getUserMedia/AudioContext at all. */
function noMicHarness(): Harness {
  const orb = stubOrb();
  const stateLine = { textContent: null as string | null };
  const liveRegion = { textContent: null as string | null };
  const recognizers: FakeRecognizer[] = [];
  const synth = fakeSynth();
  const audio = fakeAudio();
  const clock = { at: 1000 };
  const h: Harness = {
    orb,
    stateLine,
    liveRegion,
    loop: null as never,
    recognizers,
    synth,
    audio,
    constraints: [],
    replies: [],
    states: [],
    levels: [],
    stops: 0,
    intents: [],
    clock,
    mic: { denied: false },
  };
  h.loop = createVoiceLoop({
    orb,
    stateLine,
    liveRegion,
    now: () => clock.at,
    setInterval: () => 1,
    clearInterval: () => {},
    onIntent: (text) => `You said ${text}.`,
    env: {
      AudioContext: undefined,
      SpeechRecognition: class extends FakeRecognizer {
        constructor() {
          super(recognizers);
        }
      },
      speechSynthesis: synth.synth,
      SpeechSynthesisUtterance: FakeUtterance,
      document: { addEventListener: () => {}, removeEventListener: () => {} },
    },
  });
  return h;
}

describe("voice-loop: microphone constraints and graceful fallback", () => {
  test("asks for noise suppression, echo cancellation and automatic gain", async () => {
    const h = harness();
    await h.loop.start();
    expect(h.constraints).toHaveLength(1);
    expect(h.constraints[0]).toEqual(MIC_CONSTRAINTS);
    const audio = (h.constraints[0] as { audio: Record<string, unknown> }).audio;
    expect(audio.noiseSuppression).toBe(true);
    expect(audio.echoCancellation).toBe(true);
    expect(audio.autoGainControl).toBe(true);
    expect(audio.channelCount).toBe(1);
    h.loop.dispose();
  });

  test("a denied microphone says one human line and keeps typed parity", async () => {
    const h = harness();
    h.mic.denied = true;
    await h.loop.start();
    expect(h.stateLine.textContent).toBe(MIC_BLOCKED_LINE);
    expect(h.stateLine.textContent).not.toMatch(/error|denied|provider|NotAllowed/i);
    h.loop.submitText("what is a derivative");
    await flush();
    expect(h.synth.spoken).toHaveLength(1);
    expect(h.synth.spoken[0].text).toBe("You said what is a derivative.");
    h.loop.dispose();
  });

  // Pass 114 (marker: perf-2): a denied microphone must not leave the orb
  // claiming to listen. The orb's accessible name/pressed state and the human
  // state line come from one place, so the blocked mic is reported through
  // setState and the orb stops advertising an open mic.
  test("a denied microphone leaves the orb pressed=false and never claims to listen", async () => {
    const h = harness();
    h.mic.denied = true;
    await h.loop.start();
    expect(h.stateLine.textContent).toBe(MIC_BLOCKED_LINE);
    expect(h.orb.getAttribute("aria-pressed")).toBe("false");
    expect(h.orb.getAttribute("aria-label")).not.toMatch(/Listening/i);
    expect(h.states.at(-1)).toBe("idle");
    // Typed parity survives the blocked mic: the orb becomes live again on
    // the first typed turn and the reply is spoken.
    h.loop.submitText("hello");
    await flush();
    expect(h.synth.spoken).toHaveLength(1);
    // The typed turn speaks, then the orb reports the live turn it just ran.
    expect(h.orb.getAttribute("aria-pressed")).toBe("true");
    expect(h.orb.getAttribute("aria-label")).not.toMatch(/^Microphone on.*blocked/i);
    h.loop.dispose();
  });

  test("no getUserMedia at all still speaks every reply", async () => {
    const h = noMicHarness();
    await h.loop.start();
    expect(h.stateLine.textContent).toBe(MIC_BLOCKED_LINE);
    h.loop.submitText("hello");
    await flush();
    expect(h.synth.spoken).toHaveLength(1);
    h.loop.dispose();
  });
});

describe("voice-loop: VAD rejects transients and opens on voiced speech", () => {
  test("a 120 ms click does not open a segment; 300 ms of voiced frames does", async () => {
    const h = harness();
    await h.loop.start();
    expect(h.loop.segmentOpen()).toBe(false);
    // 120 ms click: two 50 ms voiced frames then silence (120 ms < 250 ms).
    voicedFrames(h, 2);
    silentFrames(h, 6);
    expect(h.loop.segmentOpen()).toBe(false);
    // 300 ms of voiced frames: six 50 ms frames.
    voicedFrames(h, 6);
    expect(h.loop.segmentOpen()).toBe(true);
    expect(h.loop.state()).toBe("listening");
    h.loop.dispose();
  });

  test("600 ms of silence closes the segment", async () => {
    const h = harness();
    await h.loop.start();
    voicedFrames(h, 6);
    expect(h.loop.segmentOpen()).toBe(true);
    silentFrames(h, 12);
    expect(h.loop.segmentOpen()).toBe(false);
    h.loop.dispose();
  });

  test("noise (high zero-crossing rate) never opens a segment", async () => {
    const h = harness();
    await h.loop.start();
    for (let i = 0; i < 12; i += 1) {
      h.clock.at += VAD_HOP_MS;
      h.loop.frame(0.4, 0.9, h.clock.at);
    }
    expect(h.loop.segmentOpen()).toBe(false);
    h.loop.dispose();
  });

  test("the level stays near zero at silence and rises with voiced speech", async () => {
    const h = harness();
    await h.loop.start();
    silentFrames(h, 8);
    expect(h.loop.level()).toBeLessThan(0.05);
    voicedFrames(h, 8);
    expect(h.loop.level()).toBeGreaterThan(0.05);
    expect(h.orb.style.properties["--orb-level"]).toBeDefined();
    h.loop.dispose();
  });
});

describe("voice-loop: state machine and TTS", () => {
  test("idle -> listening -> thinking -> speaking -> listening on a final transcript", async () => {
    const h = harness();
    await h.loop.start();
    expect(h.loop.state()).toBe("listening");
    const r = h.recognizers[0];
    expect(r.continuous).toBe(true);
    expect(r.interimResults).toBe(true);
    r.say("what is a derivative");
    expect(h.loop.state()).toBe("thinking");
    expect(h.orb.attributes["data-state"]).toBe("thinking");
    await Promise.resolve();
    await Promise.resolve();
    expect(h.synth.spoken).toHaveLength(1);
    expect(h.synth.spoken[0].text).toBe("You said what is a derivative.");
    expect(h.synth.spoken[0].rate).toBe(0.92);
    expect(h.synth.spoken[0].pitch).toBe(1);
    h.synth.start();
    expect(h.loop.state()).toBe("speaking");
    expect(h.orb.attributes["data-state"]).toBe("speaking");
    h.synth.boundary();
    expect(h.loop.level()).toBeGreaterThan(0);
    h.synth.end();
    expect(h.loop.state()).toBe("listening");
    expect(h.orb.attributes["data-state"]).toBe("listening");
    expect(h.states).toEqual(["listening", "thinking", "speaking", "listening"]);
    h.loop.dispose();
  });

  test("every reply is spoken, and the state line stays human", async () => {
    const h = harness();
    await h.loop.start();
    h.loop.submitText("first question");
    await flush();
    h.synth.end();
    h.loop.submitText("second question");
    await flush();
    expect(h.synth.spoken.map((u) => u.text)).toEqual([
      "You said first question.",
      "You said second question.",
    ]);
    expect(h.replies).toEqual(["You said first question.", "You said second question."]);
    expect(h.liveRegion.textContent).toBe("You said second question.");
    for (const line of Object.values(STATE_LINES)) {
      expect(line).not.toMatch(/error|provider|undefined|null|\[object/i);
    }
    expect(h.stateLine.textContent).not.toMatch(/error|provider/i);
    h.loop.dispose();
  });

  test("an agent failure never reaches the learner as an error string", async () => {
    const h = harness({ onIntent: () => Promise.reject(new Error("provider 500")) });
    await h.loop.start();
    h.loop.submitText("anything");
    await flush();
    expect(h.synth.spoken[0].text).not.toMatch(/provider|500|error/i);
    expect(h.liveRegion.textContent).not.toMatch(/provider|500|error/i);
    h.loop.dispose();
  });

  // Pass 508: a four-sentence reply used to end after the first sentence, so
  // the orb said "Listening." while three more sentences were still spoken.
  test("a multi-sentence reply keeps the orb speaking until the last sentence ends", async () => {
    const h = harness({ onIntent: () => "First sentence. Second sentence. Third sentence." });
    await h.loop.start();
    h.loop.submitText("teach me fractions");
    await flush();
    expect(h.synth.spoken).toHaveLength(1);
    h.synth.start();
    expect(h.loop.state()).toBe("speaking");
    h.synth.end();
    await flush();
    // The first sentence is over, but the reply is not: the orb stays speaking.
    expect(h.loop.state()).toBe("speaking");
    expect(h.synth.spoken).toHaveLength(2);
    h.synth.end();
    await flush();
    expect(h.synth.spoken).toHaveLength(3);
    expect(h.loop.state()).toBe("speaking");
    h.synth.end();
    // The last sentence ended: now, and only now, the orb listens again.
    expect(h.loop.state()).toBe("listening");
    expect(h.orb.attributes["data-state"]).toBe("listening");
    h.loop.dispose();
  });
});

describe("voice-loop: echo guard", () => {
  test("no transcript is accepted while the agent speaks", async () => {
    const h = harness();
    await h.loop.start();
    const r = h.recognizers[0];
    r.say("hello there");
    await Promise.resolve();
    await Promise.resolve();
    h.synth.start();
    expect(h.loop.speaking()).toBe(true);
    const before = h.intents.length;
    r.say("the answer is four");
    await Promise.resolve();
    expect(h.intents.length).toBe(before);
    h.loop.dispose();
  });

  test("a transcript matching the agent's last utterance within 1.5 s is discarded", async () => {
    const h = harness();
    await h.loop.start();
    h.loop.submitText("what is four plus four");
    await flush();
    h.synth.end();
    const r = h.recognizers[0];
    const before = h.intents.length;
    h.clock.at += 500;
    r.say("You said what is four plus four.");
    await Promise.resolve();
    expect(h.intents.length).toBe(before);
    // After the window the same words are a real turn again.
    h.clock.at += ECHO_WINDOW_MS + 1;
    r.say("You said what is four plus four.");
    await Promise.resolve();
    expect(h.intents.length).toBe(before + 1);
    h.loop.dispose();
  });

  test("isEcho is exact about the window and the wording", () => {
    expect(isEcho("the answer is four", "the answer is four", 100)).toBe(true);
    expect(isEcho("the answer is four", "the answer is four", ECHO_WINDOW_MS + 1)).toBe(false);
    expect(isEcho("what is a derivative", "the answer is four", 100)).toBe(false);
    expect(isEcho("", "the answer is four", 100)).toBe(false);
  });

  test("the mic is ignored while the agent speaks", async () => {
    const h = harness();
    await h.loop.start();
    h.loop.submitText("hello");
    await flush();
    h.synth.start();
    const levelAtStart = h.loop.level();
    voicedFrames(h, 8);
    expect(h.loop.level()).toBe(levelAtStart);
    expect(h.loop.segmentOpen()).toBe(false);
    h.loop.dispose();
  });
});

describe("voice-loop: stop", () => {
  test("the word stop cancels both speech and recognition", async () => {
    const h = harness();
    await h.loop.start();
    h.loop.submitText("hello");
    await flush();
    h.synth.start();
    const cancelsBefore = h.synth.cancels();
    const r = h.recognizers.at(-1)!;
    r.say("stop");
    expect(h.synth.cancels()).toBe(cancelsBefore + 1);
    expect(r.aborts).toBeGreaterThan(0);
    expect(h.loop.state()).toBe("listening");
    expect(h.stops).toBe(1);
    h.loop.dispose();
  });

  test("Escape twice stops; one Escape does not", async () => {
    const h = harness();
    const docListeners = new Map<string, (event: never) => void>();
    const h2 = harness({
      env: {
        document: {
          addEventListener: (type, listener) => docListeners.set(type, listener),
          removeEventListener: (type) => docListeners.delete(type),
        },
      },
    });
    void h;
    await h2.loop.start();
    h2.loop.submitText("hello");
    await flush();
    h2.synth.start();
    const cancelsBefore = h2.synth.cancels();
    const keydown = docListeners.get("keydown")!;
    keydown({ key: "Escape" } as never);
    expect(h2.synth.cancels()).toBe(cancelsBefore);
    h2.clock.at += 200;
    keydown({ key: "Escape" } as never);
    expect(h2.synth.cancels()).toBe(cancelsBefore + 1);
    expect(h2.loop.state()).toBe("listening");
    h2.loop.dispose();
  });

  test("a tap and Space/Enter on the orb both stop", async () => {
    const h = harness();
    await h.loop.start();
    h.loop.submitText("hello");
    await flush();
    h.synth.start();
    const cancelsBefore = h.synth.cancels();
    h.orb.click();
    expect(h.synth.cancels()).toBe(cancelsBefore + 1);
    h.loop.submitText("again");
    await flush();
    h.synth.start();
    h.orb.keydown(" ");
    expect(h.synth.cancels()).toBe(cancelsBefore + 2);
    h.loop.submitText("and again");
    await flush();
    h.synth.start();
    h.orb.keydown("Enter");
    expect(h.synth.cancels()).toBe(cancelsBefore + 3);
    expect(h.loop.state()).toBe("listening");
    h.loop.dispose();
  });

  test("isStopWord accepts the word stop and its short orders only", () => {
    expect(isStopWord("stop")).toBe(true);
    expect(isStopWord("Stop.")).toBe(true);
    expect(isStopWord("stop it")).toBe(true);
    expect(isStopWord("stop the music")).toBe(false);
    expect(isStopWord("nonstop")).toBe(false);
  });
});

describe("voice-loop: typed parity", () => {
  test("submitText goes through the same reply and speak flow", async () => {
    const h = harness();
    await h.loop.start();
    const r = h.recognizers[0];
    r.say("spoken question");
    await Promise.resolve();
    await Promise.resolve();
    h.synth.end();
    h.loop.submitText("typed question");
    await flush();
    expect(h.intents).toEqual(["spoken question", "typed question"]);
    expect(h.synth.spoken.map((u) => u.text)).toEqual([
      "You said spoken question.",
      "You said typed question.",
    ]);
    expect(h.loop.state()).toBe("speaking");
    h.synth.end();
    expect(h.loop.state()).toBe("listening");
    h.loop.dispose();
  });

  test("typed stop cancels speech too", async () => {
    const h = harness();
    await h.loop.start();
    h.loop.submitText("hello");
    await flush();
    h.synth.start();
    const cancelsBefore = h.synth.cancels();
    h.loop.submitText("stop");
    await flush();
    expect(h.synth.cancels()).toBe(cancelsBefore + 1);
    expect(h.loop.state()).toBe("listening");
    h.loop.dispose();
  });
});

describe("voice-loop: orb-state-wiring", () => {
  /**
   * The orb is the page: `data-state`, the state line and `--orb-level` must
   * move together through listening -> thinking -> speaking -> listening, and
   * a finished turn (browser `onend`) or a barge-in must leave the orb in
   * listening with no leftover level. The fake synthesiser is driven by hand,
   * so every assertion is gated on an explicit `synth.end()` — nothing waits
   * on a real timer, and `speak()` always settles.
   */
  test("drives data-state, state line and --orb-level through the whole turn", async () => {
    const h = harness();
    await h.loop.start();
    // Mic is open: the orb says it is listening.
    expect(h.loop.state()).toBe("listening");
    expect(h.orb.getAttribute("data-state")).toBe("listening");
    expect(h.stateLine.textContent).toBe(STATE_LINES.listening);
    expect(Number(h.orb.style.properties["--orb-level"])).toBe(0);

    const r = h.recognizers[0];
    r.say("hello there");
    // thinking: the agent has the words, nothing is spoken yet.
    expect(h.loop.state()).toBe("thinking");
    expect(h.orb.getAttribute("data-state")).toBe("thinking");
    expect(h.stateLine.textContent).toBe(STATE_LINES.thinking);
    expect(Number(h.orb.style.properties["--orb-level"])).toBe(0);

    // speaking: the reply is handed to TTS and the orb seeds a level.
    await flush();
    expect(h.synth.spoken.map((u) => u.text)).toEqual(["You said hello there."]);
    expect(h.loop.state()).toBe("speaking");
    expect(h.orb.getAttribute("data-state")).toBe("speaking");
    expect(h.stateLine.textContent).toBe(STATE_LINES.speaking);
    expect(Number(h.orb.style.properties["--orb-level"])).toBeGreaterThan(0);

    // TTS end: back to listening with the level reset.
    h.synth.end();
    await Promise.resolve();
    expect(h.loop.state()).toBe("listening");
    expect(h.orb.getAttribute("data-state")).toBe("listening");
    expect(h.stateLine.textContent).toBe(STATE_LINES.listening);
    expect(Number(h.orb.style.properties["--orb-level"])).toBe(0);
    h.loop.dispose();
  });

  test("submitText settles and returns the orb to listening with level 0", async () => {
    const h = harness();
    await h.loop.start();
    const done = h.loop.submitText("typed question");
    await flush();
    expect(h.intents).toEqual(["typed question"]);
    expect(h.stateLine.textContent).toBe(STATE_LINES.speaking);
    expect(h.orb.getAttribute("data-state")).toBe("speaking");
    h.synth.end();
    await done;
    expect(h.loop.state()).toBe("listening");
    expect(h.orb.getAttribute("data-state")).toBe("listening");
    expect(h.stateLine.textContent).toBe(STATE_LINES.listening);
    expect(Number(h.orb.style.properties["--orb-level"])).toBe(0);
    h.loop.dispose();
  });

  test("a stale speaking/thinking level is reset to 0 when returning to listening", async () => {
    const h = harness();
    await h.loop.start();
    h.loop.submitText("first question");
    await flush();
    expect(h.loop.state()).toBe("speaking");
    // A provider reports a loud envelope, then the turn is barged in on.
    h.synth.start();
    h.synth.boundary();
    expect(Number(h.orb.style.properties["--orb-level"])).toBeGreaterThan(0);
    h.orb.click();
    expect(h.loop.state()).toBe("listening");
    expect(h.orb.getAttribute("data-state")).toBe("listening");
    expect(h.stateLine.textContent).toBe(STATE_LINES.listening);
    expect(Number(h.orb.style.properties["--orb-level"])).toBe(0);

    // And a second turn that ends normally also clears the level.
    h.loop.submitText("second question");
    await flush();
    h.synth.end();
    await flush();
    expect(h.loop.state()).toBe("listening");
    expect(Number(h.orb.style.properties["--orb-level"])).toBe(0);
    h.loop.dispose();
  });
});

describe("voice-loop: the module-level singleton", () => {
  test("voiceLoop.configure builds a loop that speaks a typed reply", async () => {
    const orb = stubOrb();
    const stateLine = { textContent: null as string | null };
    const synth = fakeSynth();
    const loop = voiceLoop.configure({
      orb,
      stateLine,
      onIntent: () => "Four.",
      env: {
        getUserMedia: async () => ({ getTracks: () => [{ stop: () => {} }] }),
        AudioContext: fakeAudio().Ctor,
        speechSynthesis: synth.synth,
        SpeechSynthesisUtterance: FakeUtterance,
        document: { addEventListener: () => {}, removeEventListener: () => {} },
      },
    });
    expect(loop).toBe(voiceLoop.instance());
    voiceLoop.submitText("what is two plus two");
    await flush();
    expect(synth.spoken[0].text).toBe("Four.");
    expect(voiceLoop.state()).toBe("speaking");
    voiceLoop.stop();
    expect(voiceLoop.state()).toBe("idle");
    voiceLoop.dispose();
  });
});
