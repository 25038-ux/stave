/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import html from "../index.html?raw";
import { createAppState } from "../src/ui/app";
import { MIRROR_HEARTBEAT_MS, MIRROR_LIVE_TEXT, MIRROR_STALE_MS, mirrorStaleText } from "../src/ui/mirror";
import { MIRROR_CHANNEL, createMirrorMessage } from "../src/ui/state";
import type { MirrorMessage } from "../src/ui/state";

/**
 * review-133: the mirror's "Live" claim must expire, announce once, and re-arm.
 *
 * Measured in Chromium this pass (two real windows, built `dist/`): first
 * snapshot after a delayed join 61-63 ms, 8-14 ms per key over 10 structural
 * moves, 48 ms after a reset, 114 ms when the mirror is opened first, and 0
 * field divergences after 16 mixed actions (arrows, Backspace, undo/redo,
 * palette insert, pack switch, example loads, register change, new document,
 * reset, Shift+Enter, Home).
 *
 * That is arrival evidence, and `tests/review-3`/`review-21`/`review-37` already
 * cover publish, join and the liveness clock at module level. What had no
 * coverage is the status machine inside the booted mirror window: `#mirror-wait`
 * may say "Live" only while messages arrive, the stale sentence is announced
 * once per silence rather than on every 800 ms watchdog tick, and a later
 * snapshot must put the guard back before the *next* silence. Without that
 * re-arm the second disconnect after a reconnect is silent — precisely the
 * "missing announcement" this pass was asked to look for.
 *
 * This is a stub-document boot, not a browser: real screen-reader delivery of
 * these two sentences remains NOTRUN.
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
  id = "";
  readonly dataset: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  /** Assignments to `textContent`: a live region re-announces on each one. */
  textWrites = 0;
  private kids: StubChild[] = [];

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

  addEventListener(): void {
    // The mirror window binds listeners on `window`, not on elements.
  }

  removeEventListener(): void {}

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

  focus(): void {}

  querySelector(): StubElement | null {
    return null;
  }

  querySelectorAll(): StubElement[] {
    return [];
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
    this.textWrites += 1;
    this.kids = value ? [new StubText(String(value))] : [];
  }

  get textContent(): string {
    return this.text();
  }

  set innerHTML(value: string) {
    this.textWrites += 1;
    this.kids = value ? [new StubText(String(value))] : [];
  }

  text(): string {
    return this.kids.map((kid) => (kid instanceof StubElement ? kid.text() : kid.text)).join("");
  }
}

const globalScope = globalThis as unknown as Record<string, unknown>;
const originalDocument = globalScope.document;
const originalWindow = globalScope.window;
const originalCss = globalScope.CSS;

type Boot = {
  byId: Map<string, StubElement>;
  intervals: Array<{ handler: () => void; delay: number }>;
  unload: () => void;
  errors: unknown[][];
};

let boot: Boot | null = null;
let peer: BroadcastChannel | null = null;

/** Boots the real shell as the mirror window against the shipped markup ids. */
async function bootMirror(): Promise<Boot> {
  vi.resetModules();
  const byId = new Map<string, StubElement>();
  for (const match of html.matchAll(/id="([^"]+)"/g)) {
    byId.set(match[1], new StubElement("div", match[1]));
  }
  const doc: Record<string, unknown> = {
    readyState: "complete",
    hidden: false,
    title: "STAVE",
    documentElement: new StubElement("html"),
    activeElement: null,
    getElementById: (id: string): StubElement | null => byId.get(id) ?? null,
    createElement: (tag: string): StubElement => new StubElement(tag),
    createElementNS: (_ns: string, tag: string): StubElement => new StubElement(tag),
    createTextNode: (text: string): StubText => new StubText(text),
    querySelector: (): StubElement | null => null,
    querySelectorAll: (): StubElement[] => [],
    addEventListener: (): void => {},
  };

  const intervals: Array<{ handler: () => void; delay: number }> = [];
  const listeners: Record<string, Array<() => void>> = {};
  const win: Record<string, unknown> = {
    location: { search: "?mirror=1", href: "http://localhost:5173/?mirror=1" },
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
  };

  const errors: unknown[][] = [];
  const errorSpy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    errors.push(args);
  });
  const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

  globalScope.document = doc;
  globalScope.window = win;
  if (!globalScope.CSS) globalScope.CSS = { escape: (value: string): string => value };

  await import("../src/main");

  errorSpy.mockRestore();
  warnSpy.mockRestore();
  logSpy.mockRestore();

  boot = {
    byId,
    intervals,
    errors,
    unload: (): void => {
      for (const handler of listeners.pagehide ?? []) handler();
    },
  };
  return boot;
}

function snapshot(speechLine: string): MirrorMessage {
  const state = createAppState();
  return createMirrorMessage({
    tree: state.tree,
    cursorId: state.cursor.nodeId,
    speechLine,
    hapticClass: "",
    register: state.settings.register,
    pack: state.pack,
    issueCount: 0,
  });
}

/** Posts on the real channel and waits for the mirror's real render. */
async function deliver(target: Boot, message: MirrorMessage): Promise<void> {
  peer = peer ?? new BroadcastChannel(MIRROR_CHANNEL);
  peer.postMessage(message);
  for (let attempt = 0; attempt < 100; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 4));
    if (target.byId.get("mirror-w-speech")?.textContent === message.speechLine) return;
  }
  throw new Error("the mirror window never rendered the delivered snapshot");
}

