import type { NodeKind } from "./types";

/**
 * Haptic pattern data and feature detection.
 *
 * Pulse lengths are engineering defaults taken from the build specification,
 * not scientifically proven universal optima. The UI owns presentation; this
 * module only compiles typed data and guards platform support.
 */

export const HAPTIC_CLASSES = ["frac-bar", "sup", "group", "error", "intersection"] as const;

export type HapticClass = (typeof HAPTIC_CLASSES)[number];

export type HapticPattern = {
  /** Alternating on/off durations in `navigator.vibrate` form. */
  readonly pattern: readonly number[];
  /** Pulse durations only, in order, so a visual fallback can replay them. */
  readonly pulsesMs: readonly number[];
  readonly label: string;
};

export const HAPTIC_PATTERNS: Record<HapticClass, HapticPattern> = {
  "frac-bar": {
    pattern: [40],
    pulsesMs: [40],
    label: "fraction bar, one pulse",
  },
  sup: {
    pattern: [20, 20, 20],
    pulsesMs: [20, 20],
    label: "superscript, rising double pulse",
  },
  group: {
    pattern: [15, 15, 15, 15, 15],
    pulsesMs: [15, 15, 15],
    label: "grouping, triple pulse",
  },
  error: {
    pattern: [200],
    pulsesMs: [200],
    label: "error, long pulse",
  },
  intersection: {
    pattern: [10],
    pulsesMs: [10],
    label: "intersection, short tick",
  },
};

export type HapticFallback = {
  /** Visible glyph that can pulse on screen when vibration is unavailable. */
  glyph: string;
  /** Text alternative that names the pattern and duration. */
  text: string;
};

const FALLBACK_GLYPHS: Record<HapticClass, string> = {
  "frac-bar": "▬",
  sup: "⇗",
  group: "☰",
  error: "!",
  intersection: "✦",
};

export function fallbackForClass(cls: HapticClass): HapticFallback {
  const meta = HAPTIC_PATTERNS[cls];
  return {
    glyph: FALLBACK_GLYPHS[cls],
    text: `${meta.label}: ${meta.pulsesMs.join("/")} ms`,
  };
}

export function hapticForClass(cls: HapticClass): HapticCue {
  const meta = HAPTIC_PATTERNS[cls];
  return {
    class: cls,
    pattern: [...meta.pattern],
    pulsesMs: [...meta.pulsesMs],
    fallback: fallbackForClass(cls),
  };
}

/**
 * Structural node kinds that have a haptic class. Class choices are design
 * defaults; validation and graph events pass their own class explicitly.
 */
const NODE_HAPTIC_CLASS: Partial<Record<NodeKind, HapticClass | null>> = {
  Frac: "frac-bar",
  Sup: "sup",
  Sub: "sup",
  Group: "group",
  Root: "group",
  Delim: "group",
  // `State` (a phase such as (aq)) is content; the 200 ms error class fires only
  // from validation failures, which pass their class explicitly.
  State: null,
};

export type HapticCue = {
  class: HapticClass;
  pattern: number[];
  pulsesMs: number[];
  fallback: HapticFallback;
};

export function hapticForNode(kind: NodeKind): HapticCue | null {
  const cls = NODE_HAPTIC_CLASS[kind];
  return cls ? hapticForClass(cls) : null;
}

export type VibrationNavigator = {
  vibrate(pattern: number | number[]): boolean;
};

export type HapticSupport =
  | { available: true; reason: "supported" }
  | { available: false; reason: "no-navigator" | "unsupported" };

/**
 * Accepts a loose shape so callers can probe `navigator` in tests or in a
 * browser where `vibrate` may be absent.
 */
export function detectHapticSupport(
  navigatorLike?: { vibrate?: unknown } | null,
): HapticSupport {
  if (!navigatorLike) return { available: false, reason: "no-navigator" };
  if (typeof navigatorLike.vibrate !== "function") {
    return { available: false, reason: "unsupported" };
  }
  return { available: true, reason: "supported" };
}

/**
 * Fires one class when haptics are enabled and supported. Returns whether the
 * platform accepted the pattern; failures never throw into the UI.
 */
export function triggerHaptic(
  cls: HapticClass,
  navigatorLike: VibrationNavigator | null | undefined,
  enabled: boolean,
): boolean {
  if (!enabled) return false;
  if (!detectHapticSupport(navigatorLike).available || !navigatorLike) return false;
  try {
    return navigatorLike.vibrate([...HAPTIC_PATTERNS[cls].pattern]);
  } catch {
    return false;
  }
}

export const HAPTIC_STORAGE_KEY = "stave.haptics.enabled";

export type HapticStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

/** Defaults to enabled; only explicit opt-outs persist as disabled. */
export function readHapticPreference(storage?: HapticStorage | null): boolean {
  try {
    const raw = storage?.getItem(HAPTIC_STORAGE_KEY);
    if (raw === "false" || raw === "0" || raw === "off") return false;
    return true;
  } catch {
    return true;
  }
}

/** Best-effort persistence; returns the value the UI should display. */
export function writeHapticPreference(
  storage: HapticStorage | null | undefined,
  enabled: boolean,
): boolean {
  try {
    storage?.setItem(HAPTIC_STORAGE_KEY, enabled ? "true" : "false");
  } catch {
    // Private mode or blocked storage: keep the in-memory choice visible.
  }
  return enabled;
}
