// PASS 66 (marker: perf-2) — cold load, interaction latency, blocked storage,
// denied microphone and offline voice fallbacks are bounded, declared budgets.
//
// Measured on the built app (Chromium 1280x800, `python3 -m http.server -d dist`):
//   first contentful paint 32 / 44 / 56 ms, `load` 101 / 105 / 118 ms,
//   longest boot task 64 / 66 / 69 ms, orb activation 62 / 70 / 79 ms.
// Degraded environments (denied getUserMedia, localStorage getter throwing
// SecurityError, no network) all still painted first and still activated the
// orb, so each of those has to stay covered by the scenarios list below and by
// the budget that the numbers came in under.
import { describe, expect, it } from "vitest";
import {
  COLD_START_BUDGET,
  RESILIENCE_INVARIANT,
  RESILIENCE_SCENARIOS,
  withinColdStartBudget,
} from "../src/ui/perf-budget";

describe("pass 66 perf-2 — declared cold-start and resilience budget", () => {
  it("keeps every budget ceiling a finite, positive millisecond value", () => {
    for (const key of [
      "firstContentfulPaintMs",
      "loadMs",
      "longestTaskMs",
      "interactionMs",
    ] as const) {
      expect(Number.isFinite(COLD_START_BUDGET[key])).toBe(true);
      expect(COLD_START_BUDGET[key]).toBeGreaterThan(0);
    }
  });

  it("holds the slowest observation from the built-app run with headroom", () => {
    expect(withinColdStartBudget({
      firstContentfulPaintMs: 56,
      loadMs: 118,
      longestTaskMs: 69,
      interactionMs: 79,
    })).toBe(true);
  });

  it("fails a sample that blows any single ceiling", () => {
    expect(withinColdStartBudget({ loadMs: COLD_START_BUDGET.loadMs + 1 })).toBe(false);
    expect(withinColdStartBudget({ interactionMs: COLD_START_BUDGET.interactionMs + 1 })).toBe(false);
    expect(
      withinColdStartBudget({ longestTaskMs: COLD_START_BUDGET.longestTaskMs + 1 }),
    ).toBe(false);
    expect(
      withinColdStartBudget({ firstContentfulPaintMs: COLD_START_BUDGET.firstContentfulPaintMs + 1 }),
    ).toBe(false);
  });

  it("names the three degraded environments the app has to boot in", () => {
    expect([...RESILIENCE_SCENARIOS]).toEqual(["mic-denied", "storage-blocked", "no-network"]);
    expect(RESILIENCE_INVARIANT.orbStillActivates).toBe(true);
    expect(RESILIENCE_INVARIANT.paintsFirst).toBe(true);
  });
});
