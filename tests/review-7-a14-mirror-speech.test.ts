/// <reference types="vite/client" />
/**
 * A14 fidelity: the instructor mirror must show the *current* speech line.
 *
 * BUILD-SPEC-v1 §10 requires the mirror to show "the current speech line as
 * text". `docs/STATUS.md` credited A14 from publish/heartbeat mechanics, and
 * review-6 fixed the sticky haptic class. The speech line had the same defect
 * class: `state.speechLine` is only written by tree transitions, so speech
 * produced outside a transition (S exact coordinates, vertex cue, coordinate
 * table, piecewise fallback) is spoken while the mirror keeps showing the last
 * structural announcement.
 *
 * This boots the real `src/main.ts` shell against a stub surface built from the
 * shipped `index.html` ids and dispatches genuine keydown/click events. It is
 * module-level evidence only: no browser, screen reader or second window is
 * present, so real cross-window mirror rendering stays NOTRUN.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import html from "../index.html?raw";
import { MIRROR_CHANNEL } from "../src/ui/state";

class StubText {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}

type StubChild = StubElement | StubText;

class StubElement {
  readonly tag: string;
  id = "";
  className = "";
  tabIndex = 0;
  hidden = false;
  title = "";
  type = "";
  name = "";
  scope = "";
  htmlFor = "";
  value = "";
  checked = false;
  disabled = false;
  open = false;
  max = "";
  min = "";
  step = "";
  readonly dataset: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  readonly style: Record<string, string> = {};
  private kids: StubChild[] = [];
  private listeners: Record<string, Array<(event: unknown) => void>> = {};

  constructor(tag: string, id = "") {
    this.tag = tag;
    this.id = id;
    created.push(this);
  }

  readonly classList = {
    add: (token: string): void => {
      const parts = this.className ? this.className.split(" ") : [];
      if (!parts.includes(token)) parts.push(token);
      this.className = parts.join(" ");
    },
    remove: (token: string): void => {
      this.className = this.className
        .split(" ")
        .filter((part) => part && part !== token)
        .join(" ");
    },
    contains: (token: string): boolean => this.className.split(" ").includes(token),
  };

  setAttribute(name: string, value: string): void {
    this.attributes[name] = String(value);
  }

  removeAttribute(name: string): void {
    delete this.attributes[name];
  }

  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null;
  }

  addEventListener(type: string, handler: (event: unknown) => void): void {
    (this.listeners[type] ??= []).push(handler);
  }

  removeEventListener(): void {}

  dispatch(type: string, event: unknown = {}): void {
    for (const handler of this.listeners[type] ?? []) handler(event);
  }

  append(...nodes: StubChild[]): void {
    this.kids.push(...nodes);
  }

  prepend(...nodes: StubChild[]): void {
    this.kids.unshift(...nodes);
  }

  replaceChildren(...nodes: StubChild[]): void {
    this.kids = [...nodes];
  }

  remove(): void {
    this.kids = [];
  }

  focus(): void {
    StubElement.focused = this;
  }

  scrollIntoView(): void {}

  close(): void {
    this.open = false;
  }

  showModal(): void {
    this.open = true;
  }

  static focused: StubElement | null = null;

  querySelectorAll(selector: string): StubElement[] {
    if (selector === "[data-selected='true']") {
      return this.descendants().filter((element) => element.dataset.selected === "true");
    }
    return [];
  }

  querySelector(selector: string): StubElement | null {
    const nodeId = /^\[data-node-id="(.+)"\]$/.exec(selector);
    if (!nodeId) return null;
    return this.descendants().find((element) => element.dataset.nodeId === nodeId[1]) ?? null;
  }

  closest(): null {
    return null;
  }

  get children(): StubChild[] {
    return this.kids;
  }

  get childNodes(): StubChild[] {
    return this.kids;
  }

  get firstChild(): StubChild | null {
    return this.kids[0] ?? null;
  }

  set textContent(value: string) {
    this.kids = value ? [new StubText(String(value))] : [];
  }

  get textContent(): string {
    return this.text();
  }

  set innerHTML(value: string) {
    this.kids = value ? [new StubText(String(value))] : [];
  }

  text(): string {
    return this.kids.map((kid) => (kid instanceof StubElement ? kid.text() : kid.text)).join("");
  }

  descendants(): StubElement[] {
    const out: StubElement[] = [];
    for (const kid of this.kids) {
      if (kid instanceof StubElement) out.push(kid, ...kid.descendants());
    }
    return out;
  }
}

/** Every element ever created, so named-radio lookups behave like a browser. */
const created: StubElement[] = [];

