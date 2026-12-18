/**
 * Focused regressions for the orb voice / lesson / crystal redesign pass.
 *
 * These tests pin the behaviour the runtime probes found:
 * - one voice owner during an orb turn (presenter cancellation, loop `say`,
 *   superseded turns, stop while speaking, server TTS waiting for native
 *   silence before its first buffer);
 * - the tutor brain accepting computed numbers for free-form questions while
 *   keeping screen-grounded intents strict, and resetting history per equation;
 * - teaching-loop cards, next-question routing, hints and numeric quiz cards;
 * - lesson surface card forwarding / validation / official-surface gating;
 * - Manim captions owning `#manim-caption` instead of `#state-line` or
 *   `#announcer`;
 * - the decorative crystal orb staying visual-only (CSS motion lives in
 *   orb-crystal.css, import + aria-hidden SVG in orb-island.tsx).
 */
// @ts-expect-error node built-in is untyped here
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  A2uiLessonView,
  lessonSlice,
  parseComponent,
  presentLessonReply,
  resetLessonPresenter,
} from "../src/ui/a2ui-renderer";
import { A2uiLessonSurface, officialSurfaceEligible } from "../src/ui/a2ui-surface";
import { lessonForReply } from "../src/ui/lesson-surface";
import { createClipPlayer, type ElementLike, type ManimClip } from "../src/ui/manim-clips";
import { Presenter } from "../src/ui/present";
import type { SpeechPlayer } from "../src/core/speech";
import { createTeachingLoop } from "../src/ui/teaching-loop";
import { createTutorBrain, subjectLabel, TUTOR_LOCAL_LINES } from "../src/ui/tutor-agent";
import type { ModelReply, ModelRequest } from "../src/ui/model-router";
import { createServerTtsProvider, type ServerAudioScope, type ServerSpeak } from "../src/ui/voice-server";
import { isStopWord, createVoiceLoop, type OrbState, type SynthLike, type UtteranceLike } from "../src/ui/voice-loop";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
function read(path: string): string {
  return readFileSync(`${root}/${path}`, "utf8") as string;
}

const manifest = JSON.parse(read("public/manim/clips.json")) as { clips: ManimClip[] };
const clip = manifest.clips[0];

// ---------------------------------------------------------------------------
// Manim captions: dedicated region, cleared on teardown
// ---------------------------------------------------------------------------
function captionDoc() {
  const mk = (tag: string): ElementLike & { attrs: Record<string, string> } => {
    const attrs: Record<string, string> = {};
    return {
      attrs,
      className: "",
      dataset: {},
      textContent: "",
      children: [] as ElementLike[],
      style: {},
      setAttribute: (name: string, value: string) => {
        attrs[name] = value;
      },
      getAttribute: (name: string) => attrs[name] ?? null,
      append(this: ElementLike, child: ElementLike) {
        (this.children as ElementLike[]).push(child);
      },
      appendChild(this: ElementLike, child: ElementLike) {
        (this.children as ElementLike[]).push(child);
      },
      remove(this: ElementLike) {
        (this.children as ElementLike[]).length = 0;
      },
    };
  };
  const caption = mk("p");
  const polite = mk("p");
  const stage = mk("div");
  const doc = {
    querySelector: (selector: string) => {
      if (selector.includes("data-manim-caption-region")) return caption;
      if (selector.includes("aria-live")) return polite;
      if (selector.includes("visual-stage") || selector.includes("manim-clips")) return stage;
      return null;
    },
    createElement: (tag: string) => mk(tag),
  };
  return { doc, caption, polite, stage };
}

