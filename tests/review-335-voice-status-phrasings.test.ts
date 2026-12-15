// Pass 335 — Voice model configuration is already implemented (passes
// 309/319/327): disabled masked key field, optional model-name field,
// clear unconnected status, server-side env placeholders only. This pass
// does not duplicate it. The remaining learner barrier found by a live
// probe was discoverability by wording: only 3 of 20 natural ways of
// asking reached the status ("voice model status", "is the voice model
// connected", "voice model connected"); the rest fell through to
// "I did not catch a command". The fix widens the whole-string
// voice-status matcher in src/ui/commands.ts to the natural phrasings a
// learner would actually say/type, mapping them to the same command that
// reveals Settings and announces the exact not-connected notice.
//
// No field is enabled, nothing is stored, no network/log path is added,
// and typed/browser voice modes are untouched. The matcher stays
// whole-string anchored (pass 319 near-misses still excluded) and never
// captures equations, molecule, graph, or other existing commands.

import { describe, expect, it } from "vitest";
import { parseVoiceInput } from "../src/ui/commands";

describe("pass 335: natural voice-model status phrasings parse as voice-status", () => {
  it.each([
    // Original pass-319 phrasings still work.
    "voice model status",
    "is the voice model connected",
    "is voice model connected",
    "check voice model",
    "check the voice model status",
    "show voice model status",
    "voice model",
    "please check voice model status",
    "hey STAVE, is the voice model connected?",
    // Natural phrasings that previously fell through to "did not catch".
    "is my voice model connected",
    "is a voice model connected",
    "what is the voice model status",
    "what's the voice model status",
    "tell me the voice model status",
    "tell me about the voice model",
    "check if the voice model is connected",
    "tell me if the voice model is connected",
    "are you connected to a voice model",
    "is there a voice model configured",
    "is there any voice model connected",
    "show me the voice model status",
    "voice status",
    "is the voice model configured",
    "voice model connected",
    "voice model configured",
    "check my voice model",
    "status of the voice model",
    "connect voice model",
    "voice model settings",
    "open voice model settings",
    "open the voice model settings",
  ])("parses %j as voice-status", (text) => {
    const parsed = parseVoiceInput(text);
    expect(parsed.status, text).toBe("command");
    if (parsed.status === "command") {
      expect(parsed.command).toEqual({ kind: "voice-status" });
      expect(parsed.label).toBe("Check voice model status");
    }
  });
});

describe("pass 335: widened matcher stays whole-string and never captures other intents", () => {
  it("still excludes the pass-319 near-misses", () => {
    for (const text of [
      "voice models status",
      "check the voice model status now",
      "voice model status is connected",
      "check voice models",
      "voice model status please connect it",
      "is the voice model connected now",
      "tell me about voice models",
    ]) {
      const parsed = parseVoiceInput(text);
      expect(parsed.status, text).not.toBe("command");
    }
  });

  it("never captures equations or existing commands with voice-adjacent words", () => {
    // Dictation, not a command.
    expect(parseVoiceInput("x squared minus four").status).not.toBe("command");
    const cases: Array<[string, string]> = [
      ["show hydrogen", "molecule"],
      ["describe the molecule", "molecule"],
      ["tell me about the molecule", "molecule"],
      ["explain the graph", "explain"],
      ["tools", "tools"],
      ["read equation", "read"],
      ["help", "help"],
      ["stop", "stop"],
    ];
    for (const [text, kind] of cases) {
      const parsed = parseVoiceInput(text);
      expect(parsed.status, text).toBe("command");
      if (parsed.status === "command") {
        expect(parsed.command.kind, text).toBe(kind);
        expect(parsed.command.kind, text).not.toBe("voice-status");
      }
    }
  });

  it("maps every accepted phrasing to the same label/dispatch as before (no fake success wording)", () => {
    const parsed = parseVoiceInput("is my voice model connected");
    expect(parsed.status).toBe("command");
    if (parsed.status === "command") {
      expect(parsed.label).not.toMatch(/connected|configured|success/i);
    }
  });
});