class StubUtterance {
  text: string;
  rate = 1;
  pitch = 1;
  constructor(text: string) {
    this.text = text;
  }
}

const globalScope = globalThis as unknown as Record<string, unknown>;
const originalDocument = globalScope.document;
const originalWindow = globalScope.window;
const originalCss = globalScope.CSS;
const originalElement = globalScope.Element;
const originalSynth = globalScope.speechSynthesis;
const originalCtor = globalScope.SpeechSynthesisUtterance;

function stubDocument(): {
  doc: Record<string, unknown>;
  byId: Map<string, StubElement>;
  keys: Array<(event: unknown) => void>;
} {
  const byId = new Map<string, StubElement>();
  for (const match of html.matchAll(/id="([^"]+)"/g)) {
    byId.set(match[1], new StubElement("div", match[1]));
  }
  const documentElement = new StubElement("html");
  const keys: Array<(event: unknown) => void> = [];
  const doc: Record<string, unknown> = {
    readyState: "complete",
    hidden: false,
    title: "STAVE",
    documentElement,
    activeElement: null,
    getElementById: (id: string): StubElement | null => byId.get(id) ?? null,
    createElement: (tag: string): StubElement => new StubElement(tag),
    createElementNS: (_ns: string, tag: string): StubElement => new StubElement(tag),
    createTextNode: (text: string): StubText => new StubText(text),
    querySelector: (): StubElement | null => null,
    querySelectorAll: (selector: string): StubElement[] => {
      const named = /^input\[name="(.+)"\]$/.exec(selector);
      if (!named) return [];
      return created.filter((element) => element.tag === "input" && element.name === named[1]);
    },
    addEventListener: (type: string, handler: (event: unknown) => void): void => {
      if (type === "keydown") keys.push(handler);
    },
  };
  return { doc, byId, keys };
}

type Synth = { spoken: StubUtterance[]; speak(u: StubUtterance): void; cancel(): void };

function stubWindow(intervals: Array<{ handler: () => void; delay: number }>): Record<string, unknown> {
  return {
    location: { search: "", href: "http://localhost:5173/" },
    setInterval: (handler: () => void, delay: number): number => {
      intervals.push({ handler, delay });
      return intervals.length;
    },
    clearInterval: (): void => {},
    setTimeout: (handler: () => void, ms: number): number =>
      setTimeout(handler, ms) as unknown as number,
    clearTimeout: (id: number): void => clearTimeout(id as unknown as ReturnType<typeof setTimeout>),
    addEventListener: (): void => {},
    removeEventListener: (): void => {},
    open: (): null => null,
  };
}

type Boot = {
  byId: Map<string, StubElement>;
  keys: Array<(event: unknown) => void>;
  synth: Synth;
  errors: unknown[][];
  intervals: Array<{ handler: () => void; delay: number }>;
};

let boots: Boot | null = null;

async function boot(): Promise<Boot> {
  vi.resetModules();
  const { doc, byId, keys } = stubDocument();
  const intervals: Array<{ handler: () => void; delay: number }> = [];
  const synth: Synth = {
    spoken: [],
    speak(u: StubUtterance): void {
      synth.spoken.push(u);
    },
    cancel(): void {},
  };
  const errors: unknown[][] = [];
  const errorSpy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    errors.push(args);
  });

  globalScope.document = doc;
  globalScope.window = stubWindow(intervals);
  if (!globalScope.CSS) globalScope.CSS = { escape: (value: string): string => value };
  globalScope.Element = StubElement;
  globalScope.SpeechSynthesisUtterance = StubUtterance;
  globalScope.speechSynthesis = synth;
  created.length = 0;

  await import("../src/main");

  errorSpy.mockRestore();
  boots = { byId, keys, synth, errors, intervals };
  return boots;
}

