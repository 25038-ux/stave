import type { StaveTree } from "../core/types";
import type { MirrorMessage } from "./state";

/**
 * Local, same-origin instructor mirror. Uses BroadcastChannel when available;
 * there is no network fallback by design. A second window renders the received
 * snapshot read-only, so nothing is ever written back into this document.
 */

export type MirrorChannel = {
  postMessage(data: unknown): void;
  close(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
};

/**
 * BUILD-SPEC-v1 §10: a second viewport opened after the student has already
 * settled must not wait for the next heartbeat to show anything. The mirror
 * window asks for the current snapshot on boot and the student answers with
 * exactly the payload it would have published on the last change.
 */
export const MIRROR_REQUEST_TYPE = "mirror-request";

export type MirrorRequest = { type: typeof MIRROR_REQUEST_TYPE; version: 1 };

export function createMirrorRequest(): MirrorRequest {
  return { type: MIRROR_REQUEST_TYPE, version: 1 };
}

/**
 * The student window publishes a heartbeat on this cadence while its page is
 * visible, so the mirror can tell "connected and quiet" from "gone".
 */
export const MIRROR_HEARTBEAT_MS = 800;

/** Three missed heartbeats plus slack: silence, not a slow frame. */
export const MIRROR_STALE_MS = MIRROR_HEARTBEAT_MS * 3 + 200;

export type MirrorLiveness = "waiting" | "live" | "stale";

export const MIRROR_LIVE_TEXT =
  "Live. Receiving the student document from this device.";

/**
 * Honest stale wording. It must not claim the student window is closed (a
 * backgrounded or sleeping tab also stops beating) and must not claim the
 * document shown is current.
 */
export function mirrorStaleText(silentMs: number): string {
  const seconds = Math.max(1, Math.round(silentMs / 1000));
  const unit = seconds === 1 ? "second" : "seconds";
  return `No updates from the student window for ${seconds} ${unit}. Showing the last document received; reopen or focus the student window to reconnect.`;
}

/**
 * Pass 181: a peer snapshot is only usable if this window can actually render
 * it. `isMirrorMessage` used to accept any object with a string `root`, so a
 * message whose `tree` had no `nodes` map passed validation, threw inside
 * `mirrorSnapshotModel`, and left the mirror claiming "Live" over the
 * *previous* document (measured: TypeError in the handler, status line stayed
 * on "Live"). The check below pins the shape a render needs, plus two
 * properties a malformed peer could otherwise use to break the renderer:
 * every child id must resolve, and the graph must stay a tree (a cycle would
 * make `renderMath` recurse without bound).
 */

/** Bounds the work a single hostile or corrupted snapshot can ask for. */
export const MIRROR_MAX_NODES = 4000;

/**
 * Honest wording when a snapshot arrives but cannot be shown. It must not claim
 * the mirror is live (it is not showing what it received) and must not claim
 * the student window is gone (the message arrived).
 */
export const MIRROR_UNREADABLE_TEXT =
  "Received an update this mirror cannot display. Showing the last document drawn here; the mirror will refresh when a readable update arrives.";

/** True when `tree` is a document body `renderMath`/`mirrorSnapshotModel` can draw. */
export function isRenderableTree(value: unknown): value is StaveTree {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const tree = value as { root?: unknown; nodes?: unknown };
  if (typeof tree.root !== "string") return false;
  if (typeof tree.nodes !== "object" || tree.nodes === null || Array.isArray(tree.nodes)) return false;
  const nodes = tree.nodes as Record<string, unknown>;
  const ids = Object.keys(nodes);
  if (ids.length === 0 || ids.length > MIRROR_MAX_NODES) return false;
  const has = (id: string): boolean => Object.prototype.hasOwnProperty.call(nodes, id);
  if (!has(tree.root)) return false;
  for (const id of ids) {
    const node = nodes[id] as { id?: unknown; kind?: unknown; children?: unknown } | null;
    if (typeof node !== "object" || node === null) return false;
    if (node.id !== id) return false;
    if (typeof node.kind !== "string") return false;
    if (node.children === undefined) continue;
    if (!Array.isArray(node.children)) return false;
    for (const child of node.children) {
      if (typeof child !== "string" || !has(child)) return false;
    }
  }
  // Reachable from the root, each node visited at most once: a cycle or a
  // shared child is not a tree, and both would break a recursive render.
  const seen = new Set<string>();
  const stack: string[] = [tree.root];
  while (stack.length > 0) {
    const id = stack.pop() as string;
    if (seen.has(id)) return false;
    seen.add(id);
    const node = nodes[id] as { children?: string[] };
    for (const child of node.children ?? []) stack.push(child);
  }
  return true;
}

/**
 * Tracks how long the mirror has been quiet. DOM-free so the wording and the
 * threshold can be unit-tested without a browser or fake timers.
 */
export class MirrorLivenessClock {
  private lastMessageAt: number | null = null;
  readonly staleMs: number;

  constructor(staleMs: number = MIRROR_STALE_MS) {
    this.staleMs = staleMs;
  }

  /** Records a received snapshot or heartbeat at `now` (ms, same clock). */
  noteMessage(now: number): void {
    this.lastMessageAt = now;
  }

  /** Milliseconds since the last message, or null before the first one. */
  silentFor(now: number): number | null {
    return this.lastMessageAt === null ? null : Math.max(0, now - this.lastMessageAt);
  }

  state(now: number): MirrorLiveness {
    const silent = this.silentFor(now);
    if (silent === null) return "waiting";
    return silent >= this.staleMs ? "stale" : "live";
  }
}

export type MirrorBridgeOptions = {
  factory?: (name: string) => MirrorChannel | null;
  onMessage?: (message: MirrorMessage) => void;
  /** Called when a newly opened mirror window asks for the current snapshot. */
  onRequest?: () => void;
};

function defaultFactory(name: string): MirrorChannel | null {
  if (typeof BroadcastChannel !== "function") return null;
  return new BroadcastChannel(name) as unknown as MirrorChannel;
}

/**
 * Student-only chrome that must not be seen, reached by Tab or exposed to
 * assistive technology inside the read-only mirror window. `hidden` alone is
 * not enough: author display rules can beat the UA `[hidden]` rule, so the CSS
 * also enforces `[hidden] { display: none !important }` and every container is
 * marked `inert` and `aria-hidden` here as well.
 */
export const STUDENT_ONLY_SELECTORS = [
  ".skip-link",
  ".site-header",
  "#app",
  ".site-footer",
  "#help-dialog",
  "#jump-dialog",
  "#find-dialog",
  "#outline-dialog",
  // Pass 182: the symbol picker inserts into the student's document, so it is
  // student chrome like Find and Outline and must not appear in the mirror.
  "#symbol-dialog",
  // The student's polite live region sits outside #app in the shipped markup;
  // leaving it live would put two speaking channels in the read-only window.
  "#announcer",
] as const;

type HideableDocument = {
  querySelector(selector: string): unknown;
};

/** Hides and makes inert every student-only container in the mirror window. */
export function hideStudentSurface(doc: HideableDocument): void {
  for (const selector of STUDENT_ONLY_SELECTORS) {
    const node = doc.querySelector(selector) as
      | (HTMLElement & { inert?: boolean })
      | null;
    if (!node) continue;
    node.hidden = true;
    node.inert = true;
    node.setAttribute("inert", "");
    node.setAttribute("aria-hidden", "true");
  }
}

/** Minimal text target, so the write guard stays DOM-free and unit-testable. */
export type MirrorTextTarget = { textContent: string | null };

/**
 * Writes `text` only when it differs. The student republishes the same snapshot
 * on every heartbeat (800 ms); rewriting identical text still mutates the DOM,
 * which makes a live region re-announce unchanged speech and moves a
 * screen-reader reading position in the mirror. Measured in Chromium before
 * this guard: 3 silent rewrites of the speech line in 2.6 s of idle beats.
 */
export function setTextIfChanged(target: MirrorTextTarget, text: string): boolean {
  if (target.textContent === text) return false;
  target.textContent = text;
  return true;
}

/**
 * Identity of the document body a mirror message carries, so an idle heartbeat
 * does not rebuild identical structure (and does not reset a reader's place).
 */
export function mirrorTreeKey(tree: unknown): string {
  return JSON.stringify(tree) ?? "";
}

export function isMirrorMessage(value: unknown): value is MirrorMessage {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<MirrorMessage>;
  return (
    candidate.type === "mirror" &&
    candidate.version === 1 &&
    typeof candidate.cursorId === "string" &&
    // The cursor must be a node of the document it points at: a dangling id
    // makes `mirrorSnapshotModel` label a node that does not exist.
    isRenderableTree(candidate.tree) &&
    Object.prototype.hasOwnProperty.call(candidate.tree.nodes, candidate.cursorId) &&
    typeof candidate.speechLine === "string" &&
    typeof candidate.issueCount === "number"
  );
}

export function isMirrorRequest(value: unknown): value is MirrorRequest {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<MirrorRequest>;
  return candidate.type === MIRROR_REQUEST_TYPE && candidate.version === 1;
}

export class MirrorBridge {
  readonly supported: boolean;
  private readonly channel: MirrorChannel | null;

  constructor(name: string, options: MirrorBridgeOptions = {}) {
    let channel: MirrorChannel | null = null;
    try {
      channel = (options.factory ?? defaultFactory)(name);
    } catch {
      channel = null;
    }
    this.channel = channel;
    this.supported = channel !== null;
    if (channel) {
      channel.onmessage = (event) => {
        if (isMirrorMessage(event.data)) options.onMessage?.(event.data);
        else if (isMirrorRequest(event.data)) options.onRequest?.();
      };
    }
  }

  publish(message: MirrorMessage): boolean {
    if (!this.channel) return false;
    try {
      this.channel.postMessage(message);
      return true;
    } catch {
      return false;
    }
  }

  /** Asks the student window for its current snapshot; ignored when unsupported. */
  requestSnapshot(): boolean {
    if (!this.channel) return false;
    try {
      this.channel.postMessage(createMirrorRequest());
      return true;
    } catch {
      return false;
    }
  }

  close(): void {
    try {
      this.channel?.close();
    } catch {
      // Closing an already-closed channel is harmless.
    }
  }
}
