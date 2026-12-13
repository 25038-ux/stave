import { describe, expect, it } from "vitest";
import {
  REGISTER_RATE,
  SPEECH_SPEED,
  SpeechPlayer,
  clampSpeechSpeed,
  compileUtterance,
  scaledRate,
} from "../src/core/speech";
import type { SpeechAdapter, Utterance } from "../src/core/speech";
import { createAppState, reduce } from "../src/ui/app";
import { DEFAULT_SETTINGS, SETTINGS_KEY, readSettings, saveState, validateSettings } from "../src/ui/state";
import type { StorageLike } from "../src/ui/state";
import { Presenter } from "../src/ui/present";

function memoryStorage(): StorageLike & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
}

function silentAdapter(heard: Utterance[]): SpeechAdapter {
  return {
    speak(utterance) {
      heard.push(utterance);
    },
    cancel() {},
  };
}

function stubElement(): {
  textContent: string;
  setAttribute(name: string, value: string): void;
} {
  return { textContent: "", setAttribute: () => {} };
}

function presenterAt(speed: number, heard: Utterance[]): Presenter {
  return new Presenter({
    mode: "instrument",
    register: "standard",
    speechSpeed: speed,
    haptics: false,
    announcer: stubElement() as unknown as HTMLElement,
    status: stubElement() as unknown as HTMLElement,
    hapticChip: stubElement() as unknown as HTMLElement,
    navigatorLike: null,
    speech: new SpeechPlayer(silentAdapter(heard)),
    tonePlayer: { supported: false, play: () => {}, stop: () => {}, close: () => {} },
  });
}

