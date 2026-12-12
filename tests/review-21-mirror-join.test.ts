import { describe, expect, it } from "vitest";
import mainSource from "../src/main.ts?raw";
import { buildQuadratic, getDepth } from "../src/core/tree";
import { MIRROR_CHANNEL, createMirrorMessage } from "../src/ui/state";
import type { MirrorMessage } from "../src/ui/state";
import {
  MirrorBridge,
  createMirrorRequest,
  isMirrorRequest,
  isMirrorMessage,
} from "../src/ui/mirror";
import { mirrorSnapshotModel } from "../src/ui/view";

/**
 * Pass 13 (instructor mirror): two measured defects, pinned here.
 *
 * 1. Join. A mirror window opened after the student had settled showed
 *    "Waiting for the student document…" until the next 800 ms heartbeat.
 *    Measured in headless Chromium: 410 ms with a hand-typed ?mirror=1 URL and
 *    706 ms when opened through the "Open mirror window" button (the student
 *    published before the popup had registered its listener). The mirror now
 *    asks for the current snapshot on boot.
 * 2. Ambiguous cursor. The demo root (`quad`) and its left row (`lhs`) are both
 *    `Row` nodes, so both rendered as "row" and a structural move from one to
 *    the other left the mirror's Cursor readout byte-identical. The readout now
 *    carries the depth, so every move changes it.
 *
 * These are module-level and same-process checks. The browser measurement is
 * reported in docs/STATUS.md; screen-reader delivery remains NOTRUN.
 */

