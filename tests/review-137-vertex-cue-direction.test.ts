/// <reference types="vite/client" />
/**
 * Pass 137: the Vertex cue button must name the turning point it actually has.
 *
 * `landmarkCue()` resolves the vertex from `coefficients.a`, so `]` stepping
 * already says "a maximum" on a downward parabola. The Vertex cue button called
 * `compileEarcon("minimum")` and announced "Rising minimum earcon" as literals,
 * so on `-x^2 + 5x + 6 = 0` it sounded a rising figure for a vertex that is the
 * curve's highest point — contradicting the coordinate table, the named-point
 * cue and the plotted shape.
 *
 * This boots the real `src/main.ts` against a stub surface built from the
 * shipped `index.html` ids, seeds the stored document with a downward parabola
 * and clicks the real button. Module-level evidence only: no browser, audio
 * device or screen reader is present, so audible output stays NOTRUN.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import html from "../index.html?raw";
import { buildQuadratic } from "../src/core/tree";
import { STORAGE_KEY } from "../src/ui/state";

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
const originalStorage = globalScope.localStorage;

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
    setTimeout: (handler: () => void, ms: number): number => setTimeout(handler, ms) as unknown as number,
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
};

let boots: Boot | null = null;

/** The authored fixture, optionally flipped so the parabola opens downward. */
function storedDocument(downward: boolean): string {
  const tree = buildQuadratic();
  if (downward) {
    const term = tree.nodes.lhsTerm;
    tree.nodes.lhsTerm = { ...term, value: "-1x" };
  }
  return JSON.stringify({ tree, cursorId: "lhsTerm", pack: "algebra" });
}

function stubStorage(seed: string | null): Storage {
  const map = new Map<string, string>();
  if (seed) map.set(STORAGE_KEY, seed);
  return {
    getItem: (key: string): string | null => map.get(key) ?? null,
    setItem: (key: string, value: string): void => {
      map.set(key, String(value));
    },
    removeItem: (key: string): void => {
      map.delete(key);
    },
    clear: (): void => map.clear(),
    key: (index: number): string | null => [...map.keys()][index] ?? null,
    get length(): number {
      return map.size;
    },
  } as Storage;
}

async function boot(downward = false): Promise<Boot> {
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
  globalScope.localStorage = stubStorage(storedDocument(downward));
  if (!globalScope.CSS) globalScope.CSS = { escape: (value: string): string => value };
  globalScope.Element = StubElement;
  globalScope.SpeechSynthesisUtterance = StubUtterance;
  globalScope.speechSynthesis = synth;
  created.length = 0;

  await import("../src/main");

  errorSpy.mockRestore();
  boots = { byId, keys, synth, errors };
  return boots;
}

function press(booted: Boot, key: string): void {
  const event: Record<string, unknown> = {
    key,
    target: null,
    defaultPrevented: false,
    isComposing: false,
    preventDefault(): void {
      event.defaultPrevented = true;
    },
  };
  for (const handler of booted.keys) handler(event);
}

function clickVertexCue(booted: Boot): StubElement {
  const button = booted.byId.get("vertex-cue-button") as StubElement;
  button.dispatch("click");
  return button;
}

function lastSpoken(booted: Boot): string {
  return booted.synth.spoken[booted.synth.spoken.length - 1]?.text ?? "";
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
  globalScope.localStorage = originalStorage;
  boots = null;
});

describe("review-137: the Vertex cue names the turning point it has", () => {
  it("sounds a falling maximum for an authored downward parabola", async () => {
    const b = await boot(true);
    clickVertexCue(b);

    await vi.waitFor(() => expect(b.synth.spoken.length).toBeGreaterThan(0));
    const spoken = lastSpoken(b).toLowerCase();
    expect(spoken).toContain("vertex cue");
    expect(spoken).toContain("falling maximum");
    expect(spoken).not.toContain("rising minimum");

    // The visible status line holds the same claim as the audio channel, so the
    // two channels cannot disagree about the shape.
    const status = (b.byId.get("status") as StubElement).textContent;
    expect(status).toContain("falling maximum");
    expect(status).not.toContain("rising minimum");
    expect(b.errors).toEqual([]);
  });

  it("still sounds a rising minimum for the default upward parabola", async () => {
    const b = await boot(false);
    clickVertexCue(b);

    await vi.waitFor(() => expect(b.synth.spoken.length).toBeGreaterThan(0));
    expect(lastSpoken(b).toLowerCase()).toContain("rising minimum");
    expect((b.byId.get("status") as StubElement).textContent).toContain("rising minimum");
    expect(b.errors).toEqual([]);
  });

  it("agrees with the named-point vertex cue on the same downward parabola", async () => {
    const b = await boot(true);
    // Landmark stepping already reads direction from the coefficients; the
    // button must not contradict it for the same curve.
    for (let step = 0; step < 4; step += 1) {
      press(b, "]");
      await vi.waitFor(() => expect(b.synth.spoken.length).toBeGreaterThan(step));
      if (lastSpoken(b).includes("Vertex")) break;
    }
    expect(lastSpoken(b)).toContain("a maximum");

    clickVertexCue(b);
    await vi.waitFor(() => expect(lastSpoken(b)).toContain("Vertex cue"));
    expect(lastSpoken(b).toLowerCase()).toContain("falling maximum");
    expect(b.errors).toEqual([]);
  });
});
