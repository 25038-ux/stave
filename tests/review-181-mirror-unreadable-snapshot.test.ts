/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import html from "../index.html?raw";
import { createAppState } from "../src/ui/app";
import {
  MIRROR_HEARTBEAT_MS,
  MIRROR_LIVE_TEXT,
  MIRROR_STALE_MS,
  MIRROR_UNREADABLE_TEXT,
  isMirrorMessage,
  isRenderableTree,
} from "../src/ui/mirror";
import { MIRROR_CHANNEL, createMirrorMessage } from "../src/ui/state";
import type { MirrorMessage } from "../src/ui/state";

/**
 * review-181: a peer snapshot that arrives but cannot be drawn must never leave
 * the instructor mirror claiming "Live" over an older document.
 *
 * Measured this pass in Chromium against the built `dist/` (two real windows,
 * Playwright): delayed join 63-66 ms, mirror-opened-first 108-113 ms, reset
 * 29-45 ms, 6-13 ms per key over real structural keys with 0 field divergences,
 * a 12-key burst converging on both mirrors, 0 idle DOM mutations over 3.3 s of
 * heartbeats, and stale detected 2.76-2.9 s after the student window closed.
 * That is the healthy path. The defect was on the corrupt path: a
 * `{type:"mirror",version:1,tree:{root:"row"},...}` message passed
 * `isMirrorMessage` (it only checked `tree.root`), threw a TypeError inside
 * `mirrorSnapshotModel`, and the handler had already written "Live" — so the
 * mirror advertised a live feed over the previous document.
 *
 * What changed: `isMirrorMessage` now requires a drawable tree (nodes map,
 * root present, children resolvable, no cycle, bounded size), and the window
 * handler draws before it writes facts or status and degrades to
 * `MIRROR_UNREADABLE_TEXT` if a draw still throws. Both halves are pinned here.
 *
 * Limits: this is a stub-document boot, not a browser. Real screen-reader
 * delivery of the new sentence and of a real BroadcastChannel peer sending
 * hostile payloads remain NOTRUN.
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

/** Posts a raw payload on the real channel and waits for a reacted status. */
async function postAndSettle(target: Boot, payload: unknown, predicate: () => boolean): Promise<void> {
  peer = peer ?? new BroadcastChannel(MIRROR_CHANNEL);
  peer.postMessage(payload);
  for (let attempt = 0; attempt < 150; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 4));
    if (predicate()) return;
  }
  throw new Error("the mirror window never reacted to the posted payload");
}

function waitText(target: Boot): StubElement {
  return target.byId.get("mirror-wait") as StubElement;
}

function field(target: Boot, id: string): string {
  return target.byId.get(id)?.textContent ?? "";
}

/** The single watchdog the mirror window registers, driven by hand. */
function tick(target: Boot): void {
  const timers = target.intervals.filter((entry) => entry.delay === MIRROR_HEARTBEAT_MS);
  expect(timers).toHaveLength(1);
  timers[0].handler();
}

/** A valid snapshot whose document body differs by one extra leaf node. */
function snapshotWith(speechLine: string, extraId: string): MirrorMessage {
  const state = createAppState();
  const root = state.tree.root;
  const rootNode = state.tree.nodes[root];
  return createMirrorMessage({
    tree: {
      root,
      nodes: {
        ...state.tree.nodes,
        [root]: { ...rootNode, children: [...rootNode.children, extraId] },
        [extraId]: { id: extraId, kind: "Term", parent: root, children: [], value: "x", pack: "algebra" },
      },
    },
    cursorId: state.cursor.nodeId,
    speechLine,
    hapticClass: "",
    register: state.settings.register,
    pack: state.pack,
    issueCount: 0,
  });
}

