// Pass 309 — Voice model settings placeholder.
//
// The owner priority asks for Settings > Voice model with the marker
// #voice-api-key: an accessible, disabled, empty masked key field, an
// optional model name, and a clear unconnected status. This pass is a
// disconnected placeholder by design (see /control/learning.md:
// "Voice key fields remain disconnected until server configuration").
//
// Non-negotiables pinned here:
//  - the key field is disabled + password-masked + empty (no value attr),
//    labelled, and described by the status line;
//  - the status is plain text saying Not connected — never a live region
//    and never a fake success ("Connected", "configured" as success, etc.);
//  - no client secret path exists: src/ never mentions the key id or the
//    env names, validateSettings/saveState drop injected voice-key fields,
//    and there is no fetch/XHR/WebSocket/beacon/console logging of a key;
//  - the existing typed and browser voice modes stay intact and enabled;
//  - README documents VOICE_MODEL_API_KEY / VOICE_MODEL_ID as empty
//    server-side-only placeholders.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import type { StorageLike } from "../src/ui/state";
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  readSettings,
  saveState,
  validateSettings,
} from "../src/ui/state";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");

function memoryStorage(): StorageLike & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
}

/** The settings panel slice: from its opening tag to the mirror section. */
function settingsPanel(): string {
  const start = html.indexOf('id="settings-panel"');
  const end = html.indexOf('id="mirror-section"');
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return html.slice(start, end);
}

/** The opening tag of the element carrying `id`, attributes included. */
function openingTag(source: string, id: string): string {
  const at = source.indexOf(`id="${id}"`);
  expect(at, `element #${id}`).toBeGreaterThan(-1);
  const open = source.lastIndexOf("<", at);
  const close = source.indexOf(">", at);
  expect(open).toBeGreaterThan(-1);
  expect(close).toBeGreaterThan(at);
  return source.slice(open, close + 1);
}

function srcFiles(): { path: string; text: string }[] {
  const srcDir = new URL("../src/", import.meta.url);
  return (readdirSync(srcDir, { recursive: true }) as string[])
    .map((path) => path.replace(/\\/g, "/"))
    .filter((path) => path.endsWith(".ts"))
    .map((path) => ({
      path,
      text: readFileSync(new URL(path, srcDir), "utf8"),
    }));
}

function allSrcTs(): string {
  const files = srcFiles();
  expect(files.length).toBeGreaterThan(10);
  return files.map((file) => file.text).join(String.fromCharCode(10));
}

describe("pass 309: Settings > Voice model placeholder exists and is disconnected", () => {
  it("puts a Voice model fieldset inside the settings panel", () => {
    const panel = settingsPanel();
    expect(panel).toContain("<legend>Voice model</legend>");
    expect(panel).toContain('id="voice-api-key"');
    expect(panel).toContain('id="voice-model-id"');
    expect(panel).toContain('id="voice-model-status"');
  });

  it("has a disabled, masked, empty, labelled API key field (#voice-api-key)", () => {
    const panel = settingsPanel();
    const tag = openingTag(panel, "voice-api-key");
    expect(tag).toMatch(/type="password"/);
    expect(tag).toMatch(/\bdisabled\b/);
    expect(tag).toMatch(/autocomplete="off"/);
    expect(tag).toMatch(/aria-describedby="voice-model-status"/);
    // Empty: no value attribute at all, so nothing is shipped or restored.
    expect(tag).not.toMatch(/\bvalue\s*=/);
    // Exactly one such field — the marker is unambiguous.
    expect(panel.match(/id="voice-api-key"/g)).toHaveLength(1);
    expect(panel).toMatch(/<label\s+for="voice-api-key">[^<]*<\/label>/);
    expect(panel).toContain('for="voice-api-key"');
  });

  it("has a disabled, empty, labelled optional model name field", () => {
    const panel = settingsPanel();
    const tag = openingTag(panel, "voice-model-id");
    expect(tag).toMatch(/type="text"/);
    expect(tag).toMatch(/\bdisabled\b/);
    expect(tag).toMatch(/placeholder="[^"]*[Mm]odel name[^"]*"/);
    expect(tag).not.toMatch(/\bvalue\s*=/);
    expect(panel).toMatch(/<label\s+for="voice-model-id">[^<]*<\/label>/);
  });

  it("states a clear unconnected status in plain text, not a live region or fake success", () => {
    const panel = settingsPanel();
    const statusTag = openingTag(panel, "voice-model-status");
    expect(statusTag).not.toMatch(/aria-live/);
    expect(statusTag).not.toMatch(/role="status"/);
    expect(statusTag).not.toMatch(/role="alert"/);
    const at = panel.indexOf('id="voice-model-status"');
    const text = panel.slice(at, panel.indexOf("</p>", at));
    expect(text).toContain("Not connected");
    expect(text).toContain("no voice model is configured");
    expect(text).toContain("Typed commands and browser speech");
    // No counterfeit success anywhere in the fieldset.
    const fieldset = panel.slice(
      panel.indexOf("<legend>Voice model</legend>"),
      panel.indexOf("</fieldset>", panel.indexOf("<legend>Voice model</legend>")),
    );
    // No bare "Connected —" success claim: the only occurrence allowed is
    // inside the negated "Not connected —" status asserted above.
    expect(fieldset.replace(/Not connected/gi, "")).not.toMatch(/connected\s*[—-]/i);
    expect(fieldset).not.toContain("✓");
    expect(fieldset.toLowerCase()).not.toContain("successfully connected");
  });

  it("styles the masked field and its disabled state", () => {
    expect(css).toContain('input[type="password"]');
    expect(css).toMatch(/\.voice-model-field input:disabled\s*\{[^}]*cursor:\s*not-allowed/);
    expect(css).toMatch(/\.voice-model-field input:disabled\s*\{[^}]*opacity:/);
    expect(css).toContain(".voice-model-field");
  });

  it("preserves the local typed and browser voice modes, enabled", () => {
    expect(html).toContain('id="voice-form"');
    expect(html).toContain('id="speak-equation"');
    const typed = openingTag(html, "voice-text");
    expect(typed).toMatch(/type="text"/);
    expect(typed).not.toMatch(/\bdisabled\b/);
    const src = allSrcTs();
    // Browser voice input + browser speech synthesis still exist locally.
    expect(src).toContain("SpeechRecognition");
    expect(src).toContain("speechSynthesis");
  });
});

