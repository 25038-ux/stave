import { describe, expect, it } from "vitest";
import mainSource from "../src/main.ts?raw";
import { MIRROR_HEARTBEAT_MS, MIRROR_STALE_MS, MirrorLivenessClock } from "../src/ui/mirror";

/**
 * Pass 157 (instructor mirror). Measured defect, headless Chromium, two real
 * pages: while the student window was backgrounded -- the ordinary state when
 * the instructor has the mirror in front -- the mirror showed "No updates from
 * the student window for 3 seconds. Showing the last document received; reopen
 * or focus the student window to reconnect." at 3160 ms, although the student
 * page was alive and one keystroke afterwards put the mirror back to "Live" in
 * 3 ms. Cause: the 800 ms student heartbeat was wrapped in `if
 * (!document.hidden)`, so silence conflated "student is gone" with "student is
 * behind the mirror". The beat now continues while hidden; the stale wording
 * stays honest for a closed or throttled window because it reports silence.
 */

/** The student heartbeat block as shipped: the last publish sits in one interval. */
function heartbeatBody(): string {
  const publishAt = mainSource.lastIndexOf("mirror.publish(mirrorMessage())");
  expect(publishAt).toBeGreaterThan(-1);
  const start = mainSource.lastIndexOf("window.setInterval(() => {", publishAt);
  expect(start).toBeGreaterThan(-1);
  const end = mainSource.indexOf("}, 800);", start);
  expect(end).toBeGreaterThan(start);
  return mainSource.slice(start, end + "}, 800);".length);
}

describe("review-157 mirror heartbeat: a backgrounded student still beats", () => {
  it("does not gate the heartbeat on page visibility", () => {
    const body = heartbeatBody();
    expect(body).toContain("mirror.publish(mirrorMessage())");
    expect(body).not.toMatch(/document\.hidden|visibilityState/);
  });

  it("keeps the shared 800 ms cadence in one place", () => {
    expect(MIRROR_HEARTBEAT_MS).toBe(800);
    expect(heartbeatBody()).toContain("}, 800);");
  });

  it("stays live over a backgrounded stretch, so the mirror never cries wolf", () => {
    // A hidden student still posts every beat; the mirror clock must therefore
    // never reach "stale" across a five-minute background stretch.
    const clock = new MirrorLivenessClock();
    let now = 0;
    clock.noteMessage(now);
    for (let beat = 0; beat < 376; beat++) {
      now += MIRROR_HEARTBEAT_MS;
      clock.noteMessage(now);
      expect(clock.state(now + MIRROR_HEARTBEAT_MS - 1)).toBe("live");
      expect(clock.silentFor(now)).toBe(0);
    }
    expect(now).toBeGreaterThan(5 * 60 * 1000);
  });

  it("still expires when the beats really stop", () => {
    const clock = new MirrorLivenessClock();
    clock.noteMessage(0);
    expect(clock.state(MIRROR_STALE_MS - 1)).toBe("live");
    expect(clock.state(MIRROR_STALE_MS)).toBe("stale");
  });
});
