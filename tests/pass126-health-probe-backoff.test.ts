import { describe, expect, it } from "vitest";

// pass 126 (marker: perf-2): measured in the built app (static dist preview),
// every cold load fires GET /health and loses it to a 404, then retries every
// 10 s forever. A same-origin answer that is not ok (404) or not JSON will
// never turn into "ready", so the probe must back off instead of hammering
// the server and re-failing on every idle tab.
import SOURCE from "../src/ui/model-setup.ts?raw";

describe("pass 126: offline / static-host /health probe backs off", () => {
  it("keeps the 30 s cadence only for a ready proxy and backs off after misses", () => {
    expect(SOURCE).toMatch(/const PROBE_BACKOFF_MAX_MS\s*=\s*60_000/);
    // a ready proxy still polls every 30 s; a miss uses the growing backoff.
    expect(SOURCE).toMatch(/ready\s*\?\s*30_000\s*:\s*misses\s*>\s*0\s*\?\s*Math\.min\([^)]*PROBE_BACKOFF_MAX_MS\)/);
    expect(SOURCE).toMatch(/misses\s*\+=\s*1/);
    expect(SOURCE).toMatch(/misses\s*=\s*0/);
  });

  it("does not treat a 404 or non-JSON answer as a ready voice pipeline", () => {
    expect(SOURCE).toMatch(/response\.ok \? response\.json\(\) : null/);
    expect(SOURCE).toContain('body?.status === "ready"');
  });
});
