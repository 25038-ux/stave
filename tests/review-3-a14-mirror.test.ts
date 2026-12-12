import { afterAll, describe, expect, it } from "vitest";
import { createAppState, reduce, reportFor } from "../src/ui/app";
import { MirrorBridge, isMirrorMessage } from "../src/ui/mirror";
import { MIRROR_CHANNEL, createMirrorMessage } from "../src/ui/state";
import type { MirrorMessage } from "../src/ui/state";
import type { AppState } from "../src/ui/app";
import { hapticClassLabel, mirrorSnapshotModel } from "../src/ui/view";

/**
 * A14 evidence: the instructor mirror updates on every state change, well
 * inside the 100 ms budget, and never uses the network.
 *
 * The measurement uses the real platform `BroadcastChannel` that the shipped
 * student and mirror windows use, with two bridge instances in one process.
 * That is a same-process, same-machine measurement: cross-window browser
 * delivery latency is still NOTRUN (no browser in this environment).
 */

/** Snapshot the student window would publish for a given state. */
function messageFor(state: AppState, hapticClass = ""): MirrorMessage {
  const issues = reportFor(state).issues;
  return createMirrorMessage({
    tree: state.tree,
    cursorId: state.cursor.nodeId,
    speechLine: state.speechLine,
    hapticClass,
    register: state.settings.register,
    pack: state.pack,
    issueCount: issues.length,
  });
}

type Received = { message: MirrorMessage; receivedAt: number };

const channels: MirrorBridge[] = [];

function pair(name: string): { student: MirrorBridge; mirrorWindow: MirrorBridge; received: Received[] } {
  const received: Received[] = [];
  // The receiver exists first so no publish is dropped.
  const mirrorWindow = new MirrorBridge(name, {
    onMessage: (message) => received.push({ message, receivedAt: performance.now() }),
  });
  const student = new MirrorBridge(name);
  channels.push(student, mirrorWindow);
  return { student, mirrorWindow, received };
}

function waitUntil(check: () => boolean, timeoutMs = 2000): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const poll = (): void => {
      if (check()) {
        resolve();
        return;
      }
      if (performance.now() - started > timeoutMs) {
        reject(new Error(`timed out after ${timeoutMs} ms`));
        return;
      }
      setTimeout(poll, 1);
    };
    poll();
  });
}

afterAll(() => {
  for (const bridge of channels) bridge.close();
});

describe("A14 local instructor mirror latency", () => {
  it("delivers a real snapshot across the local channel inside 100 ms", async () => {
    const name = `${MIRROR_CHANNEL}.review3.a`;
    const { student, received } = pair(name);
    expect(student.supported).toBe(true);

    let state = createAppState();
    const transition = reduce(state, { type: "move", command: "down" });
    state = transition.state;

    const publishedAt = performance.now();
    expect(student.publish(messageFor(state, "sup"))).toBe(true);
    await waitUntil(() => received.length === 1);
    const latency = received[0].receivedAt - publishedAt;

    expect(latency).toBeLessThan(100);
    expect(isMirrorMessage(received[0].message)).toBe(true);
    expect(received[0].message.cursorId).toBe(state.cursor.nodeId);
    expect(received[0].message.speechLine).toBe(transition.announcement?.text);
  });

  it("sends every state change and never coalesces away the final state", async () => {
    const name = `${MIRROR_CHANNEL}.review3.b`;
    const { student, received } = pair(name);

    let state = createAppState();
    const expected: string[] = [];
    const timings: number[] = [];
    for (const command of ["down", "right", "right", "enter", "right"] as const) {
      const transition = reduce(state, { type: "move", command });
      state = transition.state;
      expected.push(state.cursor.nodeId);
      timings.push(performance.now());
      student.publish(messageFor(state));
    }
    await waitUntil(() => received.length === expected.length);

    expect(received.map((entry) => entry.message.cursorId)).toEqual(expected);
    expect(received[received.length - 1].message.cursorId).toBe(state.cursor.nodeId);
    // Every arrival is inside the budget measured from its own publish.
    received.forEach((entry, index) => {
      expect(entry.receivedAt - timings[index]).toBeLessThan(100);
    });
  });

  it("renders the post-action state, not a one-move-old snapshot", () => {
    let state = createAppState();
    state = reduce(state, { type: "move", command: "down" }).state;
    const before = mirrorSnapshotModel(messageFor(state));
    state = reduce(state, { type: "move", command: "right" }).state;
    const after = mirrorSnapshotModel(messageFor(state));

    expect(before.cursorLabel).not.toBe(after.cursorLabel);
    expect(after.cursorLabel).toBe(
      mirrorSnapshotModel({ ...messageFor(state), cursorId: state.cursor.nodeId }).cursorLabel,
    );
    expect(after.speechLine).toBe(state.speechLine);
    expect(after.nodeCount).toBe(Object.keys(state.tree.nodes).length);
    // An empty cue string is reported as such rather than as a made-up class.
    expect(hapticClassLabel("")).toBe("no structural cue");
    expect(hapticClassLabel("frac-bar")).toContain("fraction bar");
  });

  it("publishes a message that carries no network primitive", () => {
    const wire = JSON.stringify(messageFor(createAppState()));
    expect(wire).not.toMatch(/https?:|wss?:|WebSocket|EventSource|sendBeacon|fetch\(/);
    expect(wire).toContain('"type":"mirror"');
    expect(wire).toContain('"version":1');
  });

  it("reports the channel as unsupported instead of throwing when it is unavailable", () => {
    const bridge = new MirrorBridge(`${MIRROR_CHANNEL}.review3.off`, { factory: () => null });
    expect(bridge.supported).toBe(false);
    expect(bridge.publish(messageFor(createAppState()))).toBe(false);
    bridge.close();
  });
});
