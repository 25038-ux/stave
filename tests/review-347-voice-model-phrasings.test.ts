// Pass 347 — Voice configuration is already implemented (passes
// 309/319/327/335): Settings > Voice model ships a disabled, masked,
// empty #voice-api-key, a disabled optional model-name field and the
// plain "Not connected" status; README documents empty server-side
// VOICE_MODEL_API_KEY / VOICE_MODEL_ID placeholders. A live Chromium
// probe (1280x800, 390x844, 320x700) verified that the known phrase
// reveals Settings, scrolls the Voice model fieldset into view, keeps
// focus on #voice-text, and announces the exact notice — but 23 of 27
// further natural phrasings still fell through to "I did not catch".
// This pass does not duplicate the panel: it widens only the
// whole-string voice-status matcher in src/ui/commands.ts to those
// phrasings, mapping them to the identical command/notice.
//
// No field is enabled, no key is entered/stored/logged, no network is
// used, and typed/browser voice modes are untouched. The matcher stays
// whole-string anchored, so near-misses, equations and other commands
// are never captured.

// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseVoiceInput } from "../src/ui/commands";

const commandsTs = readFileSync(new URL("../src/ui/commands.ts", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");

/** The pass-347 matcher block only — secret-path assertions must not leak in from neighbours. */
function pass347Block(): string {
  const at = commandsTs.indexOf("// Pass 347:");
  expect(at).toBeGreaterThan(-1);
  const end = commandsTs.indexOf("// Pass 339:", at);
  expect(end).toBeGreaterThan(at);
  return commandsTs.slice(at, end);
}

describe("pass 347: natural voice-settings phrasings parse as voice-status", () => {
  it.each([
    "voice settings",
    "configure voice model",
    "voice model api key",
    "what is the voice model",
    "is voice connected",
    "is the voice model on",
    "enable voice model",
    "set up voice model",
    "set up a voice model",
    "voice model setup",
    "setup voice model",
    "voice setup",
    "show voice settings",
    "check voice settings",
    "voice api key",
    "open voice settings",
    "show me voice settings",
    "voice model not connected",
    "connect to voice model",
    "voice model configuration",
    "configure the voice model",
    "how do I configure voice model",
    "where are voice settings",
    // Pass-335 phrasings still work through the same command.
    "voice model status",
    "is my voice model connected",
    "tell me about the voice model",
  ])("parses %j as voice-status", (text) => {
    const parsed = parseVoiceInput(text);
    expect(parsed.status, text).toBe("command");
    if (parsed.status === "command") {
      expect(parsed.command).toEqual({ kind: "voice-status" });
      expect(parsed.label).toBe("Check voice model status");
    }
  });
});

describe("pass 347: matcher stays whole-string and never captures other intents", () => {
  it("excludes near-misses with trailing, plural or extra words", () => {
    for (const text of [
      "voice settings now",
      "configure voice model now",
      "voice model api key is present",
      "setup voice models",
      "show voice setting",
      "is voice connected now",
      "connect voice models",
      "voice models setup",
      "what is the voice model doing",
      "where are voices settings",
      "voice setup microphone",
      "voice model setup is done",
    ]) {
      const parsed = parseVoiceInput(text);
      expect(parsed.status, text).not.toBe("command");
      if (parsed.status === "command") {
        expect(parsed.command.kind, text).not.toBe("voice-status");
      }
    }
  });

  it("never captures equations or existing commands", () => {
    expect(parseVoiceInput("x squared minus four").status).not.toBe("command");
    const cases: Array<[string, string]> = [
      ["read equation", "read"],
      ["show hydrogen", "molecule"],
      ["tell me about the molecule", "molecule"],
      ["explain the graph", "explain"],
      ["tools", "tools"],
      ["help", "help"],
      ["stop", "stop"],
    ];
    for (const [text, kind] of cases) {
      const parsed = parseVoiceInput(text);
      expect(parsed.status, text).toBe("command");
      if (parsed.status === "command") {
        expect(parsed.command.kind, text).toBe(kind);
      }
    }
  });

  it("keeps the spoken label free of any fake-success wording", () => {
    for (const text of ["configure voice model", "voice model api key", "is voice connected"]) {
      const parsed = parseVoiceInput(text);
      expect(parsed.status, text).toBe("command");
      if (parsed.status === "command") {
        expect(parsed.label).not.toMatch(/connected|configured|success|enabled/i);
      }
    }
  });
});

describe("pass 347: no secret path is introduced", () => {
  it("the new matcher names no key field, env var, storage or network", () => {
    const block = pass347Block();
    expect(block).not.toContain("voice-api-key");
    expect(block).not.toContain("VOICE_MODEL");
    expect(block).not.toMatch(/\bfetch\s*\(/);
    expect(block).not.toMatch(/XMLHttpRequest|WebSocket|sendBeacon/);
    expect(block).not.toMatch(/localStorage|sessionStorage|saveState/);
    expect(block).not.toMatch(/\bvalue\b/);
  });

  it("README still documents both env placeholders as empty and server-side only", () => {
    expect(readme).toContain("VOICE_MODEL_API_KEY=\n");
    expect(readme).toContain("VOICE_MODEL_ID=\n");
    expect(readme).not.toMatch(/VOICE_MODEL_API_KEY=\S/);
    expect(readme).not.toMatch(/VOICE_MODEL_ID=\S/);
  });
});
