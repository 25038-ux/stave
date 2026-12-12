/// <reference types="vite/client" />
// The shipped markup is read as text so the stub document exposes exactly the
// ids index.html provides; a missing id then fails the boot honestly.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import html from "../index.html?raw";
import { buildQuadratic, findNode, getDepth, getPath } from "../src/core/tree";
import { describeCursor } from "../src/ui/describe";
import { hapticForNode } from "../src/core/haptic";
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

/**
 * A14 fidelity: the instructor mirror's "Haptic class" field must describe the
 * node the student is on now, not the last cue that ever fired. Review-3
 * recorded the sticky-field defect; BUILD-SPEC-v1 section 10 says the mirror
 * shows the live tree, the current speech line and the haptic class.
 *
 * Module-level evidence against the real shell and shipped markup. NOT browser
 * or screen-reader evidence; no latency is measured here.
 */
const NO_CUE = "no structural cue";

function hapticLabel(booted: Boot): string {
  return (booted.byId.get("mirror-haptic") as StubElement).textContent;
}

/** True when the tree node's kind carries a structural haptic class. */
function hasCue(nodeId: string): boolean {
  const node = findNode(buildQuadratic(), nodeId);
  expect(node, `node ${nodeId} must exist in the demo document`).toBeDefined();
  return hapticForNode(node!.kind) !== null;
}

describe("review-6 A14: mirror haptic class tracks the current node", () => {
  it("starts with no structural cue and names a cue once one fires", async () => {
    const b = await boot();
    expect(focusedNodeId(b)).toBe("quad");
    expect(hapticLabel(b)).toBe(NO_CUE);

    press(b, "ArrowDown");
    press(b, "ArrowDown");
    expect(focusedNodeId(b)).toBe("lhsTerm");
    press(b, "ArrowDown");
    expect(focusedNodeId(b)).toBe("sup2");
    expect(hasCue("sup2")).toBe(true);
    expect(hapticLabel(b)).not.toBe(NO_CUE);
  });

  it("clears the cue when the student moves back to a node with no structural cue", async () => {
    const b = await boot();
    press(b, "ArrowDown");
    press(b, "ArrowDown");
    press(b, "ArrowDown");
    expect(hapticLabel(b)).not.toBe(NO_CUE);

    press(b, "ArrowUp");
    expect(focusedNodeId(b)).toBe("lhsTerm");
    expect(hasCue("lhsTerm")).toBe(false);
    expect(hapticLabel(b)).toBe(NO_CUE);

    press(b, "ArrowRight");
    expect(focusedNodeId(b)).toBe("minus");
    expect(hapticLabel(b)).toBe(NO_CUE);
  });

  it("keeps the field correct at every step of a walk through the demo", async () => {
    const b = await boot();
    const walk = [
      "ArrowDown", "ArrowDown", "ArrowDown", "ArrowUp", "ArrowRight",
      "ArrowRight", "ArrowDown", "ArrowUp", "ArrowRight", "ArrowRight",
    ];
    const seen: string[] = [];
    const check = (label: string) => (id: string) => {
      expect(label === NO_CUE, `cue presence for ${id}`).toBe(!hasCue(id));
    };
    check(hapticLabel(b))(focusedNodeId(b));
    for (const key of walk) {
      press(b, key);
      const id = focusedNodeId(b);
      seen.push(id);
      check(hapticLabel(b))(id);
    }
    expect(seen.some((id) => hasCue(id))).toBe(true);
    expect(b.errors).toEqual([]);
  });

  it("shows a structural cue when the student reaches the fraction", async () => {
    const b = await boot();
    for (const key of ["ArrowDown", "ArrowDown", "ArrowRight", "ArrowRight"]) press(b, key);
    expect(focusedNodeId(b)).toBe("x");
    press(b, "ArrowDown");
    expect(focusedNodeId(b)).toBe("frac");
    expect(hasCue("frac")).toBe(true);
    expect(hapticLabel(b)).not.toBe(NO_CUE);
  });
});
