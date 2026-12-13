/// <reference types="vite/client" />
// The shipped markup is read as text so the stub document exposes exactly the
// ids index.html provides; a lookup with no matching id then fails the boot
// honestly instead of being papered over.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import html from "../index.html?raw";
import { INSERTABLE_KINDS } from "../src/ui/view";
import { helpRows } from "../src/ui/describe";
import { MIRROR_CHANNEL } from "../src/ui/state";

/**
 * A18 at module level: the real `src/main.ts` shell must boot without throwing
 * and without emitting any console error or warning, and it must actually wire
 * the surface it claims to wire.
 *
 * There is no browser here and no DOM library (dependencies are fixed), so this
 * file installs a deliberately small stub document/window that implements only
 * the members `main.ts` and its transitive UI modules touch. Timers are stubbed
 * so the 800 ms mirror heartbeat can be driven deterministically.
 *
 * This is NOT a browser session: real console output, paint, layout, dialog
 * behaviour and speech synthesis remain NOTRUN in docs/STATUS.md. What it does
 * prove is that the integrated boot path executes and produces the expected
 * structure rather than throwing `STAVE: missing #id` or logging errors.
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
  max = "";
  min = "";
  step = "";
  id = "";
  readonly dataset: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  readonly style: Record<string, string> = {};
  private kids: StubChild[] = [];
  private listeners: Record<string, Array<(event: unknown) => void>> = {};

  constructor(tag: string, id = "") {
    this.tag = tag;
    this.id = id;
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

  removeEventListener(): void {
    // Not used by the shell; present so a future call cannot throw here.
  }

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
    // Focus is browser behaviour; recorded only through `focused` below.
    StubElement.focused = this;
  }

  static focused: StubElement | null = null;

  querySelectorAll(selector: string): StubElement[] {
    const all = this.descendants();
    if (selector === "[data-selected='true']") {
      return all.filter((element) => element.dataset.selected === "true");
    }
    return [];
  }

  querySelector(selector: string): StubElement | null {
    const nodeId = /^\[data-node-id="(.+)"\]$/.exec(selector);
    if (!nodeId) return null;
    return this.descendants().find((element) => element.dataset.nodeId === nodeId[1]) ?? null;
  }

  closest<T>(): T | null {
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

const globalScope = globalThis as unknown as Record<string, unknown>;
const originalDocument = globalScope.document;
const originalWindow = globalScope.window;
const originalCss = globalScope.CSS;

/** One element per id in the shipped markup, exactly as a browser would see. */
function stubDocument(): {
  doc: Record<string, unknown>;
  byId: Map<string, StubElement>;
  documentElement: StubElement;
} {
  const byId = new Map<string, StubElement>();
  for (const match of html.matchAll(/id="([^"]+)"/g)) {
    byId.set(match[1], new StubElement("div", match[1]));
  }
  const documentElement = new StubElement("html");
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
    querySelectorAll: (): StubElement[] => [],
    addEventListener: (): void => {},
  };
  return { doc, byId, documentElement };
}

function stubWindow(intervals: Array<{ handler: () => void; delay: number }>): Record<string, unknown> {
  const listeners: Record<string, Array<() => void>> = {};
  return {
    location: { search: "", href: "http://localhost:5173/" },
    setInterval: (handler: () => void, delay: number): number => {
      intervals.push({ handler, delay });
      return intervals.length;
    },
    clearInterval: (): void => {},
    setTimeout: (): number => 0,
    clearTimeout: (): void => {},
    addEventListener: (type: string, handler: () => void): void => {
      (listeners[type] ??= []).push(handler);
    },
    removeEventListener: (): void => {},
    open: (): null => null,
    dispatch: (type: string): void => {
      for (const handler of listeners[type] ?? []) handler();
    },
  };
}

type Boot = ReturnType<typeof stubDocument> & {
  intervals: Array<{ handler: () => void; delay: number }>;
  win: Record<string, unknown>;
  errors: unknown[][];
  warnings: unknown[][];
  logs: unknown[][];
};

let boots: Boot | null = null;