describe("pass 309: no client secret path for a voice key", () => {
  it("never mentions the key field or env names in client source", () => {
    const src = allSrcTs();
    expect(src).not.toContain("voice-api-key");
    expect(src).not.toContain("voice-model");
    expect(src).not.toContain("VOICE_MODEL_API_KEY");
    expect(src).not.toContain("VOICE_MODEL_ID");
    expect(src).not.toContain("VOICE_MODEL");
  });

  it("has no network, beacon, or console logging path in client source", () => {
    const src = allSrcTs();
    // Pass 389, owner order: STAVE is LLM-backed, so the model layer may use
    // fetch. It is the only layer that may: both files talk to the same-origin
    // proxy, which holds the credential server-side. Every other module stays
    // network-free, and no VOICE_* or provider key ever enters the client.
    const networkFiles = ["ui/model-router.ts", "ui/model-setup.ts"];
    const offenders = srcFiles().filter(
      (file) => /\bfetch\s*\(/.test(file.text) && !networkFiles.some((name) => file.path.endsWith(name)),
    );
    expect(offenders.map((file) => file.path)).toEqual([]);
    expect(src).not.toContain("XMLHttpRequest");
    expect(src).not.toContain("WebSocket");
    expect(src).not.toContain("sendBeacon");
    expect(src).not.toMatch(/\bconsole\s*\.\s*(log|info|warn|error|debug)\s*\(/);
  });

  it("drops injected voice-key fields in validateSettings", () => {
    const poisoned = validateSettings({
      ...DEFAULT_SETTINGS,
      "voice-api-key": "sk-test-should-never-persist",
      voiceApiKey: "sk-test-should-never-persist",
      apiKey: "sk-test-should-never-persist",
      VOICE_MODEL_API_KEY: "sk-test-should-never-persist",
      voiceModelId: "some-model",
    } as unknown as Parameters<typeof validateSettings>[0]);
    const serialised = JSON.stringify(poisoned);
    expect(serialised).not.toContain("sk-test-should-never-persist");
    expect(serialised).not.toContain("voice-api-key");
    expect(serialised).not.toContain("VOICE_MODEL");
    expect(serialised).not.toContain("some-model");
    expect(Object.keys(poisoned).sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
  });

  it("never writes a voice key through saveState / readSettings", () => {
    const store = memoryStorage();
    const poisonedSettings = {
      ...DEFAULT_SETTINGS,
      voiceApiKey: "sk-test-should-never-persist",
    } as unknown as ReturnType<typeof validateSettings>;
    expect(saveState(store, { settings: poisonedSettings })).toBe(true);
    for (const [key, value] of store.values) {
      expect(value, key).not.toContain("sk-test-should-never-persist");
      expect(key).not.toContain("voice");
    }
    const stored = store.values.get(SETTINGS_KEY) ?? "";
    expect(stored).not.toContain("voiceApiKey");
    expect(readSettings(store)).toEqual({ ...DEFAULT_SETTINGS });
  });

  it("keeps the placeholder inert: no form submission target and no value hooks", () => {
    const panel = settingsPanel();
    const fieldset = panel.slice(
      panel.indexOf("<legend>Voice model</legend>"),
      panel.indexOf("</fieldset>", panel.indexOf("<legend>Voice model</legend>")),
    );
    expect(fieldset).not.toContain("<form");
    expect(fieldset).not.toContain("<button");
    expect(fieldset).not.toContain("onsubmit");
    expect(fieldset).not.toContain("action=");
    // No script reads the field: the id appears only as markup.
    const src = allSrcTs();
    expect(src).not.toContain("voice-api-key");
    expect(src).not.toContain("voiceApiKey");
  });
});

describe("pass 309: server-side env placeholders are documented empty", () => {
  it("documents VOICE_MODEL_API_KEY and VOICE_MODEL_ID as empty server-side placeholders", () => {
    expect(readme).toContain("VOICE_MODEL_API_KEY=");
    expect(readme).toContain("VOICE_MODEL_ID=");
    // Empty assignments: the next character after "=" is a newline, not a value.
    expect(readme).toMatch(/VOICE_MODEL_API_KEY=\n/);
    expect(readme).toMatch(/VOICE_MODEL_ID=\n/);
    expect(readme.toLowerCase()).toContain("server-side");
    expect(readme).toContain("Not connected");
  });
});
