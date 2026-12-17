// Pass 319 — the disconnected Voice model status must be reachable by
// typed/spoken query, not only by hunting through collapsed Settings.
//
// The placeholder itself (pass 309) stays inert: disabled, empty, no
// client secret path. This pass only adds a whole-string `voice-status`
// query that reveals Settings and announces the existing notice verbatim.
// No field is enabled, nothing is stored, no network/log path is added,
// and typed/browser voice modes are untouched.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import { commandLabel, parseVoiceInput } from "../src/ui/commands";
import { filterHelpRows, helpRows } from "../src/ui/describe";

const mainTs = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const commandsTs = readFileSync(new URL("../src/ui/commands.ts", import.meta.url), "utf8");

/** Exact notice from index.html #voice-model-status, whitespace-normalised. */
function statusNotice(): string {
  const at = html.indexOf('id="voice-model-status"');
  expect(at).toBeGreaterThan(-1);
  const text = html.slice(html.indexOf(">", at) + 1, html.indexOf("</p>", at));
  return text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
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

describe("pass 319: voice model status query parses (typed and spoken share it)", () => {
  it.each([
    "voice model status",
    "is the voice model connected",
    "is voice model connected",
    "check voice model",
    "check the voice model status",
    "show voice model status",
    "voice model",
    "please check voice model status",
    "hey STAVE, is the voice model connected?",
  ])("parses %j as voice-status", (text) => {
    const parsed = parseVoiceInput(text);
    expect(parsed.status, text).toBe("command");
    if (parsed.status === "command") {
      expect(parsed.command).toEqual({ kind: "voice-status" });
      expect(parsed.label).toBe("Check voice model status");
    }
    expect(commandLabel({ kind: "voice-status" })).toBe("Check voice model status");
  });

  it("stays whole-string anchored: near-misses are not captured", () => {
    for (const text of [
      "voice models status",
      "check the voice model status now",
      "voice model status is connected",
      "check voice models",
    ]) {
      const parsed = parseVoiceInput(text);
      expect(parsed.status, text).not.toBe("command");
    }
  });

  it("never captures equations or existing commands", () => {
    const plot = parseVoiceInput("plot x squared minus four");
    expect(plot.status).toBe("command");
    if (plot.status === "command") expect(plot.command.kind).toBe("plot");

    const dictation = parseVoiceInput("x squared minus four");
    expect(dictation.status).not.toBe("command");

    const show = parseVoiceInput("show hydrogen");
    expect(show.status).toBe("command");
    if (show.status === "command") expect(show.command.kind).toBe("molecule");

    for (const text of ["tools", "read equation", "help", "stop"]) {
      const parsed = parseVoiceInput(text);
      expect(parsed.status, text).toBe("command");
      if (parsed.status === "command") expect(parsed.command.kind).not.toBe("voice-status");
    }
  });

  it("names the query in the unknown-command hint", () => {
    const parsed = parseVoiceInput("frobnicate the widget");
    expect(parsed.status).toBe("unknown");
    if (parsed.status === "unknown") {
      expect(parsed.message).toContain("voice model status");
      expect(parsed.message).toContain("Nothing changed");
    }
  });
});

describe("pass 319: dispatcher reveals Settings and announces the exact notice", () => {
  it("wires voice-status to revealFor(settings-panel) + announceVisible(exact notice)", () => {
    expect(mainTs).toContain('case "voice-status"');
    expect(mainTs).toContain('toolsDisclosure.revealFor(el<HTMLElement>("settings-panel"))');
    expect(mainTs).toContain(`announceVisible("${statusNotice()}")`);
    // The notice text in index.html is the single source of that wording.
    expect(statusNotice()).toBe(
      "Not connected — no voice model is configured. Typed commands and browser speech remain available.",
    );
  });

  it("never claims a connection and never reaches for the key fields", () => {
    const announcement = statusNotice();
    expect(announcement.startsWith("Not connected")).toBe(true);
    expect(mainTs).not.toContain("voice-api-key");
    expect(mainTs).not.toContain("voice-model");
    expect(commandsTs).not.toContain("voice-model");
    const src = allSrcTs();
    expect(src).not.toContain("voice-api-key");
    expect(src).not.toContain("voice-model");
    expect(src).not.toContain("VOICE_MODEL");
    // Pass 389, owner order: STAVE is LLM-backed, so the model layer may use
    // fetch. It is the only layer that may: both files talk to the same-origin
    // proxy, which holds the credential server-side. Every other module stays
    // network-free, and no VOICE_* or provider key ever enters the client.
    const networkFiles = ["ui/model-router.ts", "ui/model-setup.ts"];
    const offenders = srcFiles().filter(
      (file) => /\bfetch\s*\(/.test(file.text) && !networkFiles.some((name) => file.path.endsWith(name)),
    );
    expect(offenders.map((file) => file.path)).toEqual([]);
    expect(src).not.toMatch(/\bconsole\s*\.\s*(log|info|warn|error|debug)\s*\(/);
  });

  it("keeps both Voice model fields disabled and empty, typed mode enabled", () => {
    for (const id of ["voice-api-key", "voice-model-id"]) {
      const at = html.indexOf(`id="${id}"`);
      expect(at, id).toBeGreaterThan(-1);
      const tag = html.slice(html.lastIndexOf("<", at), html.indexOf(">", at) + 1);
      expect(tag, id).toMatch(/\bdisabled\b/);
      expect(tag, id).not.toMatch(/\bvalue\s*=/);
    }
    expect(html).toContain('id="voice-form"');
    const typedAt = html.indexOf('id="voice-text"');
    const typedTag = html.slice(html.lastIndexOf("<", typedAt), html.indexOf(">", typedAt) + 1);
    expect(typedTag).not.toMatch(/\bdisabled\b/);
  });
});

describe("pass 319: help documents the query", () => {
  it("has a discoverable, truthful help row found by its own words", () => {
    const all = helpRows();
    const row = all.find((r) => r.keys.includes("voice model status"));
    expect(row).toBeDefined();
    expect(row!.action).toContain("Not connected");
    expect(row!.action).toContain("disabled and empty");
    expect(filterHelpRows(all, "voice model status")).toContain(row);
    expect(filterHelpRows(all, "voice model connected").length).toBeGreaterThan(0);
  });
});
