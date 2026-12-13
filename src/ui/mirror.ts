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
    typeof candidate.speechLine === "string" &&
    typeof candidate.issueCount === "number" &&
    typeof candidate.tree === "object" &&
    candidate.tree !== null &&
    typeof candidate.tree.root === "string"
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