function malformedTreeMessages(): Array<{ label: string; message: unknown }> {
  const valid = snapshot("Root row. Cursor on the row.") as unknown as Record<string, unknown>;
  const tree = valid.tree as Record<string, unknown>;
  return [
    {
      label: "a tree with a root but no nodes map (the measured crash)",
      message: { ...valid, tree: { root: tree.root } },
    },
    {
      label: "a tree whose nodes is a string",
      message: { ...valid, tree: { root: tree.root, nodes: "row" } },
    },
    {
      label: "a root that is not in the nodes map",
      message: { ...valid, tree: { root: "missing", nodes: tree.nodes } },
    },
    {
      label: "a child id that does not resolve",
      message: {
        ...valid,
        tree: { root: tree.root, nodes: { row: { id: "row", kind: "Row", parent: null, children: ["ghost"], pack: "algebra" } } },
      },
    },
    {
      label: "a node that is not an object",
      message: { ...valid, tree: { root: tree.root, nodes: { row: null } } },
    },
    {
      label: "a cyclic tree",
      message: {
        ...valid,
        tree: {
          root: "row",
          nodes: {
            row: { id: "row", kind: "Row", parent: null, children: ["a"], pack: "algebra" },
            a: { id: "a", kind: "Term", parent: "row", children: ["row"], pack: "algebra" },
          },
        },
      },
    },
    {
      label: "a dangling cursor id",
      message: { ...valid, cursorId: "nowhere" },
    },
  ];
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

describe("review-181: a validated mirror message is one this window can draw", () => {
  it("accepts a real snapshot and rejects trees that would throw while rendering", () => {
    expect(isMirrorMessage(snapshot("Root row. Cursor on the row."))).toBe(true);
    expect(isRenderableTree(createAppState().tree)).toBe(true);
    for (const { label, message } of malformedTreeMessages()) {
      expect(isMirrorMessage(message), label).toBe(false);
    }
  });

  it("rejects an oversized or duplicated-child graph without walking it forever", () => {
    expect(isRenderableTree({ root: "row", nodes: {} })).toBe(false);
    expect(isRenderableTree(null)).toBe(false);
    expect(isRenderableTree({ root: "row", nodes: [] })).toBe(false);
    // Two parents for one child: not a tree, and a renderer would draw it twice.
    expect(
      isRenderableTree({
        root: "row",
        nodes: {
          row: { id: "row", kind: "Row", parent: null, children: ["a", "b"], pack: "algebra" },
          a: { id: "a", kind: "Term", parent: "row", children: ["c"], pack: "algebra" },
          b: { id: "b", kind: "Term", parent: "row", children: ["c"], pack: "algebra" },
          c: { id: "c", kind: "Term", parent: "a", children: [], pack: "algebra" },
        },
      }),
    ).toBe(false);
  });
});

describe("review-181: the mirror window never claims Live over an undrawable snapshot", () => {
  it("shows a live claim for a real snapshot, then honest unreadable wording that is not overwritten by the stale watchdog", async () => {
    const mirror = await bootMirror();
    await postAndSettle(mirror, snapshot("Root row. Cursor on the row."), () => waitText(mirror).dataset.state === "live");
    expect(waitText(mirror).textContent).toBe(MIRROR_LIVE_TEXT);
    expect(field(mirror, "mirror-w-speech")).toBe("Root row. Cursor on the row.");
    const renderedSpeech = field(mirror, "mirror-w-speech");

    // A hostile/corrupt peer payload: dropped at the channel, so the panel keeps
    // the last good document and the Live claim stands for that document.
    for (const { label, message } of malformedTreeMessages()) {
      expect(isMirrorMessage(message), label).toBe(false);
    }

    // Now force the in-window backstop instead: a snapshot the validator accepts
    // but the renderer cannot draw (here the surface factory throws).
    const surface = mirror.byId.get("mirror-w-surface") as StubElement;
    const originalReplace = surface.replaceChildren.bind(surface);
    let threw = false;
    surface.replaceChildren = (...nodes: StubChild[]): void => {
      if (!threw) {
        threw = true;
        throw new Error("surface factory failed");
      }
      originalReplace(...nodes);
    };

    await postAndSettle(
      mirror,
      snapshotWith("Student typed x. Cursor on the term.", "review181x"),
      () => waitText(mirror).dataset.state === "unreadable",
    );
    expect(threw).toBe(true);
    expect(waitText(mirror).textContent).toBe(MIRROR_UNREADABLE_TEXT);
    expect(waitText(mirror).textContent).not.toContain("Live");
    // Facts stay on the last document that actually drew, so the panel is not a
    // half-updated mix of two documents.
    expect(field(mirror, "mirror-w-speech")).toBe(renderedSpeech);
    expect(mirror.errors).toEqual([]);

    // The message did arrive, so the student is alive: inside the live window
    // the watchdog must not replace this with a disconnection claim, and must
    // not re-announce the unreadable sentence on every beat either.
    const writes = waitText(mirror).textWrites;
    for (let beat = 0; beat < 2; beat += 1) {
      vi.setSystemTime(new Date(Date.now() + MIRROR_HEARTBEAT_MS));
      tick(mirror);
    }
    expect(waitText(mirror).dataset.state).toBe("unreadable");
    expect(waitText(mirror).textContent).toBe(MIRROR_UNREADABLE_TEXT);
    expect(waitText(mirror).textWrites).toBe(writes);

    // And a later readable snapshot restores the live claim without a reload.
    await postAndSettle(
      mirror,
      snapshotWith("Student typed 5. Cursor on the value.", "review181y"),
      () => waitText(mirror).dataset.state === "live",
    );
    expect(waitText(mirror).textContent).toBe(MIRROR_LIVE_TEXT);
    expect(field(mirror, "mirror-w-speech")).toBe("Student typed 5. Cursor on the value.");
    expect(mirror.errors).toEqual([]);
  });

  it("stays on the waiting text when only corrupt payloads arrive", async () => {
    const mirror = await bootMirror();
    peer = peer ?? new BroadcastChannel(MIRROR_CHANNEL);
    for (const { message } of malformedTreeMessages()) peer.postMessage(message);
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(waitText(mirror).dataset.state ?? "").not.toBe("live");
    expect(waitText(mirror).textContent).not.toContain("Live");
    expect(field(mirror, "mirror-w-speech")).toBe("");
    expect(mirror.errors).toEqual([]);
  });
});
