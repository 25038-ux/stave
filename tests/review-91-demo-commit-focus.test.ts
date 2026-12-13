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

  blur(): void {
    if (StubElement.focused === this) StubElement.focused = null;
  }

  get tagName(): string {
    return this.tag.toUpperCase();
  }

  scrollIntoView(): void {}

  select(): void {}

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
  // The surface stub keeps tags: the Escape exit is chosen from the focused
  // element's tag, so a `div` standing in for #value-input would test the wrong
  // router branch and hide the very defect this file pins.
  const tags: Record<string, string> = {
    "value-input": "input",
    "speech-speed": "input",
    "haptics-toggle": "input",
    "kind-select": "select",
    "pack-select": "select",
  };
  for (const match of html.matchAll(/id="([^"]+)"/g)) {
    const element = new StubElement(tags[match[1]] ?? "div", match[1]);
    if (match[1] === "value-input") element.setAttribute("type", "text");
    byId.set(match[1], element);
  }
  const documentElement = new StubElement("html");
  const keys: Array<(event: unknown) => void> = [];
  const doc: Record<string, unknown> = {
    readyState: "complete",
    hidden: false,
    title: "STAVE",
    documentElement,
    get activeElement(): StubElement | null {
      return StubElement.focused;
    },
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

/**
 * review-8 integration sweep: exercise the real shell's interaction paths, not
 * just boot. review-4 booted `src/main.ts` once; A18 ("zero console errors")
 * was still only a boot-time observation, and every imperative handler
 * (export, mirror, piecewise, settings, authoring, reset) was unchecked.
 *
 * Module-level evidence only: a stub document built from the shipped
 * `index.html` ids. No browser, screen reader, audio device or second window is
 * involved, so A18 stays PARTIAL and A9/A12/A20 stay NOTRUN.
 */

type Case = {
  name: string;
  run: (b: Boot) => void | Promise<void>;
};

function click(b: Boot, id: string): void {
  const node = b.byId.get(id);
  if (!node) throw new Error(`no stub element #${id}`);
  node.dispatch("click");
}

function inlineSpeechLine(b: Boot): string {
  return (b.byId.get("mirror-speech-line") as StubElement).textContent;
}

/**
 * review-91 demo readiness: "Commit value" with the pointer broke the 1:13 beat.
 *
 * DEMO.md says the beat is: N x3, set the numerator to 7, "Commit value keeps
 * focus in the value field", Escape returns to the equation, → reaches the
 * denominator, 2, and the graph reads "y = x² - 3.5x + 6". Measured in headless
 * Chromium against `dist/` before this change, the pointer route did not keep
 * focus in the field: a mouse press focuses the submit button, so the following
 * Escape hit the structural router and levelled the cursor up (numerator →
 * fraction) instead of leaving the field, and → never reached the denominator.
 *
 * review-67 pinned the reducer and the script text but always dispatched Enter
 * from the input, where the browser leaves focus where it was. These tests boot
 * the real shell and drive the pointer route: the click both focuses the button
 * (as a browser does) and submits the form, then Escape and → must still run the
 * documented beat. Module-level evidence only: no browser, screen reader or
 * second window is involved.
 */

function statusText(b: Boot): string {
  return (b.byId.get("status") as StubElement).textContent;
}

function pointerCommit(b: Boot, value: string): void {
  const form = b.byId.get("value-form") as StubElement;
  const input = b.byId.get("value-input") as StubElement;
  // The shipped button carries no id, so build the element the browser would
  // focus on mousedown and let the click submit the form from it.
  const button = new StubElement("button", "commit-value");
  button.type = "submit";
  button.addEventListener("click", () => {
    StubElement.focused = button;
    form.dispatch("submit", {
      preventDefault(): void {},
      target: button,
      submitter: button,
    });
  });
  input.value = value;
  button.dispatch("click");
}

function selectedNodeId(b: Boot): string {
  const expression = b.byId.get("expression") as StubElement;
  return expression.querySelectorAll("[data-selected='true']")[0]?.dataset.nodeId ?? "none";
}

describe("review-91 demo 1:13: a pointer commit leaves the caret in the value field", () => {
  it("focuses #value-input after the Commit button submits, not the button", async () => {
    const b = await boot();
    const expression = b.byId.get("expression") as StubElement;
    expression.focus();
    for (let i = 0; i < 3; i += 1) press(b, "n", { target: expression });
    expect(selectedNodeId(b)).toBe("num");

    pointerCommit(b, "7");

    // The field must own focus again, so Escape is a field exit and not a
    // structural shortcut (the measured failure).
    expect(StubElement.focused).toBe(b.byId.get("value-input"));
    expect(b.byId.get("value-input")?.value).toBe("7");
    expect(selectedNodeId(b)).toBe("num");
  });

  it("completes the narrated beat: Escape, →, 2, y = x² - 3.5x + 6", async () => {
    const b = await boot();
    const expression = b.byId.get("expression") as StubElement;
    expression.focus();
    for (let i = 0; i < 3; i += 1) press(b, "n", { target: expression });
    pointerCommit(b, "7");

    // Escape typed at whatever the field focus left active must return to the
    // equation without moving the cursor.
    press(b, "Escape", { target: (globalScope.document as Record<string, unknown>).activeElement });
    expect(selectedNodeId(b)).toBe("num");
    expect(statusText(b)).toContain("returned to the equation");
    expect(StubElement.focused).toBe(expression);

    // → now means the sibling denominator, and the second commit lands there.
    press(b, "ArrowRight", { target: expression });
    expect(selectedNodeId(b)).toBe("den");
    pointerCommit(b, "2");

    expect(selectedNodeId(b)).toBe("den");
    expect((b.byId.get("graph-expression") as StubElement).textContent).toBe("y = x² - 3.5x + 6");
  });

  it("keeps the Enter route unchanged: focus never leaves the field", async () => {
    const b = await boot();
    const expression = b.byId.get("expression") as StubElement;
    expression.focus();
    for (let i = 0; i < 3; i += 1) press(b, "n", { target: expression });
    const input = b.byId.get("value-input") as StubElement;
    input.focus();
    input.value = "7";
    (b.byId.get("value-form") as StubElement).dispatch("submit", {
      preventDefault(): void {},
      target: input,
    });
    expect(StubElement.focused).toBe(input);
    expect(selectedNodeId(b)).toBe("num");
  });
});