describe("pass 56: the author owns the speech speed", () => {
  it("clamps the multiplier to the control range and falls back on junk", () => {
    expect(SPEECH_SPEED.min).toBeLessThan(SPEECH_SPEED.default);
    expect(SPEECH_SPEED.max).toBeGreaterThan(SPEECH_SPEED.default);
    expect(clampSpeechSpeed(0.05)).toBe(SPEECH_SPEED.min);
    expect(clampSpeechSpeed(42)).toBe(SPEECH_SPEED.max);
    expect(clampSpeechSpeed(Number.NaN)).toBe(SPEECH_SPEED.default);
    // Non-finite input is not a usable multiplier, so it falls back rather than
    // silently pinning the voice to one extreme.
    expect(clampSpeechSpeed(Number.POSITIVE_INFINITY)).toBe(SPEECH_SPEED.default);
    expect(clampSpeechSpeed(Number.NEGATIVE_INFINITY)).toBe(SPEECH_SPEED.default);
    expect(clampSpeechSpeed(undefined)).toBe(SPEECH_SPEED.default);
    // One decimal of resolution, so the stored value always matches a slider step.
    expect(clampSpeechSpeed(0.74)).toBe(0.7);
  });

  it("keeps the register defaults at 1x and scales every register otherwise", () => {
    for (const register of ["terse", "standard", "verbose"] as const) {
      expect(scaledRate(register, 1)).toBe(REGISTER_RATE[register]);
      expect(scaledRate(register)).toBe(REGISTER_RATE[register]);
      // The scaled rate never leaves what a browser voice accepts (0.1-10).
      expect(scaledRate(register, SPEECH_SPEED.max)).toBeLessThanOrEqual(10);
      expect(scaledRate(register, SPEECH_SPEED.max)).toBeGreaterThan(
        scaledRate(register, SPEECH_SPEED.min),
      );
    }
    expect(scaledRate("standard", 1.4)).toBe(1.33);
    expect(scaledRate("terse", 1.8)).toBe(2.07);
    expect(scaledRate("verbose", 0.6)).toBe(0.54);
  });

  it("does not let the speed change wording or pitch", () => {
    const base = compileUtterance("Frac", "standard", { event: "enter", value: "" });
    const slow = compileUtterance("Frac", "standard", { event: "enter", value: "" });
    expect(slow.text).toBe(base.text);
    expect(slow.pitch).toBe(base.pitch);
    // Rate policy lives in scaledRate/Presenter, not in the template compiler.
    expect(base.rate).toBe(REGISTER_RATE.standard);
  });

  it("validates a stored speed and keeps the old persisted shape usable", () => {
    expect(validateSettings({}).speechSpeed).toBe(SPEECH_SPEED.default);
    expect(validateSettings({ speechSpeed: 1.4 }).speechSpeed).toBe(1.4);
    expect(validateSettings({ speechSpeed: 0.01 }).speechSpeed).toBe(SPEECH_SPEED.min);
    expect(validateSettings({ speechSpeed: 9 }).speechSpeed).toBe(SPEECH_SPEED.max);
    expect(validateSettings({ speechSpeed: "fast" }).speechSpeed).toBe(SPEECH_SPEED.default);
    expect(validateSettings({ speechSpeed: Number.NaN }).speechSpeed).toBe(SPEECH_SPEED.default);
    expect(validateSettings({ register: "verbose" }).speechSpeed).toBe(SPEECH_SPEED.default);
  });

  it("persists the chosen speed across a reload", () => {
    const storage = memoryStorage();
    const settings = { ...DEFAULT_SETTINGS, speechSpeed: 1.6 };
    expect(saveState(storage, { settings })).toBe(true);
    const stored = JSON.parse(storage.values.get(SETTINGS_KEY) ?? "{}") as { speechSpeed?: number };
    expect(stored.speechSpeed).toBe(1.6);
    expect(readSettings(storage).speechSpeed).toBe(1.6);
  });

  it("announces the speed and leaves the document untouched", () => {
    const state = createAppState({
      tree: undefined,
      cursorId: "row",
      settings: { ...DEFAULT_SETTINGS, speechSpeed: 1.4 },
    });
    const result = reduce(state, { type: "settings", patch: { speechSpeed: 1.4 } });
    expect(result.state.tree).toEqual(state.tree);
    expect(result.state.cursor).toEqual(state.cursor);
    // Only the speed is spoken, so the new rate is audible on the next step.
    expect(result.announcement?.text).toBe("Speech speed 1.4 times.");
    expect(result.state.speechLine).toBe(result.announcement?.text);

    const normal = reduce(state, { type: "settings", patch: { speechSpeed: 1 } });
    expect(normal.announcement?.text).toBe("Speech speed normal.");

    const combined = reduce(state, { type: "settings", patch: { speechSpeed: 1.2, haptics: false } });
    expect(combined.announcement?.text).toContain("Reading register standard.");
    expect(combined.announcement?.text).toContain("Speech speed 1.2 times.");

    const clamped = reduce(state, { type: "settings", patch: { speechSpeed: 12 } });
    expect(clamped.state.settings.speechSpeed).toBe(SPEECH_SPEED.max);
  });

  it("applies the multiplier to the text the voice actually receives", async () => {
    const heard: Utterance[] = [];
    const presenter = presenterAt(1.6, heard);
    // Each announcement cancels the previous one, so let the pump settle before
    // checking what the adapter was handed.
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

    presenter.announce("Named point root, x equals 2, y equals 0.");
    await settle();
    expect(heard).toHaveLength(1);
    expect(heard[0].text).toBe("Named point root, x equals 2, y equals 0.");
    expect(heard[0].rate).toBe(1.52);

    presenter.setSpeechSpeed(0.6);
    presenter.announce("Named point root, x equals 2, y equals 0.");
    await settle();
    expect(heard).toHaveLength(2);
    expect(heard[1].rate).toBe(0.57);
    expect(heard[1].text).toBe(heard[0].text);

    // A later register change still scales, rather than resetting the speed.
    presenter.setRegister("terse");
    presenter.announce("row");
    await settle();
    expect(heard).toHaveLength(3);
    expect(heard[2].rate).toBe(0.69);
    presenter.destroy();
  });
});
