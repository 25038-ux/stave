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

export type MirrorBridgeOptions = {
  factory?: (name: string) => MirrorChannel | null;
  onMessage?: (message: MirrorMessage) => void;
};

function defaultFactory(name: string): MirrorChannel | null {
  if (typeof BroadcastChannel !== "function") return null;
  return new BroadcastChannel(name) as unknown as MirrorChannel;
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

  close(): void {
    try {
      this.channel?.close();
    } catch {
      // Closing an already-closed channel is harmless.
    }
  }
}
