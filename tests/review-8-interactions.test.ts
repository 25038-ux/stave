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

function statusText(b: Boot): string {
  return (b.byId.get("status") as StubElement).textContent;
}

describe("review-8 A18/A14: interaction paths stay clean and consistent", () => {
  const cases: Case[] = [
    {
      name: "structural keys and product shortcuts",
      run: (b) => {
        for (const key of ["ArrowDown", "ArrowRight", "ArrowLeft", "ArrowUp", "Enter", "Escape", "r"]) {
          press(b, key);
        }
        for (const key of ["s", "t", "p", "r"]) press(b, key);
      },
    },
    {
      name: "inserting every insertable kind",
      run: (b) => {
        const select = b.byId.get("kind-select") as StubElement;
        for (const kind of [
          "Term", "Op", "Group", "Frac", "Sup", "Sub", "Root", "Func",
          "Delim", "Unit", "Vector", "Greek", "Charge", "Arrow", "State", "Row",
        ]) {
          select.value = kind;
          click(b, "insert-button");
        }
      },
    },
    {
      name: "value entry and removal",
      run: (b) => {
        const input = b.byId.get("value-input") as StubElement;
        input.value = "7";
        (b.byId.get("value-form") as StubElement).dispatch("submit", {
          preventDefault(): void {},
          target: input,
        });
        input.value = "kg";
        (b.byId.get("value-form") as StubElement).dispatch("submit", {
          preventDefault(): void {},
          target: input,
        });
        click(b, "remove-button");
      },
    },
    {
      name: "three exporters and the copy fallback",
      run: async (b) => {
        for (const id of ["export-mathml-button", "export-latex-button", "export-alt-button"]) {
          click(b, id);
          const output = (b.byId.get("export-output") as StubElement).value;
          expect(output.length).toBeGreaterThan(0);
        }
        click(b, "export-copy-button");
      },
    },
    {
      name: "pack switching across all three packs",
      run: (b) => {
        const select = b.byId.get("pack-select") as StubElement;
        for (const pack of ["chem", "mech", "algebra"]) {
          select.value = pack;
          select.dispatch("change");
          click(b, "export-mathml-button");
        }
      },
    },
    {
      name: "piecewise fallback on and off, plus scrubbing",
      run: (b) => {
        click(b, "piecewise-button");
        press(b, "s");
        const scrub = b.byId.get("scrub") as StubElement;
        scrub.value = "3";
        scrub.dispatch("input");
        scrub.dispatch("change");
        click(b, "piecewise-button");
      },
    },
    {
      name: "settings radios, haptics and reduced motion",
      run: (b) => {
        const modes = created.filter(
          (element) => element.tag === "input" && element.name === "speech-mode",
        );
        expect(modes.length).toBe(3);
        for (const mode of modes) {
          mode.checked = true;
          mode.dispatch("change");
        }
        const registers = created.filter(
          (element) => element.tag === "input" && element.name === "register",
        );
        expect(registers.length).toBe(3);
        for (const register of registers) {
          register.checked = true;
          register.dispatch("change");
        }
        const haptics = b.byId.get("haptics-toggle") as StubElement;
        haptics.checked = false;
        haptics.dispatch("change", { target: haptics });
        const motion = b.byId.get("reduced-motion-toggle") as StubElement;
        motion.checked = true;
        motion.dispatch("change", { target: motion });
      },
    },
    {
      name: "help dialog open and close",
      run: (b) => {
        click(b, "help-open");
        expect((b.byId.get("help-dialog") as StubElement).open).toBe(true);
        press(b, "Escape");
        expect((b.byId.get("help-dialog") as StubElement).open).toBe(false);
      },
    },
    {
      name: "blocked mirror window falls back to the inline preview",
      run: (b) => {
        click(b, "mirror-open");
        const panel = b.byId.get("mirror-panel") as StubElement;
        expect(panel.hidden).toBe(false);
        expect((b.byId.get("mirror-show") as StubElement).attributes["aria-expanded"]).toBe("true");
        click(b, "mirror-show");
        expect(panel.hidden).toBe(true);
      },
    },
    {
      name: "validation summary and reset",
      run: (b) => {
        click(b, "validation-speak");
        click(b, "reset-button");
        expect((b.byId.get("mirror-nodes") as StubElement).textContent).toContain("13 nodes");
      },
    },
  ];

  for (const testCase of cases) {
    it(`runs "${testCase.name}" without a console error or a stale mirror line`, async () => {
      const b = await boot();
      await testCase.run(b);
      expect(b.errors).toEqual([]);
      // The shell always leaves a current speech line for the mirror (A14); the
      // exact line-to-utterance pairing is asserted in review-7 with awaits.
      expect(inlineSpeechLine(b)).not.toBe("No announcement yet.");
    });
  }

  it("keeps the heartbeat publishing the current state without throwing", async () => {
    const b = await boot();
    press(b, "ArrowDown");
    const heartbeat = b.intervals.find((entry) => entry.delay === 800);
    expect(heartbeat).toBeDefined();
    heartbeat!.handler();
    heartbeat!.handler();
    expect(b.errors).toEqual([]);
    expect(statusText(b).length).toBeGreaterThan(0);
  });
});

/**
 * review-17: Tab is consumed inside `#expression` to walk nodes. Before the
 * edge-exit guard, 25 consecutive Tab presses from the skip link never left
 * the surface in headless Chromium, so keyboard focus could not be moved away
 * (WCAG 2.1.2). axe-core cannot flag this. These cases dispatch real keydown
 * events through src/main.ts and check the key is released to the browser only
 * at the traversal edges.
 */
describe("review-17: Tab leaves the equation surface at the traversal edges", () => {
  function editorTarget(): StubElement {
    const element = new StubElement("div", "editor-copy");
    // Only `#expression` matches, so the button/field guard stays inert.
    element.closest = ((selector: string) => (selector === "#expression" ? element : null)) as never;
    return element;
  }

  function dispatch(b: Boot, key: string, shiftKey = false): { prevented: boolean } {
    const event: Record<string, unknown> = {
      key,
      shiftKey,
      target: editorTarget(),
      defaultPrevented: false,
      isComposing: false,
      preventDefault(): void {
        event.defaultPrevented = true;
      },
    };
    for (const handler of b.keys) handler(event);
    return { prevented: event.defaultPrevented === true };
  }

  it("takes Tab inside the tree but releases it on the last node", async () => {
    const b = await boot();
    // 13-node quadratic: 12 in-surface steps reach "zero", the last node.
    for (let i = 0; i < 12; i += 1) {
      expect(dispatch(b, "Tab").prevented).toBe(true);
    }
    const before = statusText(b);
    const release = dispatch(b, "Tab");
    expect(release.prevented).toBe(false);
    // The cursor does not move on a released Tab; the browser owns the focus move.
    expect(statusText(b)).toContain("forwards");
    expect(statusText(b)).not.toBe(before);
    expect(b.errors).toEqual([]);
  });

  it("releases Shift+Tab on the first node, backwards", async () => {
    const b = await boot();
    // Real browsers report Shift+Tab as key "Tab" plus shiftKey.
    const release = dispatch(b, "Tab", true);
    expect(release.prevented).toBe(false);
    expect(statusText(b)).toContain("backwards");
    expect(b.errors).toEqual([]);
  });

  it("still swallows Tab in the middle of the document", async () => {
    const b = await boot();
    expect(dispatch(b, "Tab").prevented).toBe(true);
    expect(dispatch(b, "Tab", true).prevented).toBe(true);
    expect(b.errors).toEqual([]);
  });
});