/** The single watchdog the mirror window registers, driven by hand. */
function tick(target: Boot): void {
  const timers = target.intervals.filter((entry) => entry.delay === MIRROR_HEARTBEAT_MS);
  expect(timers).toHaveLength(1);
  timers[0].handler();
}

function waitText(target: Boot): StubElement {
  return target.byId.get("mirror-wait") as StubElement;
}

beforeEach(() => {
  // Only `Date` is faked: the status machine reads `Date.now()`, while real
  // BroadcastChannel delivery still needs the real event loop.
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
  boot?.unload();
  boot = null;
  peer?.close();
  peer = null;
  vi.useRealTimers();
  globalScope.document = originalDocument;
  globalScope.window = originalWindow;
  globalScope.CSS = originalCss;
});

describe("review-133: the mirror status line is live, expires once, and re-arms", () => {
  it("starts on the shipped waiting text and switches to the live claim on the first snapshot", async () => {
    const mirror = await bootMirror();
    // The waiting sentence is static markup, so this pins the shipped wording
    // rather than a string the shell would have to write at runtime.
    const waiting = /<p id="mirror-wait"[^>]*>([\s\S]*?)<\/p>/.exec(html)?.[1] ?? "";
    expect(waiting.replace(/\s+/g, " ").trim()).toBe(
      "Waiting for the student window on this device. Open STAVE in another window to connect the mirror.",
    );
    expect(waitText(mirror).dataset.state ?? "").not.toBe("live");

    await deliver(mirror, snapshot("Root row. Cursor on the row."));

    expect(waitText(mirror).textContent).toBe(MIRROR_LIVE_TEXT);
    expect(waitText(mirror).dataset.state).toBe("live");
    expect(mirror.byId.get("mirror-w-speech")?.textContent).toBe("Root row. Cursor on the row.");
    expect(mirror.errors).toEqual([]);
  });

  it("expires the live claim at the stale threshold and announces that once, not per tick", async () => {
    const mirror = await bootMirror();
    await deliver(mirror, snapshot("Root row. Cursor on the row."));

    // One beat short of the threshold: still live, nothing rewritten.
    const liveWrites = waitText(mirror).textWrites;
    vi.setSystemTime(new Date(Date.now() + MIRROR_STALE_MS - MIRROR_HEARTBEAT_MS));
    tick(mirror);
    expect(waitText(mirror).textContent).toBe(MIRROR_LIVE_TEXT);
    expect(waitText(mirror).textWrites).toBe(liveWrites);

    vi.setSystemTime(new Date(Date.now() + MIRROR_HEARTBEAT_MS));
    tick(mirror);
    expect(waitText(mirror).dataset.state).toBe("stale");
    expect(waitText(mirror).textContent).toBe(mirrorStaleText(MIRROR_STALE_MS));
    expect(waitText(mirror).textContent).toContain("No updates from the student window");
    const staleWrites = waitText(mirror).textWrites;

    // Subsequent ticks of the same silence must not re-announce.
    for (let beat = 0; beat < 3; beat += 1) {
      vi.setSystemTime(new Date(Date.now() + MIRROR_HEARTBEAT_MS));
      tick(mirror);
    }
    expect(waitText(mirror).textWrites).toBe(staleWrites);
    expect(waitText(mirror).textContent).toBe(mirrorStaleText(MIRROR_STALE_MS));
  });

  it("re-arms after a reconnect, so the second silence is announced too", async () => {
    const mirror = await bootMirror();
    await deliver(mirror, snapshot("Root row. Cursor on the row."));

    vi.setSystemTime(new Date(Date.now() + MIRROR_STALE_MS));
    tick(mirror);
    expect(waitText(mirror).dataset.state).toBe("stale");

    // A reopened student window beats again: the stale claim must clear.
    await deliver(mirror, snapshot("Numerator of the fraction."));
    expect(waitText(mirror).textContent).toBe(MIRROR_LIVE_TEXT);
    expect(waitText(mirror).dataset.state).toBe("live");

    // Second disconnect: silence must be announced again, not swallowed by a
    // guard left latched from the first one.
    vi.setSystemTime(new Date(Date.now() + MIRROR_STALE_MS));
    tick(mirror);
    expect(waitText(mirror).dataset.state).toBe("stale");
    expect(waitText(mirror).textContent).toContain("No updates from the student window");
  });

  it("does not rewrite the speech line when an unchanged snapshot is republished", async () => {
    const mirror = await bootMirror();
    const message = snapshot("Root row. Cursor on the row.");
    await deliver(mirror, message);

    const speech = mirror.byId.get("mirror-w-speech") as StubElement;
    const writes = speech.textWrites;
    const waitWrites = waitText(mirror).textWrites;

    // Three heartbeats of the identical payload: the polite live region must
    // stay untouched so a reading position is not moved every 800 ms.
    for (let beat = 0; beat < 3; beat += 1) {
      peer?.postMessage(message);
      await new Promise((resolve) => setTimeout(resolve, 30));
    }

    expect(speech.textContent).toBe("Root row. Cursor on the row.");
    expect(speech.textWrites).toBe(writes);
    expect(waitText(mirror).textWrites).toBe(waitWrites);
    expect(waitText(mirror).textContent).toBe(MIRROR_LIVE_TEXT);
  });
});
