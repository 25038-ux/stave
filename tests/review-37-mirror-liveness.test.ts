import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import mainSource from "../src/main.ts?raw";
import {
  MIRROR_HEARTBEAT_MS,
  MIRROR_LIVE_TEXT,
  MIRROR_STALE_MS,
  MirrorLivenessClock,
  mirrorStaleText,
} from "../src/ui/mirror";

/**
 * Regression: the instructor mirror kept claiming "Live. Receiving the student
 * document from this device." after the student window was closed (measured in
 * Chromium with two real pages: popup still read "Live" several seconds after
 * the student page was shut). The student only publishes while its page is
 * visible, so silence is the only signal the mirror has. A clock now marks the
 * stream stale after three missed heartbeats, and the next real message clears
 * it again.
 */

describe("review-37 mirror liveness: a Live claim has to expire", () => {
  it("waits before the first snapshot and is live as soon as one arrives", () => {
    const clock = new MirrorLivenessClock();
    expect(clock.state(10_000)).toBe("waiting");
    expect(clock.silentFor(10_000)).toBeNull();
    clock.noteMessage(10_000);
    expect(clock.state(10_000)).toBe("live");
    expect(clock.silentFor(10_400)).toBe(400);
  });

  it("goes stale at the documented threshold and not one beat earlier", () => {
    const clock = new MirrorLivenessClock();
    clock.noteMessage(1_000);
    expect(clock.state(1_000 + MIRROR_STALE_MS - 1)).toBe("live");
    expect(clock.state(1_000 + MIRROR_STALE_MS)).toBe("stale");
  });

  it("budgets more than three missed heartbeats, so a slow beat is not stale", () => {
    expect(MIRROR_STALE_MS).toBeGreaterThan(MIRROR_HEARTBEAT_MS * 3);
    // ...but still expires before a fourth beat could have been observed.
    expect(MIRROR_STALE_MS).toBeLessThan(MIRROR_HEARTBEAT_MS * 4);
  });

  it("never reports stale while heartbeats keep arriving", () => {
    const clock = new MirrorLivenessClock();
    let now = 0;
    for (let beat = 0; beat < 400; beat++) {
      now += MIRROR_HEARTBEAT_MS;
      clock.noteMessage(now);
      // Check the worst case in each beat window, just before the next beat.
      expect(clock.state(now + MIRROR_HEARTBEAT_MS - 1)).toBe("live");
    }
  });

  it("recovers to live after a late snapshot, so a reopened window reconnects", () => {
    const clock = new MirrorLivenessClock();
    clock.noteMessage(0);
    expect(clock.state(9_000)).toBe("stale");
    clock.noteMessage(9_100);
    expect(clock.state(9_100)).toBe("live");
    expect(MIRROR_LIVE_TEXT.startsWith("Live.")).toBe(true);
  });

  it("does not claim the student window is closed or that the document is current", () => {
    const text = mirrorStaleText(MIRROR_STALE_MS);
    expect(text).toContain("No updates from the student window");
    expect(text).toContain("last document received");
    expect(text).not.toMatch(/\bLive\b/);
    // A hidden or sleeping tab also stops beating, so the wording must stay
    // true for those cases: it reports silence, not a closed window.
    expect(text).not.toMatch(/closed|quit|exited/i);
    expect(mirrorStaleText(1_200)).toContain("1 second.");
    expect(mirrorStaleText(2_600)).toContain("3 seconds.");
  });

  it("ships a waiting status, never a live claim, before any message", () => {
    const wait = html.slice(html.indexOf('id="mirror-wait"'), html.indexOf('id="mirror-wait"') + 320);
    expect(wait).toContain('role="status"');
    expect(wait).not.toContain("Live.");
  });

  it("wires the watchdog to the same cadence as the student heartbeat", () => {
    expect(mainSource).toContain("mirrorLiveness.state(now)");
    expect(mainSource).toContain("mirrorStaleText(mirrorLiveness.silentFor(now) ?? 0)");
    expect(mainSource).toContain("}, MIRROR_HEARTBEAT_MS);");
    // The student side and the mirror side must not drift apart: the heartbeat
    // interval is written once, from the shared constant.
    // Pass 157: the beat used to be gated on `document.hidden`, so a student
    // window sitting behind the instructor's mirror stopped heartbeating and
    // the mirror announced silence while the student was alive (measured:
    // 3160 ms). Silence now means the student is gone, not backgrounded.
    expect(mainSource).toContain("window.setInterval(() => {\n    mirror.publish(mirrorMessage());\n  }, 800);");
    expect(mainSource).not.toContain("if (!document.hidden) mirror.publish");
  });
});
