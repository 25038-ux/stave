import { describe, expect, it } from "vitest";
import { NODE_KINDS } from "../src/core/types";
import {
  HAPTIC_CLASSES,
  HAPTIC_PATTERNS,
  HAPTIC_STORAGE_KEY,
  detectHapticSupport,
  fallbackForClass,
  hapticForNode,
  readHapticPreference,
  triggerHaptic,
  writeHapticPreference,
  type HapticClass,
  type VibrationNavigator,
} from "../src/core/haptic";

describe("haptic pattern data", () => {
  it("defines all five classes", () => {
    expect(HAPTIC_CLASSES).toEqual(["frac-bar", "sup", "group", "error", "intersection"]);
    for (const cls of HAPTIC_CLASSES) {
      expect(HAPTIC_PATTERNS[cls].pattern.length).toBeGreaterThan(0);
      expect(HAPTIC_PATTERNS[cls].pulsesMs.length).toBeGreaterThan(0);
    }
  });

  it("matches the spec pulse shapes", () => {
    expect(HAPTIC_PATTERNS["frac-bar"].pulsesMs).toEqual([40]);
    expect(HAPTIC_PATTERNS.sup.pulsesMs).toEqual([20, 20]);
    expect(HAPTIC_PATTERNS.group.pulsesMs).toEqual([15, 15, 15]);
    expect(HAPTIC_PATTERNS.error.pulsesMs).toEqual([200]);
    expect(HAPTIC_PATTERNS.intersection.pulsesMs).toEqual([10]);
  });

  it("alternates pulses and gaps in navigator.vibrate form", () => {
    expect(HAPTIC_PATTERNS["frac-bar"].pattern).toEqual([40]);
    expect(HAPTIC_PATTERNS.sup.pattern).toEqual([20, 20, 20]);
    expect(HAPTIC_PATTERNS.group.pattern).toEqual([15, 15, 15, 15, 15]);
    expect(HAPTIC_PATTERNS.error.pattern).toEqual([200]);
    expect(HAPTIC_PATTERNS.intersection.pattern).toEqual([10]);
  });

  it("maps known node kinds to classes and unknown kinds to null", () => {
    expect(hapticForNode("Frac")?.class).toBe("frac-bar");
    expect(hapticForNode("Sup")?.class).toBe("sup");
    expect(hapticForNode("Group")?.class).toBe("group");
    // Phase states are content, not errors; the 200 ms error buzz is reserved for validation.
    expect(hapticForNode("State")).toBeNull();
    expect(hapticForNode("Term")).toBeNull();
  });
});

describe("feature detection and fallback", () => {
  it("detects a vibrate-capable navigator", () => {
    const nav: VibrationNavigator = { vibrate: () => true };
    expect(detectHapticSupport(nav)).toEqual({ available: true, reason: "supported" });
  });

  it("reports missing or non-function vibration without throwing", () => {
    expect(detectHapticSupport(undefined)).toEqual({ available: false, reason: "no-navigator" });
    expect(detectHapticSupport({})).toEqual({ available: false, reason: "unsupported" });
    expect(detectHapticSupport({ vibrate: 42 as unknown as () => boolean })).toEqual({
      available: false,
      reason: "unsupported",
    });
  });

  it("provides a visible and textual fallback for every class", () => {
    for (const cls of HAPTIC_CLASSES) {
      const fallback = fallbackForClass(cls);
      expect(fallback.glyph.length).toBeGreaterThan(0);
      expect(fallback.text.length).toBeGreaterThan(0);
    }
    expect(fallbackForClass("frac-bar").text).toContain("40");
    expect(fallbackForClass("error").text).toContain("200");
  });

  it("fires only when enabled and supported", () => {
    const calls: Array<number | number[]> = [];
    const nav: VibrationNavigator = {
      vibrate: (p) => {
        calls.push(p);
        return true;
      },
    };
    expect(triggerHaptic("sup", nav, true)).toBe(true);
    expect(triggerHaptic("sup", nav, false)).toBe(false);
    expect(triggerHaptic("sup", undefined, true)).toBe(false);
    expect(calls).toEqual([HAPTIC_PATTERNS.sup.pattern]);
  });
});

describe("persisted toggle", () => {
  const storage = () => {
    const map = new Map<string, string>();
    return {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
    };
  };

  it("defaults to enabled and round-trips a disabled choice", () => {
    const s = storage();
    expect(readHapticPreference(s)).toBe(true);
    expect(writeHapticPreference(s, false)).toBe(false);
    expect(readHapticPreference(s)).toBe(false);
    expect(s.getItem(HAPTIC_STORAGE_KEY)).toBe("false");
  });

  it("survives unavailable or throwing storage", () => {
    expect(readHapticPreference(undefined)).toBe(true);
    expect(writeHapticPreference(undefined, false)).toBe(false);
    const throwing = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readHapticPreference(throwing)).toBe(true);
    expect(writeHapticPreference(throwing, false)).toBe(false);
  });
});

describe("haptic compiler", () => {
  it("returns typed pattern data the UI can render", () => {
    const data = hapticForNode("Frac");
    expect(data?.class).toBe<HapticClass>("frac-bar");
    expect(data?.pattern).toEqual([40]);
    expect(data?.fallback.glyph).toBeTruthy();
  });
});

describe("haptic boundaries", () => {
  it("covers every node kind with either a valid class or an explicit null", () => {
    for (const kind of NODE_KINDS) {
      const cue = hapticForNode(kind);
      if (cue) expect(HAPTIC_CLASSES).toContain(cue.class);
      else expect(cue).toBeNull();
    }
  });

  it("returns false when vibration is refused or throws", () => {
    expect(triggerHaptic("group", { vibrate: () => false }, true)).toBe(false);
    expect(
      triggerHaptic(
        "group",
        {
          vibrate: () => {
            throw new Error("denied");
          },
        },
        true,
      ),
    ).toBe(false);
  });

  it("does not mutate stored pattern arrays when firing", () => {
    const before = [...HAPTIC_PATTERNS.sup.pattern];
    const nav: VibrationNavigator = {
      vibrate: (p) => {
        if (Array.isArray(p)) p.push(999);
        return true;
      },
    };
    triggerHaptic("sup", nav, true);
    expect(HAPTIC_PATTERNS.sup.pattern).toEqual(before);
  });

  it("parses only explicit false values as disabled", () => {
    const make = (value: string | null) => ({
      getItem: () => value,
      setItem: () => {},
    });
    expect(readHapticPreference(make("true"))).toBe(true);
    expect(readHapticPreference(make("nonsense"))).toBe(true);
    expect(readHapticPreference(make("0"))).toBe(false);
    expect(readHapticPreference(make("off"))).toBe(false);
  });
});