/** Boots a fresh copy of the real shell against the stub surface. */
async function boot(options: { search?: string } = {}): Promise<Boot> {
  vi.resetModules();
  const { doc, byId, documentElement } = stubDocument();
  const intervals: Array<{ handler: () => void; delay: number }> = [];
  const win = stubWindow(intervals);
  if (options.search !== undefined) (win.location as { search: string }).search = options.search;

  const errors: unknown[][] = [];
  const warnings: unknown[][] = [];
  const logs: unknown[][] = [];
  const errorSpy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    errors.push(args);
  });
  const warnSpy = vi.spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
    warnings.push(args);
  });
  const logSpy = vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
    logs.push(args);
  });

  globalScope.document = doc;
  globalScope.window = win;
  if (!globalScope.CSS) globalScope.CSS = { escape: (value: string): string => value };

  await import("../src/main");

  errorSpy.mockRestore();
  warnSpy.mockRestore();
  logSpy.mockRestore();

  boots = { doc, byId, documentElement, intervals, win, errors, warnings, logs };
  return boots;
}

beforeEach(() => {
  StubElement.focused = null;
});

afterEach(() => {
  // Let the shell unregister its mirror and timers the way a page unload does.
  const win = boots?.win as { dispatch?: (type: string) => void } | undefined;
  win?.dispatch?.("pagehide");
  globalScope.document = originalDocument;
  globalScope.window = originalWindow;
  globalScope.CSS = originalCss;
  boots = null;
});

