/// <reference types="vite/client" />
// The shipped markup is read as text so the stub document exposes exactly the
// ids index.html provides; a missing id then fails the boot honestly.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import html from "../index.html?raw";
import { buildQuadratic, findNode, getDepth, getPath } from "../src/core/tree";
import { describeCursor } from "../src/ui/describe";

/**
 * A1 at integration level: the real keydown -> reduce -> Presenter path.
 *
 * docs/ENGINEERING-NOTES.md item 4 requires one owner per announcement channel
 * (browser speech OR a single live region, never both). docs/STATUS.md credited
 * A1 from core cursor data and routeAnnouncement alone; the integrated event
 * path was never executed. This file dispatches genuine keydown events at the
 * real `src/main.ts` shell, with a stub speech synthesiser recording every
 * utterance, and asserts the channel contract.
 *
 * No browser, DOM library or real speech synthesiser is present here. This is
 * NOT screen-reader evidence: NVDA/JAWS delivery stays NOTRUN.
 */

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
  documentElement: StubElement;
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
  return { doc, byId, documentElement, keys };
}

type Synth = { spoken: StubUtterance[]; cancels: number; speak(u: StubUtterance): void; cancel(): void };

function stubWindow(
  intervals: Array<{ handler: () => void; delay: number }>,
): Record<string, unknown> {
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

/** Boots a fresh copy of the real shell against the stub surface. */
async function boot(): Promise<Boot> {
  vi.resetModules();
  const { doc, byId, keys } = stubDocument();
  const intervals: Array<{ handler: () => void; delay: number }> = [];
  const synth: Synth = {
    spoken: [],
    cancels: 0,
    speak(u: StubUtterance): void {
      synth.spoken.push(u);
    },
    cancel(): void {
      synth.cancels += 1;
    },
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

  // The shell boots on import because the stub readyState is not "loading".
  await import("../src/main");

  errorSpy.mockRestore();
  boots = { byId, keys, synth, errors, intervals };
  return boots;
}

/** Dispatches one real keydown through the shell's document listener. */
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

/** The node the rendered surface currently marks as focused. */
function focusedNodeId(booted: Boot): string {
  const expression = booted.byId.get("expression") as StubElement;
  const selected = expression.querySelectorAll("[data-selected='true']");
  expect(selected).toHaveLength(1);
  return selected[0].dataset.nodeId;
}

/** Expected announcement text for a node id, in the standard register. */
function expectedFor(nodeId: string): string {
  const tree = buildQuadratic();
  const cursor = { nodeId, depth: getDepth(tree, nodeId), path: getPath(tree, nodeId) };
  expect(findNode(tree, nodeId)).toBeDefined();
  return describeCursor(tree, cursor, "standard");
}

/** Picks one announcement-mode radio, the way a user would. */
function selectMode(booted: Boot, mode: string): StubElement {
  const host = booted.byId.get("speech-modes") as StubElement;
  const input = host.descendants().find((el) => el.tag === "input" && el.value === mode);
  expect(input).toBeDefined();
  input!.checked = true;
  input!.dispatch("change");
  return input!;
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

describe("review-5 A1: one announcement per structural move", () => {
  it("speaks exactly once for one move, in the standard register", async () => {
    const b = await boot();
    press(b, "ArrowDown");
    await vi.waitFor(() => expect(b.synth.spoken.length).toBe(1));

    const utterance = b.synth.spoken[0];
    expect(utterance.rate).toBe(0.95);
    expect(utterance.pitch).toBeGreaterThanOrEqual(0);
    expect(utterance.pitch).toBeLessThanOrEqual(2);
    expect(utterance.text).toContain("depth 1");
    expect(utterance.text).toBe(expectedFor(focusedNodeId(b)));
    expect(b.errors).toEqual([]);
  });

  it("coalesces rapid moves and always announces the final focused node", async () => {
    const b = await boot();
    const keys = ["ArrowDown", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight"];
    for (const key of keys) press(b, key);

    await vi.waitFor(
      () => {
        const last = b.synth.spoken[b.synth.spoken.length - 1];
        expect(last).toBeDefined();
        // The final node is announced; an edge press may append its note.
        expect(last.text.startsWith(expectedFor(focusedNodeId(b)))).toBe(true);
      },
      { timeout: 2000 },
    );
    // Coalescing is allowed; amplification is not.
    expect(b.synth.spoken.length).toBeLessThanOrEqual(keys.length);
    for (const utterance of b.synth.spoken) {
      expect(utterance.pitch).toBeLessThanOrEqual(2);
    }
    expect(b.errors).toEqual([]);
  });

  it("hands the announcement to the single live region in screen-reader mode", async () => {
    const b = await boot();
    selectMode(b, "screen-reader");

    const announcer = b.byId.get("announcer") as StubElement;
    const status = b.byId.get("status") as StubElement;
    expect(announcer.getAttribute("aria-live")).toBe("polite");
    expect(status.getAttribute("aria-live")).toBe("off");

    const spokenBefore = b.synth.spoken.length;
    press(b, "ArrowDown");
    await vi.waitFor(() => expect(announcer.textContent).not.toBe(""));

    // One owner: the instrument voice stays silent while the live region speaks.
    expect(b.synth.spoken.length).toBe(spokenBefore);
    expect(announcer.textContent).toBe(expectedFor(focusedNodeId(b)));

    const liveRegions = ["announcer", "status", "validation", "export-status"]
      .map((id) => b.byId.get(id) as StubElement)
      .filter((element) => (element.getAttribute("aria-live") ?? "off") !== "off");
    expect(liveRegions).toHaveLength(1);
    expect(b.errors).toEqual([]);
  });

  it("stays silent when the user chooses the off mode", async () => {
    const b = await boot();
    selectMode(b, "off");
    press(b, "ArrowDown");
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(b.synth.spoken).toEqual([]);
    expect((b.byId.get("announcer") as StubElement).textContent).toBe("");
  });

  it("repeats the current node on R without speaking a stale one", async () => {
    const b = await boot();
    press(b, "ArrowDown");
    await vi.waitFor(() => expect(b.synth.spoken.length).toBe(1));

    press(b, "r");
    await vi.waitFor(() => expect(b.synth.spoken.length).toBe(2));
    expect(b.synth.spoken[1].text).toBe(b.synth.spoken[0].text);
    expect(b.synth.spoken[1].text).toBe(expectedFor(focusedNodeId(b)));
  });
});
