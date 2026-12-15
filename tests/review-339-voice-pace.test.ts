/// <reference types="vite/client" />
// Pass 339 — owner priority is Voice configuration, already implemented in
// passes 309/319/327 (disabled masked #voice-api-key, disabled model field,
// unconnected status, echo-free server env placeholders). Live probing found
// the next barrier on that same path: the learner can ask for the voice
// status but cannot control pace by voice/typing, even though a Speech speed
// slider already exists. These tests pin the shared pace command end to end:
// parser -> clamped resolution -> the same settings patch the slider commits.
import { describe, expect, it } from "vitest";
import {
  commandLabel,
  parseVoiceInput,
  resolveSpeechSpeedCommand,
  type VoiceCommand,
} from "../src/ui/commands";
import { SPEECH_SPEED } from "../src/core/speech";
import { createAppState, reduce } from "../src/ui/app";
import { DEFAULT_SETTINGS, SETTINGS_KEY, readSettings, saveState, validateSettings } from "../src/ui/state";
import { helpRows } from "../src/ui/describe";
import mainSource from "../src/main.ts?raw";
import indexHtml from "../index.html?raw";

type SpeechSpeedCommand = Extract<VoiceCommand, { kind: "speech-speed" }>;

function parsedCommand(input: string): VoiceCommand {
  const parsed = parseVoiceInput(input);
  if (parsed.status !== "command") {
    throw new Error(`expected a command for "${input}", got status ${parsed.status}`);
  }
  return parsed.command;
}

function pace(input: string): SpeechSpeedCommand {
  const command = parsedCommand(input);
  if (command.kind !== "speech-speed") {
    throw new Error(`expected speech-speed for "${input}", got ${command.kind}`);
  }
  return command;
}

describe("review-339 voice pace commands (typed and spoken share one parser)", () => {
  it("steps faster and slower by the slider step", () => {
    for (const phrase of ["faster", "speak faster", "make it faster", "speed up", "speak a little faster", "increase speech speed"]) {
      expect(pace(phrase), phrase).toEqual({ kind: "speech-speed", mode: "faster" });
    }
    for (const phrase of ["slower", "slow down", "speak slower", "make it slower", "decrease the speech speed"]) {
      expect(pace(phrase), phrase).toEqual({ kind: "speech-speed", mode: "slower" });
    }
    expect(commandLabel(pace("speak faster"))).toBe("Speak faster");
    expect(commandLabel(pace("speak slower"))).toBe("Speak slower");
  });

  it("sets an absolute speed, including the 1.5 the slider offers", () => {
    // plainWords strips the decimal point ("1.5" -> "1 5"); the parser must
    // still recover the value a learner typed or that recognition returned.
    expect(pace("set speech speed to 1.5")).toEqual({ kind: "speech-speed", mode: "set", value: 1.5 });
    expect(pace("set speech speed to 1.5 times")).toEqual({ kind: "speech-speed", mode: "set", value: 1.5 });
    expect(pace("speak at 1.5 times")).toEqual({ kind: "speech-speed", mode: "set", value: 1.5 });
    expect(pace("speech speed 0.8")).toEqual({ kind: "speech-speed", mode: "set", value: 0.8 });
    expect(commandLabel(pace("set speech speed to 1.5"))).toBe("Set speech speed to 1.5 times");
  });

  it("returns to normal and can simply ask the current speed", () => {
    expect(pace("normal speed")).toEqual({ kind: "speech-speed", mode: "normal" });
    expect(pace("reset speech speed")).toEqual({ kind: "speech-speed", mode: "normal" });
    expect(pace("speech speed")).toEqual({ kind: "speech-speed", mode: "query" });
    expect(pace("what is the speech speed")).toEqual({ kind: "speech-speed", mode: "query" });
    expect(commandLabel(pace("normal speed"))).toBe("Set speech speed to normal");
    expect(commandLabel(pace("speech speed"))).toBe("Check speech speed");
  });

  it("clamps every outcome to the slider range instead of inventing new speeds", () => {
    const resolve = (input: string, current: number) => resolveSpeechSpeedCommand(pace(input), current);
    expect(resolve("speak faster", 1)).toBe(1.1);
    expect(resolve("speak slower", 1)).toBe(0.9);
    expect(resolve("speak faster", SPEECH_SPEED.max)).toBe(SPEECH_SPEED.max);
    expect(resolve("speak slower", SPEECH_SPEED.min)).toBe(SPEECH_SPEED.min);
    expect(resolve("set speech speed to 9", 1)).toBe(SPEECH_SPEED.max);
    expect(resolve("set speech speed to 0.1", 1)).toBe(SPEECH_SPEED.min);
    expect(resolve("normal speed", 1.8)).toBe(SPEECH_SPEED.default);
    expect(resolve("speech speed", 1.3)).toBe(1.3);
  });

  it("flows through the same settings patch as the slider, leaving the document untouched", () => {
    const state = createAppState({
      tree: undefined,
      cursorId: "row",
      settings: { ...DEFAULT_SETTINGS, speechSpeed: 1 },
    });
    const next = resolveSpeechSpeedCommand(pace("speak faster"), state.settings.speechSpeed);
    const result = reduce(state, { type: "settings", patch: { speechSpeed: next } });
    expect(result.state.settings.speechSpeed).toBe(1.1);
    expect(result.announcement?.text).toBe("Speech speed 1.1 times.");
    expect(result.state.tree).toEqual(state.tree);
    expect(result.state.cursor).toEqual(state.cursor);
  });

  it("executor wires the resolved value to that patch and reads back at a bound", () => {
    expect(mainSource).toContain('case "speech-speed"');
    expect(mainSource).toContain("resolveSpeechSpeedCommand(command, state.settings.speechSpeed)");
    expect(mainSource).toContain("patch: { speechSpeed: next }");
  });

  it("does not swallow neighbouring commands or dictate input", () => {
    expect(parsedCommand("read equation")).toEqual({ kind: "read", scope: "equation" });
    expect(parsedCommand("voice model status")).toEqual({ kind: "voice-status" });
    expect(parsedCommand("plot x squared minus four").kind).toBe("plot");
    expect(parseVoiceInput("x² − 4 = 0").status).toBe("dictate");
    // Whole-string anchored, like every other command: a longer sentence
    // that merely mentions speed is not silently executed.
    expect(parseVoiceInput("read equation faster").status).toBe("unknown");
  });

  it("is documented in help with the real range and no compression promise", () => {
    const rows = helpRows().filter((row) => row.keys.includes("speak faster"));
    expect(rows).toHaveLength(1);
    expect(rows[0].action).toContain("0.6 to 1.8");
    expect(rows[0].action).toContain("no sentence compression");
  });

  it("opens no client secret path and leaves the disabled masked panel intact", () => {
    expect(mainSource).not.toContain("VOICE_MODEL_API_KEY");
    const start = indexHtml.indexOf("voice-api-key");
    expect(start).toBeGreaterThan(-1);
    const panel = indexHtml.slice(start, indexHtml.indexOf("voice-model-id", start));
    expect(panel).toContain('type="password"');
    expect(panel).toContain("disabled");
    expect(panel).not.toContain("value=");
  });
});