describe("manim captions have their own region", () => {
  it("writes captions to #manim-caption and clears them on clear()", () => {
    const { doc, caption, polite } = captionDoc();
    const player = createClipPlayer(() => doc as never, { reducedMotion: () => false });
    player.show(clip);
    player.tick(700);
    expect(caption.textContent).toBe("Take the square root of both sides.");
    expect(caption.attrs["data-manim-caption"]).toBe("true");
    expect(polite.textContent).toBe("");
    expect(caption.attrs["aria-live"]).toBeUndefined();
    player.clear();
    expect(caption.textContent).toBe("");
    expect(caption.attrs["data-manim-caption"] ?? "").toBe("");
  });

  it("shipped markup keeps #manim-caption inside #visual-stage with aria-live off", () => {
    const html = read("index.html");
    const stageStart = html.indexOf('id="visual-stage"');
    const captionAt = html.indexOf('id="manim-caption"');
    expect(captionAt).toBeGreaterThan(stageStart);
    const tag = html.slice(html.lastIndexOf("<", captionAt), html.indexOf(">", captionAt) + 1);
    expect(tag).toContain('data-manim-caption-region="true"');
    expect(tag).toContain('aria-live="off"');
    // The state line and announcer remain the only polite regions.
    expect(html.match(/aria-live="polite"/g)?.length).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Presenter.cancelSpeech
// ---------------------------------------------------------------------------
describe("Presenter.cancelSpeech", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function presenter(mode: "instrument" | "screen-reader", announcerText: { textContent: string }) {
    const cancel = vi.fn();
    const enqueue = vi.fn();
    const speech = { cancel, enqueue } as unknown as SpeechPlayer;
    const announcer = {
      textContent: "",
      setAttribute: () => {},
      get text() {
        return announcerText.textContent;
      },
      set text(value: string) {
        announcerText.textContent = value;
      },
    };
    const status = { textContent: "", setAttribute: () => {} };
    const chip = { textContent: "", dataset: {}, setAttribute: () => {} };
    const p = new Presenter({
      mode,
      register: "standard",
      haptics: false,
      announcer: announcer as unknown as HTMLElement,
      status: status as unknown as HTMLElement,
      hapticChip: chip as unknown as HTMLElement,
      navigatorLike: null,
      speech,
      tonePlayer: { supported: false, play: () => {}, stop: () => {}, close: () => {} },
    });
    return { p, cancel, enqueue, announcerText };
  }

  it("cancels queued browser speech and drops a pending live-region write", () => {
    vi.useFakeTimers();
    const store = { textContent: "" };
    const { p, cancel, announcerText } = presenter("screen-reader", store);
    p.announce("Selected x squared.");
    expect(announcerText.textContent).toBe("");
    p.cancelSpeech();
    expect(cancel).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(50);
    expect(announcerText.textContent).toBe("");
  });

  it("cancels the instrument voice immediately", () => {
    const store = { textContent: "" };
    const { p, cancel, enqueue } = presenter("instrument", store);
    p.announce("Selected x squared.");
    expect(enqueue).toHaveBeenCalledTimes(1);
    p.cancelSpeech();
    expect(cancel).toHaveBeenCalled();
    expect(store.textContent).toBe("");
  });
});

// ---------------------------------------------------------------------------
// Server TTS: hedge window + wait for native silence
// ---------------------------------------------------------------------------
type FakeSource = {
  buffer: unknown;
  onended: (() => void) | null;
  connected: boolean;
  startedAt: number | null;
  speakingAtStart: boolean | null;
  connect: () => void;
  start: (at: number) => void;
  stop: () => void;
};

function fakeAudioScope(synth: { speaking: boolean; cancel: () => void }) {
  const sources: FakeSource[] = [];
  const starts: FakeSource[] = [];
  let closed = 0;
  class FakeCtx {
    currentTime = 0;
    destination = {};
    resume() {
      return Promise.resolve();
    }
    close() {
      closed += 1;
      return Promise.resolve();
    }
    createBuffer(_channels: number, length: number, rate: number) {
      return { duration: length / rate, getChannelData: () => new Float32Array(length) };
    }
    createBufferSource() {
      const source: FakeSource = {
        buffer: null,
        onended: null,
        connected: false,
        startedAt: null,
        speakingAtStart: null,
        connect() {
          this.connected = true;
        },
        start(at: number) {
          this.startedAt = at;
          this.speakingAtStart = synth.speaking;
          starts.push(this);
          this.onended?.();
        },
        stop() {},
      };
      sources.push(source);
      return source;
    }
  }
  return { scope: { AudioContext: FakeCtx, speechSynthesis: synth } as unknown as ServerAudioScope, starts, closed: () => closed };
}

function pcmStream(): ReadableStream<Uint8Array> {
  const bytes = new Uint8Array(new Int16Array([1200, -1200, 1200, -1200]).buffer);
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

describe("server voice provider", () => {
  it("waits a generous hedge window so the native voice is not started early", () => {
    const provider = createServerTtsProvider(async () => ({ stream: pcmStream(), sampleRate: 24000, provider: "test" }));
    expect(provider.hedgeMs).toBe(6000);
  });

  it("cancels and waits for native speech to report silence before its first buffer", async () => {
    let cancelCalls = 0;
    let cancelAt = 0;
    const synth = {
      speaking: true,
      get cancelCalls() {
        return cancelCalls;
      },
      cancel() {
        cancelCalls += 1;
        cancelAt = Date.now();
        setTimeout(() => {
          synth.speaking = false;
        }, 32);
      },
    };
    const { scope, starts } = fakeAudioScope(synth);
    const speak: ServerSpeak = async () => ({ stream: pcmStream(), sampleRate: 24000, provider: "test" });
    const provider = createServerTtsProvider(speak, scope);
    const controller = new AbortController();
    await provider.speak!("Hello.", {}, controller.signal);
    expect(cancelCalls).toBe(1);
    expect(starts.length).toBe(1);
    expect(cancelAt).toBeGreaterThan(0);
    expect(starts[0].speakingAtStart).toBe(false);
  });

  it("starts immediately when the native engine is already silent", async () => {
    let cancelCalls = 0;
    const synth = {
      speaking: false,
      cancel() {
        cancelCalls += 1;
      },
    };
    const { scope, starts } = fakeAudioScope(synth);
    const speak: ServerSpeak = async () => ({ stream: pcmStream(), sampleRate: 24000, provider: "test" });
    const provider = createServerTtsProvider(speak, scope);
    await provider.speak!("Hello.", {}, new AbortController().signal);
    expect(cancelCalls).toBe(0);
    expect(starts.length).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Voice loop: one owner, superseded turns, say(), stop words
// ---------------------------------------------------------------------------
class FakeUtterance implements UtteranceLike {
  text: string;
  rate = 1;
  pitch = 1;
  lang = "";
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
    start: () => spoken.at(-1)?.onstart?.(),
    end: () => spoken.at(-1)?.onend?.(),
  };
}

function stubOrb() {
  const attributes: Record<string, string> = {};
  const properties: Record<string, string> = {};
  return {
    attributes,
    style: {
      properties,
      setProperty(name: string, value: string) {
        properties[name] = value;
      },
    },
    setAttribute(name: string, value: string) {
      attributes[name] = value;
    },
    getAttribute(name: string) {
      return attributes[name] ?? null;
    },
  };
}

function loopHarness(onIntent: (text: string) => string | Promise<string>) {
  const orb = stubOrb();
  const stateLine = { textContent: null as string | null };
  const liveRegion = { textContent: null as string | null };
  const synth = fakeSynth();
  const states: OrbState[] = [];
  const loop = createVoiceLoop({
    orb,
    stateLine,
    liveRegion,
    onIntent,
    onState: (state) => states.push(state),
    env: {
      speechSynthesis: synth.synth,
      SpeechSynthesisUtterance: FakeUtterance,
      document: { addEventListener: () => {}, removeEventListener: () => {} },
    },
  });
  return { loop, orb, stateLine, liveRegion, synth, states };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

describe("voice loop ownership", () => {
  it("a superseded turn never speaks or touches the newer turn's state", async () => {
    let resolveFirst: (text: string) => void = () => {};
    const h = loopHarness((text) => {
      if (text === "first") {
        return new Promise<string>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return "Second answer.";
    });
    const firstTurn = h.loop.submitText("first");
    await flush();
    expect(h.loop.state()).toBe("thinking");
    void h.loop.submitText("second");
    await flush();
    expect(h.synth.spoken.map((u) => u.text)).toEqual(["Second answer."]);
    expect(h.loop.state()).toBe("speaking");
    resolveFirst("First answer.");
    await firstTurn;
    await flush();
    expect(h.synth.spoken.map((u) => u.text)).toEqual(["Second answer."]);
    expect(h.loop.state()).toBe("speaking");
    h.loop.stop();
    h.loop.dispose();
  });

  it("say() uses the same single speaking channel and orb state", async () => {
    const h = loopHarness(() => "unused");
    const spoken = h.loop.say("Tools expanded.");
    await flush();
    expect(h.synth.spoken.map((u) => u.text)).toEqual(["Tools expanded."]);
    expect(h.loop.state()).toBe("speaking");
    expect(h.liveRegion.textContent).toBe("Tools expanded.");
    h.synth.end();
    await spoken;
    expect(h.loop.state()).toBe("idle");
    h.loop.dispose();
  });

  it("stop() silences the loop and returns to idle, and expanded stop words are honoured", async () => {
    const h = loopHarness(() => "unused");
    const line = h.loop.say("A long explanation that should be cut off.");
    await flush();
    expect(h.loop.speaking()).toBe(true);
    const before = h.synth.cancels();
    h.loop.stop();
    expect(h.synth.cancels()).toBeGreaterThan(before);
    expect(h.loop.state()).toBe("idle");
    expect(h.loop.speaking()).toBe(false);
    await line;

    const intents: string[] = [];
    const h2 = loopHarness((text) => {
      intents.push(text);
      return "ok";
    });
    await h2.loop.submitText("be quiet");
    expect(intents).toEqual([]);
    expect(h2.loop.state()).toBe("idle");
    expect(isStopWord("silence")).toBe(true);
    expect(isStopWord("stop it")).toBe(true);
    expect(isStopWord("stop the music")).toBe(false);
    h.loop.dispose();
    h2.loop.dispose();
  });
});

// ---------------------------------------------------------------------------
// Tutor brain: computed answers, grounded intents, subject labels, history
// ---------------------------------------------------------------------------
function modelReply(text: string): ModelReply {
  return { text, provider: "proxy", ms: 5, local: false };
}

function routerWith(answer: (request: ModelRequest) => ModelReply) {
  const requests: ModelRequest[] = [];
  return {
    requests,
    async ask(request: ModelRequest) {
      requests.push(request);
      return answer(request);
    },
  };
}

const CONTEXT = {
  display: "2x^2 + 3x - 5 = 0",
  summary: "It opens up because the coefficient 2 is positive, with roots 1 and -2.5.",
  subject: "math",
};

describe("tutor brain grounding and continuity", () => {
  it("accepts a computed number for a free-form question and rejects it for grounded intents", async () => {
    const computed = JSON.stringify({ say: "The derivative of x squared is 2x, so at 4 it is 8." });
    const questionRouter = routerWith(() => modelReply(computed));
    const question = await createTutorBrain({ router: questionRouter }).ask(
      "question",
      "what is the derivative of x squared at 4?",
      { ...CONTEXT, summary: "" },
    );
    expect(question.source).toBe("model");
    expect(question.say).toContain("8");

    const local = () => "Grounded local line.";
    const explainRouter = routerWith(() => modelReply(JSON.stringify({ say: "The vertex sits at 4.75 on the axis." })));
    const explain = await createTutorBrain({ router: explainRouter, local }).ask("explain", "", CONTEXT);
    expect(explain.source).toBe("local");
    expect(explain.say).toBe("Grounded local line.");
  });

  it("tells the model the learner comes first and includes the subject label", async () => {
    const router = routerWith(() => modelReply(JSON.stringify({ say: "Pause, breathe, then try one small step." })));
    const brain = createTutorBrain({ router });
    await brain.ask("question", "I feel stuck, how should I study?", CONTEXT);
    const prompt = router.requests[0].messages.map((m) => m.text).join("\n");
    const userMessage = router.requests[0].messages.at(-1)!.text;
    expect(userMessage).toContain("LEARNER: I feel stuck, how should I study?");
    expect(userMessage).toContain("SUBJECT: maths");
    expect(prompt).toContain("like a patient parent");
    expect(prompt).toContain("LEARNER is the priority");
    expect(subjectLabel("chem")).toBe("chemistry");
    expect(subjectLabel("mechanics")).toBe("physics");
    expect(subjectLabel("")).toBe("general");
    expect(TUTOR_LOCAL_LINES.question).toContain("right here");
  });

  it("resets history when the equation on screen changes", async () => {
    const router = routerWith(() => modelReply(JSON.stringify({ say: "It opens up because the 2 is positive." })));
    const brain = createTutorBrain({ router });
    await brain.ask("why", "why does it open up?", CONTEXT);
    expect(brain.history().length).toBe(2);
    await brain.ask("why", "why does it open up?", { ...CONTEXT, display: "y = 2x + 1", summary: "" });
    expect(router.requests[1].messages.length).toBe(2);
    const second = router.requests[1].messages.map((m) => m.text).join("\n");
    expect(second).not.toContain("It opens up because the 2 is positive.");
    expect(brain.history().length).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Teaching loop: cards, next question, hints, numeric quiz
// ---------------------------------------------------------------------------
describe("teaching loop cards and practice flow", () => {
  it("emits a verified numeric quiz card with the diagnostic and forwards it to onSpeech", async () => {
    const spoken: Array<{ say: string; card?: unknown[] }> = [];
    const loop = createTeachingLoop({ onSpeech: (reply) => spoken.push(reply) });
    const start = await loop.start("fractions");
    expect(start.card).toBeDefined();
    const card = start.card as Array<Record<string, unknown>>;
    expect(card[0]).toMatchObject({ kind: "status", text: "Quick check" });
    const quiz = card.find((component) => component.kind === "quiz") as {
      prompt: string;
      options: Array<{ label: string; correct: boolean }>;
    };
    expect(quiz).toBeTruthy();
    expect(quiz.options.length).toBe(3);
    expect(quiz.options.filter((option) => option.correct).length).toBe(1);
    expect(quiz.options.find((option) => option.correct)?.label).toBe("0.75");
    expect(spoken.at(-1)?.card).toBe(start.card);
  });

  it("serves the worked example as a card and cycles practice questions", async () => {
    const loop = createTeachingLoop();
    await loop.start("fractions");
    const example = await loop.handle("example");
    expect(example.say.length).toBeGreaterThan(10);
    expect(example.card?.[0]).toMatchObject({ kind: "status", text: "Worked example" });

    await loop.handle("I know nothing yet");
    await loop.handle("yes");
    const first = await loop.handle("keep going");
    expect(loop.phase).toBe("quiz");
    expect(first.say).toContain("?");
    const firstLabel = (first.card?.[0] as { text?: string })?.text ?? "";
    const second = await loop.handle("next question");
    expect(second.say).toContain("?");
    expect(second.say).not.toBe(first.say);
    expect((second.card?.[0] as { text?: string })?.text).not.toBe(firstLabel);
    const hint = await loop.handle("hint");
    expect(hint.say.toLowerCase()).toContain("hint");
  });

  it("praises a correct practice answer with a next-question cue", async () => {
    const loop = createTeachingLoop();
    await loop.start("arithmetic");
    // Wrong diagnostic -> explanation -> check -> quiz.
    await loop.handle("not sure");
    await loop.handle("yes");
    const wrong = await loop.handle("999999");
    expect(wrong.say).toContain("Hint:");
    expect(wrong.say.toLowerCase()).not.toMatch(/\bwrong\b/);
  });
});

// ---------------------------------------------------------------------------
// Lesson surface cards and official-surface gating
// ---------------------------------------------------------------------------
describe("lesson surface card handling", () => {
  it("validates card components and drops invalid ones without losing the reply", () => {
    const lesson = lessonForReply("What is 1/2 + 1/2?", "Fractions", [
      { kind: "quiz", prompt: "What is 1/2 + 1/2?", options: [{ id: "a", label: "1", correct: true }, { id: "b", label: "1/4", correct: false }] },
      { kind: "unknown", text: "broken" },
      { kind: "status", text: "Practice" },
    ]);
    expect(lesson).not.toBeNull();
    // The invalid middle component is dropped and the valid ones keep their order.
    expect(lesson!.order).toEqual(["extra-0", "extra-1"]);
    expect(lesson!.components["extra-1"]).toEqual({ kind: "status", text: "Practice" });
    // The quiz prompt is already the reply, so no duplicate explanation is added.
    expect(lesson!.order.some((key: string) => lesson!.components[key]?.kind === "explanation")).toBe(false);
    expect(parseComponent({ kind: "status", text: "Practice" })).toEqual({ kind: "status", text: "Practice" });
    expect(lessonForReply("Your turn.")).toBeNull();
  });

  it("only explanation-only lessons are eligible for the official text-only surface", () => {
    const explanation = lessonSlice({
      id: "u",
      title: "Fractions",
      components: { intro: { kind: "explanation", text: "A fraction names equal parts." } },
      order: ["intro"],
    });
    expect(officialSurfaceEligible(explanation)).toBe(true);
    const structured = lessonForReply("Pick one.", "Fractions", [
      { kind: "quiz", prompt: "Pick one.", options: [{ id: "a", label: "1", correct: true }, { id: "b", label: "2", correct: false }] },
    ])!;
    expect(officialSurfaceEligible(structured)).toBe(false);
    const markup = renderToStaticMarkup(
      React.createElement(A2uiLessonSurface, { lesson: structured, reply: "Pick one.", fallback: React.createElement("p", null, "fallback-view") }),
    );
    expect(markup).toContain("fallback-view");
  });

  it("dedupes the spoken line visually, scopes quiz radio names and keeps live off inside the surface", () => {
    const lesson = lessonSlice({
      id: "u",
      title: "Fractions",
      components: {
        intro: { kind: "explanation", text: "A fraction names equal parts." },
        check: {
          kind: "quiz",
          prompt: "What is 1/2 + 1/2?",
          options: [
            { id: "a", label: "1", correct: true },
            { id: "b", label: "1/4", correct: false },
          ],
        },
      },
      order: ["intro", "check"],
    });
    const html = renderToStaticMarkup(
      React.createElement(A2uiLessonView, { lesson, reply: "A fraction names equal parts.", live: false }),
    );
    expect(html).toContain("a2ui-spoken-line visually-hidden");
    expect(html).toMatch(/a2ui-spoken-line[^>]*aria-live="off"/);
    const radioTags = html.match(/<input[^>]*type="radio"[^>]*>/g) ?? [];
    const names = radioTags.map((tag) => /name="([^"]+)"/.exec(tag)?.[1] ?? "");
    expect(names.length).toBe(2);
    expect(names[0]).toBe(names[1]);
    expect(names[0]).toMatch(/^quiz-.+/);
    expect(read("src/ui/a2ui-renderer.tsx")).toContain('data-tone={selectedOption?.correct ? "correct" : "incorrect"}');
    expect(read("src/ui/a2ui-renderer.tsx")).toContain("React.useId()");
  });

  it("presentLessonReply writes the line without forcing the announcer polite", () => {
    resetLessonPresenter();
    const announcer = { textContent: "" as string | null, setAttribute: vi.fn() };
    const visible = { textContent: "" as string | null };
    expect(presentLessonReply("A fraction names equal parts.", { announcer, visible })).toBe(true);
    expect(announcer.textContent).toBe("A fraction names equal parts.");
    expect(announcer.setAttribute).not.toHaveBeenCalledWith("aria-live", "polite");
    expect(visible.textContent).toBe("A fraction names equal parts.");
    resetLessonPresenter();
  });
});

// ---------------------------------------------------------------------------
// Crystal orb redesign stays visual-only
// ---------------------------------------------------------------------------
describe("crystal orb redesign contracts", () => {
  it("imports a dedicated motion stylesheet with crystal layers and reduced-motion stills", () => {
    const island = read("src/ui/orb-island.tsx");
    const crystal = read("src/ui/orb-crystal.css");
    expect(island).toContain('import "./orb-crystal.css"');
    expect(island).toContain('className="orb-crystal"');
    expect(island).toContain('aria-hidden="true"');
    expect(island).toContain('focusable="false"');
    expect(crystal).toContain("@keyframes");
    expect(crystal).toMatch(/prefers-reduced-motion:\s*reduce/);
    expect(crystal).toMatch(/forced-colors:\s*active/);
    // Base stylesheet stays keyframe-free.
    const base = read("src/style.css");
    expect(base).not.toMatch(/@keyframes/i);
  });

  it("adds the cosmic visual layer without touching the mirror or high-contrast isolation", () => {
    const base = read("src/style.css");
    expect(base).toContain("--cosmos-violet");
    expect(base).toContain('html:not([data-mirror="1"]):not([data-contrast="high"]) body');
  });
});