function press(booted: Boot, key: string, extra: Record<string, unknown> = {}): void {
  const event: Record<string, unknown> = {
    key,
    target: null,
    defaultPrevented: false,
    isComposing: false,
    preventDefault(): void {
      event.defaultPrevented = true;
    },
    ...extra,
  };
  for (const handler of booted.keys) handler(event);
}

function mirrorSpeechLine(booted: Boot): string {
  return (booted.byId.get("mirror-speech-line") as StubElement).textContent;
}

beforeEach(() => {
  StubElement.focused = null;
});

afterEach(() => {
  globalScope.document = originalDocument;
  globalScope.window = originalWindow;
  globalScope.CSS = originalCss;
  globalScope.Element = originalElement;
  globalScope.speechSynthesis = originalSynth;
  globalScope.SpeechSynthesisUtterance = originalCtor;
  boots = null;
});

describe("review-7 A14: the mirror shows the current speech line", () => {
  it("matches the structural announcement after a cursor move", async () => {
    const b = await boot();
    press(b, "ArrowDown");
    await vi.waitFor(() => expect(b.synth.spoken.length).toBeGreaterThan(0));
    expect(mirrorSpeechLine(b)).toBe(b.synth.spoken[b.synth.spoken.length - 1].text);
    expect(b.errors).toEqual([]);
  });

  it("matches the exact-coordinate line spoken by S", async () => {
    const b = await boot();
    press(b, "s");
    await vi.waitFor(() => expect(b.synth.spoken.length).toBeGreaterThan(0));
    const spoken = b.synth.spoken[b.synth.spoken.length - 1].text;
    expect(spoken).toContain("Selected graph point");
    expect(mirrorSpeechLine(b)).toBe(spoken);
    expect(b.errors).toEqual([]);
  });

  it("matches the vertex-cue line spoken by the Vertex cue button", async () => {
    const b = await boot();
    const button = b.byId.get("vertex-cue-button") as StubElement;
    button.dispatch("click");
    await vi.waitFor(() => expect(b.synth.spoken.length).toBeGreaterThan(0));
    const spoken = b.synth.spoken[b.synth.spoken.length - 1].text;
    expect(spoken).toContain("Vertex cue");
    expect(mirrorSpeechLine(b)).toBe(spoken);
    expect(b.errors).toEqual([]);
  });

  it("matches the coordinate-table line spoken by T", async () => {
    const b = await boot();
    press(b, "t");
    await vi.waitFor(() => expect(b.synth.spoken.length).toBeGreaterThan(0));
    const spoken = b.synth.spoken[b.synth.spoken.length - 1].text;
    expect(spoken).toContain("coordinate table");
    expect(mirrorSpeechLine(b)).toBe(spoken);
    expect(b.errors).toEqual([]);
  });

  it("publishes the current speech line on the local mirror channel", async () => {
    const received: Array<{ speechLine?: string }> = [];
    const listener = new BroadcastChannel(MIRROR_CHANNEL);
    listener.addEventListener("message", (event: MessageEvent) => {
      received.push(event.data as { speechLine?: string });
    });
    try {
      const b = await boot();
      press(b, "s");
      await vi.waitFor(() => expect(b.synth.spoken.length).toBeGreaterThan(0));
      const spoken = b.synth.spoken[b.synth.spoken.length - 1].text;

      // The shell publishes on state change and on the 800 ms heartbeat; drive
      // the captured heartbeat so the assertion does not depend on wall-clock.
      const heartbeat = b.intervals.find((entry) => entry.delay === 800);
      expect(heartbeat).toBeDefined();
      heartbeat!.handler();

      await vi.waitFor(() => expect(received.length).toBeGreaterThan(0), { timeout: 1000 });
      expect(received[received.length - 1].speechLine).toBe(spoken);
      expect(b.errors).toEqual([]);
    } finally {
      listener.close();
    }
  });
});
