import { describe, expect, it } from "vitest";
import { parseFluidSpeechInput } from "../src/ui/fluid-speech";
import { resolveSpeechSpeedCommand } from "../src/ui/commands";
import { routeAnnouncement, SPEECH_SPEED } from "../src/core/speech";
import mainSource from "../src/main.ts?raw";
import indexHtml from "../index.html?raw";

describe("review-383 fluid speech (#fluid-speech)", () => {
  it("correction interrupts and replaces the last line, with or without a cue word", () => {
    expect(parseFluidSpeechInput("correction: x squared minus four")).toEqual({ kind: "correction", text: "x squared minus four" });
    expect(parseFluidSpeechInput("actually x squared minus four")).toEqual({ kind: "correction", text: "x squared minus four" });
    expect(parseFluidSpeechInput("no, x plus two")).toEqual({ kind: "correction", text: "x plus two" });
    expect(parseFluidSpeechInput("x squared plus one")).toEqual({ kind: "correction", text: "x squared plus one" });
    expect(parseFluidSpeechInput("   ")).toMatchObject({ kind: "unknown" });
  });
  it("typed parity: repeat, slower and stop are the same intents the buttons fire", () => {
    expect(parseFluidSpeechInput("repeat")).toEqual({ kind: "repeat" });
    expect(parseFluidSpeechInput("slower")).toEqual({ kind: "slower" });
    expect(parseFluidSpeechInput("stop")).toEqual({ kind: "stop" });
    expect(parseFluidSpeechInput("slow down")).toEqual({ kind: "slower" });
  });
  it("slower steps by the slider step and clamps at the floor", () => {
    expect(resolveSpeechSpeedCommand({ kind: "speech-speed", mode: "slower" }, 1)).toBe(0.9);
    expect(resolveSpeechSpeedCommand({ kind: "speech-speed", mode: "slower" }, SPEECH_SPEED.min)).toBe(SPEECH_SPEED.min);
  });
  it("screen-reader mode routes to the live region only: no browser speech, so no feedback loop", () => {
    expect(routeAnnouncement("screen-reader", "corrected line")).toEqual({ browserSpeechText: null, liveRegionText: "corrected line" });
    expect(routeAnnouncement("instrument", "corrected line").browserSpeechText).toBe("corrected line");
    expect(routeAnnouncement("off", "corrected line")).toEqual({ browserSpeechText: null, liveRegionText: null });
  });
  it("is wired in Tools with one announce/stop path and empty server voice placeholders intact", () => {
    expect(indexHtml).toContain('id="fluid-speech"');
    expect(indexHtml).toContain('id="fluid-speech-correction-input"');
    expect(mainSource).toContain("bindFluidSpeechControls");
    expect(mainSource).toContain("parseFluidSpeechInput");
    expect(mainSource).toContain("announceVisible(intent.text)");
    expect(mainSource).toContain("stopAudio()");
    expect(indexHtml).toContain('id="voice-api-key"');
    expect(mainSource).not.toContain("VOICE_MODEL");
  });
});