describe("review-4 A18: student boot", () => {
  it("boots the real shell without throwing or logging", async () => {
    const { errors, warnings, logs } = await boot();
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    expect(logs).toEqual([]);
  });

  it("wires the structure editor, palette, table and status line", async () => {
    const { byId } = await boot();
    const expression = byId.get("expression") as StubElement;
    expect(expression.getAttribute("role")).toBe("group");
    expect(expression.getAttribute("aria-label")).toContain("Arrow keys");
    expect(expression.descendants().length).toBeGreaterThan(0);

    expect((byId.get("palette") as StubElement).descendants().length).toBeGreaterThan(0);
    expect((byId.get("kind-select") as StubElement).children.length).toBe(
      INSERTABLE_KINDS.length,
    );
    const helpCells = (byId.get("help-body") as StubElement)
      .descendants()
      .filter((element) => element.tag === "td");
    expect(helpCells.map((cell) => cell.textContent)).toEqual(
      helpRows().map((row) => row.action),
    );
    expect((byId.get("coordinate-body") as StubElement).descendants().length).toBeGreaterThan(0);
    expect((byId.get("status") as StubElement).textContent).toMatch(/Quadratic demo loaded/);
  });

  it("prints and names the digit of every palette slot that has one", async () => {
    // review-131: the 1-9 then 0 mapping was only a position rule in the hint,
    // so the shipped shell must now make it readable and hearable per button.
    const { byId } = await boot();
    const buttons = (byId.get("palette") as StubElement).children;
    expect(buttons.length).toBe(17); // algebra lexicon
    const digits = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];
    buttons.forEach((child, index) => {
      const button = child as StubElement;
      const badge = button.children
        .filter((node): node is StubElement => node instanceof StubElement)
        .find((node) => node.className === "palette-slot");
      const suffix = button.descendants().find(
        (node) => node.className === "visually-hidden" && /, shortcut/.test(node.textContent),
      );
      if (index < 10) {
        expect(badge?.textContent, `slot ${index + 1} badge`).toBe(digits[index]);
        expect(badge?.attributes["aria-hidden"]).toBe("true");
        expect(suffix?.textContent, `slot ${index + 1} name`).toBe(`, shortcut ${digits[index]}`);
      } else {
        expect(badge, `slot ${index + 1} must not claim a digit`).toBeUndefined();
        expect(suffix, `slot ${index + 1} must not announce a digit`).toBeUndefined();
      }
    });
    expect((byId.get("palette-hint") as StubElement).textContent).toContain("names its key");
  });

  it("names the quadrant or axis of the scrubbed point in the visible read-out", async () => {
    // review-16 / F003-1: the same boot path that ships in dist/ must put the
    // axis-relative location in the <output>, not only in derived unit data.
    const { byId } = await boot();
    const scrub = byId.get("scrub") as StubElement;
    const output = byId.get("scrub-output") as StubElement;
    expect(scrub.max).toBe("60");
    // The demo boots parked on the sample nearest the vertex, x = 2.5.
    expect(output.textContent).toContain("point 31 of 61");
    expect(output.textContent).toContain("x equals 2.5, y equals -0.25");
    expect(output.textContent).toContain("quadrant IV");

    scrub.value = "40";
    scrub.dispatch("input");
    // Sample 41 is x = 4, y = 2: right of the y-axis and above the x-axis.
    expect(output.textContent).toContain("x equals 4, y equals 2");
    expect(output.textContent).toContain("quadrant I");
  });

  it("gives the graph scrub the read-out sentence as its accessible value", async () => {
    // review-34: the visible <output> already carries "point 31 of 61 ...",
    // but the slider itself exposed only the raw 0-60 sample offset. A screen
    // reader user therefore heard "31, slider" with no coordinates and no
    // region, while a sighted user read the sentence beside it. The sentence
    // is now the slider's value text, kept in step by one shared string.
    const { byId } = await boot();
    const scrub = byId.get("scrub") as StubElement;
    const output = byId.get("scrub-output") as StubElement;
    expect(scrub.getAttribute("aria-valuetext")).toBe(output.textContent);
    expect(scrub.getAttribute("aria-valuetext")).toContain("point 31 of 61");
    expect(scrub.getAttribute("aria-valuetext")).toContain("x equals 2.5, y equals -0.25");
    expect(scrub.getAttribute("aria-valuetext")).toContain("quadrant IV");
    // <output for="scrub"> already associates the read-out with the slider, so
    // an extra aria-describedby would make the same sentence speak twice.
    expect(scrub.getAttribute("aria-describedby")).toBeNull();

    scrub.value = "40";
    scrub.dispatch("input");
    expect(scrub.getAttribute("aria-valuetext")).toBe(output.textContent);
    expect(scrub.getAttribute("aria-valuetext")).toContain("x equals 4, y equals 2");
    expect(scrub.getAttribute("aria-valuetext")).toContain("quadrant I");
  });

  it("keeps the scrub value text exact for named points and the empty graph", async () => {
    // The demo's named points are Left root (2, 0), Vertex (2.5, -0.25),
    // Right root (3, 0) and Y intercept (0, 6). Stepping to the first one must
    // name it and say it sits on the x-axis, not just give two numbers.
    const { byId } = await boot();
    const scrub = byId.get("scrub") as StubElement;
    (byId.get("named-next-button") as StubElement).dispatch("click");
    expect(scrub.getAttribute("aria-valuetext")).toMatch(/^named point 1 of 4/);
    expect(scrub.getAttribute("aria-valuetext")).toContain("Left root");
    expect(scrub.getAttribute("aria-valuetext")).toContain("x equals 2, y equals 0");
    expect(scrub.getAttribute("aria-valuetext")).toContain(
      "on the x-axis, right of the origin",
    );

    (byId.get("new-button") as StubElement).dispatch("click");
    expect((byId.get("scrub-output") as StubElement).textContent).toBe("no points yet");
    // No stale value text from the graph that was just replaced.
    expect(scrub.getAttribute("aria-valuetext")).toBe("no points yet");
    expect(scrub.max).toBe("0");
  });

  it("announces through exactly one live region and keeps reduced motion off by default", async () => {
    const { byId, documentElement } = await boot();
    expect((byId.get("announcer") as StubElement).getAttribute("aria-live")).toBe("off");
    expect((byId.get("status") as StubElement).getAttribute("aria-live")).toBe("off");
    expect(documentElement.dataset.reducedMotion).toBe("false");
  });

  it("registers one mirror heartbeat and publishes a schema-valid message from it", async () => {
    const { intervals } = await boot();
    const heartbeat = intervals.filter((entry) => entry.delay === 800);
    expect(heartbeat).toHaveLength(1);

    const received: unknown[] = [];
    const listener = new BroadcastChannel(MIRROR_CHANNEL);
    listener.addEventListener("message", (event: MessageEvent) => received.push(event.data));
    try {
      heartbeat[0].handler();
      await vi.waitFor(() => expect(received.length).toBeGreaterThan(0), { timeout: 1000 });
    } finally {
      listener.close();
    }
    const message = received[0] as { tree: { root: string; nodes: Record<string, unknown> } };
    expect(Object.keys(message.tree.nodes).length).toBeGreaterThan(0);
    expect(received[0]).not.toHaveProperty("url");
  });
});

describe("review-4 A18: instructor mirror boot", () => {
  it("boots the read-only mirror window without throwing or logging", async () => {
    const { errors, warnings, byId } = await boot({ search: "?mirror=1" });
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    const mirrorWindow = byId.get("mirror-window") as StubElement;
    expect(mirrorWindow.hidden).toBe(false);
    expect((byId.get("app") as StubElement).hidden ?? true).toBeFalsy();
  });
});