type FakeChannel = {
  name: string;
  posted: unknown[];
  close(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage(data: unknown): void;
};

/** Two endpoints on one channel name, mirroring BroadcastChannel fan-out. */
function hub(name: string): () => FakeChannel {
  const peers: FakeChannel[] = [];
  return () => {
    const peer: FakeChannel = {
      name,
      posted: [],
      close() {},
      onmessage: null,
      postMessage(data) {
        this.posted.push(data);
        for (const other of peers) if (other !== this) other.onmessage?.({ data });
      },
    };
    peers.push(peer);
    return peer;
  };
}

function message(cursorId: string): MirrorMessage {
  return createMirrorMessage({
    tree: buildQuadratic(),
    cursorId,
    speechLine: "row. depth 1, inside row. Path: row.",
    hapticClass: "",
    register: "standard",
    pack: "algebra",
    issueCount: 0,
  });
}

describe("review-21 mirror join: a late mirror window is answered immediately", () => {
  it("posts a typed request that the student side can recognise", () => {
    const factory = hub(MIRROR_CHANNEL);
    const mirrorWindow = new MirrorBridge(MIRROR_CHANNEL, { factory });
    expect(mirrorWindow.requestSnapshot()).toBe(true);
    expect(isMirrorRequest(createMirrorRequest())).toBe(true);
    expect(JSON.stringify(createMirrorRequest())).toBe('{"type":"mirror-request","version":1}');
    expect(JSON.stringify(createMirrorRequest())).not.toMatch(/https?:|wss?:|WebSocket|fetch\(/);
  });

  it("delivers the request to the student and returns the live snapshot on a cold join", () => {
    const factory = hub(MIRROR_CHANNEL);
    const received: MirrorMessage[] = [];
    let requests = 0;
    // Student side: answers a request with the snapshot it would publish anyway.
    const student = new MirrorBridge(MIRROR_CHANNEL, {
      factory,
      onRequest: () => {
        requests += 1;
        student.publish(message("lhs"));
      },
    });
    const mirrorWindow = new MirrorBridge(MIRROR_CHANNEL, {
      factory,
      onMessage: (incoming) => received.push(incoming),
    });

    expect(mirrorWindow.requestSnapshot()).toBe(true);
    expect(requests).toBe(1);
    expect(received).toHaveLength(1);
    expect(received[0].cursorId).toBe("lhs");
    expect(isMirrorMessage(received[0])).toBe(true);
  });

  it("does not treat a request as a snapshot or a snapshot as a request", () => {
    const factory = hub(MIRROR_CHANNEL);
    const snapshots: MirrorMessage[] = [];
    let requests = 0;
    const student = new MirrorBridge(MIRROR_CHANNEL, {
      factory,
      onMessage: (incoming) => snapshots.push(incoming),
      onRequest: () => {
        requests += 1;
      },
    });
    const mirrorWindow = new MirrorBridge(MIRROR_CHANNEL, { factory });
    mirrorWindow.publish(message("frac"));
    expect(snapshots).toHaveLength(1);
    expect(requests).toBe(0);

    // Malformed requests are ignored rather than answered.
    const wire = (value: unknown) => mirrorWindow.publish(value as MirrorMessage);
    wire({ type: "mirror-request", version: 2 });
    wire({ type: "mirror-request" });
    wire(null);
    expect(requests).toBe(0);
    expect(isMirrorRequest({ type: "mirror-request", version: 2 })).toBe(false);
    expect(isMirrorRequest({ type: "mirror-request" })).toBe(false);
    expect(isMirrorRequest("mirror-request")).toBe(false);
  });

  it("requests nothing when the platform has no channel", () => {
    const bridge = new MirrorBridge(MIRROR_CHANNEL, { factory: () => null });
    expect(bridge.supported).toBe(false);
    expect(bridge.requestSnapshot()).toBe(false);
  });

  it("wires the handshake into both windows", () => {
    expect(mainSource).toContain("bridge.requestSnapshot()");
    expect(mainSource).toContain("onRequest: () =>");
    // The answer must bypass the de-duplicating payload cache.
    expect(mainSource).toMatch(/onRequest:[\s\S]{0,160}lastMirrorPayload = "";/);
  });
});

describe("review-21 mirror cursor: two nodes that share a kind name stay distinguishable", () => {
  const tree = buildQuadratic();

  it("keeps the demo root and its left row apart in the mirror readout", () => {
    const root = mirrorSnapshotModel(message("quad"));
    const leftRow = mirrorSnapshotModel(message("lhs"));

    expect(tree.nodes.quad.kind).toBe("Row");
    expect(tree.nodes.lhs.kind).toBe("Row");
    expect(getDepth(tree, "quad")).toBe(0);
    expect(getDepth(tree, "lhs")).toBe(1);
    expect(root.cursorLabel).not.toBe(leftRow.cursorLabel);
    expect(root.cursorLabel).toContain("depth 0");
    expect(leftRow.cursorLabel).toContain("depth 1");
    // The kind name is still visible; depth is added, not substituted.
    expect(leftRow.cursorLabel.startsWith("row")).toBe(true);
  });

  it("changes on every single structural move in the demo, not just most of them", () => {
    // Depth-first walk of the shipped demo tree: each node must have a readout
    // distinct from its parent, otherwise pressing Down twice looks inert.
    let compared = 0;
    for (const id of Object.keys(tree.nodes)) {
      const node = tree.nodes[id];
      if (!node.parent) continue;
      const child = mirrorSnapshotModel(message(id)).cursorLabel;
      const parent = mirrorSnapshotModel(message(node.parent)).cursorLabel;
      expect(child, `${id} vs parent ${node.parent}`).not.toBe(parent);
      compared += 1;
    }
    expect(compared).toBe(Object.keys(tree.nodes).length - 1);
  });

  it("falls back instead of throwing on an unknown cursor or a broken tree", () => {
    expect(mirrorSnapshotModel(message("missing-node")).cursorLabel).toBe("selection unavailable");
    const cyclic = {
      ...message("quad"),
      tree: { ...tree, nodes: { ...tree.nodes, quad: { ...tree.nodes.quad, parent: "lhs" } } },
    };
    expect(() => mirrorSnapshotModel(cyclic)).not.toThrow();
    expect(mirrorSnapshotModel(cyclic).cursorLabel.startsWith("row")).toBe(true);
  });
});
