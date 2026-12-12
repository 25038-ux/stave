import { describe, expect, it } from "vitest";
import { buildQuadratic } from "../src/core/tree";
import { MIRROR_CHANNEL, createMirrorMessage } from "../src/ui/state";
import { MirrorBridge, isMirrorMessage } from "../src/ui/mirror";

type FakeChannel = {
  name: string;
  posted: unknown[];
  closed: boolean;
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage(data: unknown): void;
  close(): void;
};

function fakeChannel(name: string): FakeChannel {
  return {
    name,
    posted: [],
    closed: false,
    onmessage: null,
    postMessage(data) {
      this.posted.push(data);
    },
    close() {
      this.closed = true;
    },
  };
}

const message = createMirrorMessage({
  tree: buildQuadratic(),
  cursorId: "frac",
  speechLine: "fraction, depth 2",
  hapticClass: "frac-bar",
  register: "standard",
  pack: "algebra",
  issueCount: 0,
});

describe("C local instructor mirror", () => {
  it("publishes a read-only snapshot on the documented channel", () => {
    const channel = fakeChannel(MIRROR_CHANNEL);
    const bridge = new MirrorBridge(MIRROR_CHANNEL, { factory: () => channel });
    expect(bridge.supported).toBe(true);
    expect(bridge.publish(message)).toBe(true);
    expect(channel.posted).toHaveLength(1);
    expect(isMirrorMessage(channel.posted[0])).toBe(true);
    const wire = JSON.stringify(channel.posted[0]);
    expect(wire).not.toMatch(/https?:|wss?:|WebSocket|fetch\(/);
  });

  it("accepts valid peer snapshots and ignores malformed ones", () => {
    const channel = fakeChannel(MIRROR_CHANNEL);
    const seen: string[] = [];
    new MirrorBridge(MIRROR_CHANNEL, {
      factory: () => channel,
      onMessage: (incoming) => seen.push(incoming.cursorId),
    });
    channel.onmessage?.({ data: message });
    channel.onmessage?.({ data: { type: "mirror", version: 1 } });
    channel.onmessage?.({ data: "hello" });
    expect(seen).toEqual(["frac"]);
  });

  it("degrades to unsupported when the platform has no channel and never throws", () => {
    const bridge = new MirrorBridge(MIRROR_CHANNEL, {
      factory: () => {
        throw new Error("blocked");
      },
    });
    expect(bridge.supported).toBe(false);
    expect(bridge.publish(message)).toBe(false);
    bridge.close();
  });
});
