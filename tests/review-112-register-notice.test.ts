import { describe, expect, it } from "vitest";
import { createAppState, reduce } from "../src/ui/app";
import { registerCycleAnnouncement } from "../src/ui/describe";
import { nextRegister } from "../src/core/speech";
import type { Register } from "../src/core/speech";

/**
 * Pass 112 regression: the V register key used to produce *two* spoken lines.
 *
 * V dispatched `{type: "settings", patch: { register }}`, whose reducer speaks
 * the six-fact readout ("Reading register verbose. Announcements instrument.
 * Speech speed normal. Haptics on. Reduced motion off."), and then announced
 * "Verbose register. <node>" separately. A listener heard the readout and then
 * the cycle sentence, and because `apply()` writes the status line from the
 * *action's* announcement, the visible status kept the readout while the speech
 * line and the instructor mirror showed the cycle sentence.
 *
 * The contract these tests pin: the settings action carries at most one line,
 * that line is the announcement, and `speechLine` is the same string, so the
 * status line, the live region/voice and the mirror cannot disagree.
 */

const sixFactReadout = (s: ReturnType<typeof createAppState>): string =>
  `Reading register ${s.settings.register}.`;

describe("review 112: one announcement per settings change", () => {
  it("speaks only the caller's line when a notice is supplied", () => {
    const state = createAppState();
    const line = "Verbose register. row begins. at the root. Path: row.";
    const result = reduce(state, {
      type: "settings",
      patch: { register: "verbose" },
      notice: line,
    });

    expect(result.announcement?.text).toBe(line);
    // Status is written from announcement.text by apply(); the mirror and the
    // speech line read speechLine. Both must be the same sentence.
    expect(result.state.speechLine).toBe(result.announcement?.text);
    // The old double-speak showed up as readout words inside the same line.
    expect(result.announcement?.text).not.toContain("Haptics");
    expect(result.announcement?.text).not.toContain("Announcements");
    expect(result.state.settings.register).toBe("verbose");
  });

  it("emits exactly one announcement per action, never a queued second", () => {
    const state = createAppState();
    const result = reduce(state, {
      type: "settings",
      patch: { register: nextRegister(state.settings.register) },
      notice: registerCycleAnnouncement(state.tree, state.cursor, "verbose"),
    });
    // A settings change transitions once. Two utterances came from main.ts
    // calling announce() again after apply(), not from the reducer.
    const texts = [result.announcement?.text].filter((t): t is string => typeof t === "string");
    expect(texts).toHaveLength(1);
    expect(texts[0]).toBe(registerCycleAnnouncement(state.tree, state.cursor, "verbose"));
  });

  it("keeps validating the register even when a notice rides along", () => {
    const state = createAppState();
    const result = reduce(state, {
      type: "settings",
      patch: { register: "shout" as never },
      notice: "Register changed.",
    });
    // A malformed value still falls back to the documented default.
    expect(result.state.settings.register).toBe("standard");
    expect(result.announcement?.text).toBe("Register changed.");
  });

  it("ignores a blank or non-string notice instead of silencing the status", () => {
    const state = createAppState();
    const notices: unknown[] = ["", "   ", undefined, null, 42];
    for (const notice of notices) {
      const result = reduce(state, {
        type: "settings",
        patch: { register: "verbose" },
        notice: notice as string | undefined,
      });
      expect(result.announcement?.text).toBe(sixFactReadout(result.state) + " Announcements instrument. Speech speed normal. Haptics on. Reduced motion off.");
      expect(result.state.speechLine).toBe(result.announcement?.text);
    }
  });

  it("still speaks the full readout for panel changes that pass no notice", () => {
    const state = createAppState();
    // The register radio group and the other settings controls rely on the
    // six-fact readout; only V supplies its own sentence.
    const combined = reduce(state, {
      type: "settings",
      patch: { speechSpeed: 1.2, haptics: false },
    });
    expect(combined.announcement?.text).toContain("Reading register standard.");
    expect(combined.announcement?.text).toContain("Speech speed 1.2 times.");
    expect(combined.state.speechLine).toBe(combined.announcement?.text);

    const speedOnly = reduce(state, { type: "settings", patch: { speechSpeed: 1 } });
    expect(speedOnly.announcement?.text).toBe("Speech speed normal.");
  });

  it("names the new register for every step of the V cycle", () => {
    let state = createAppState();
    const heard: string[] = [];
    for (const expected of ["verbose", "terse", "standard"] as Register[]) {
      const register = nextRegister(state.settings.register);
      expect(register).toBe(expected);
      const line = registerCycleAnnouncement(state.tree, state.cursor, register);
      const result = reduce(state, { type: "settings", patch: { register }, notice: line });
      expect(result.state.settings.register).toBe(register);
      expect(result.announcement?.text?.startsWith(`${register[0].toUpperCase()}${register.slice(1)} register.`)).toBe(true);
      expect(result.state.speechLine).toBe(result.announcement?.text);
      heard.push(result.announcement?.text ?? "");
      state = result.state;
    }
    // Three distinct sentences for three registers: the listener never hears
    // the same wording twice while comparing.
    expect(new Set(heard).size).toBe(3);
  });
});
