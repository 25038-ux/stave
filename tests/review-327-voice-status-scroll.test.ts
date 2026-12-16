// Pass 327 — the `voice model status` query must be visible, not only
// announced. Pass 319 revealed Settings (opening Tools) and spoke the exact
// unconnected notice, but never scrolled: measured in Chromium at 390x844 the
// Voice model fieldset sat at top=5411px with scrollY=0, so a sighted learner
// saw nothing change on screen. This pass scrolls that fieldset into view on
// the same query, without moving focus (voice.ts refocuses #voice-text with
// preventScroll on submit, so focus stays on the typed field by design).
//
// The fieldset is located structurally — the sole masked (password) input
// inside #settings-panel, then its closest <fieldset> — so client source
// still never names the key field, stores a value, or talks to a network.
// The placeholders remain disabled, empty and unconnected; typed and
// browser voice modes are untouched.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";

const mainTs = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const voiceTs = readFileSync(new URL("../src/ui/voice.ts", import.meta.url), "utf8");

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

/** The voice-status case body only — assertions must not leak from other cases. */
function voiceStatusCase(): string {
  const at = mainTs.indexOf('case "voice-status"');
  expect(at).toBeGreaterThan(-1);
  return mainTs.slice(at, at + 1600);
}

describe("pass 327: the voice-status query scrolls the Voice model fieldset into view", () => {
  it("reveals Settings, then scrolls the masked field's fieldset to the viewport start", () => {
    const body = voiceStatusCase();
    expect(body).toContain("settings-panel");
    expect(body).toContain('revealFor(el<HTMLElement>("settings-panel"))');
    expect(body).toContain(`querySelector('input[type="password"]')`);
    expect(body).toContain('.closest("fieldset")');
    expect(body).toContain('.scrollIntoView({ block: "start" })');
    // Reveal must land before the scroll, or the panel still measures hidden.
    expect(body.indexOf("revealFor(el<HTMLElement>")).toBeLessThan(
      body.indexOf("scrollIntoView"),
    );
  });

  it("keeps the exact unconnected announcement, after the scroll", () => {
    const body = voiceStatusCase();
    expect(body).toContain(`announceVisible("${statusNotice()}")`);
    expect(body.indexOf("scrollIntoView")).toBeLessThan(
      body.indexOf("announceVisible"),
    );
    expect(statusNotice()).toBe(
      "Not connected — no voice model is configured. Typed commands and browser speech remain available.",
    );
  });

  it("never moves focus to the panel: voice.ts refocus stays the only focus move", () => {
    const body = voiceStatusCase();
    expect(body).not.toMatch(/\.focus\s*\(/);
    expect(body).not.toContain("revealAndFocus");
    // The existing refocus-on-submit behaviour this relies on is intact.
    expect(voiceTs).toContain("field.focus({preventScroll:true})");
  });

  it("uses no animated scroll, so reduced-motion learners are not surprised", () => {
    const body = voiceStatusCase();
    // Default scrollIntoView behaviour inherits the CSS scroll-behavior,
    // which style.css already forces to auto under prefers-reduced-motion.
    expect(body).not.toContain('"smooth"');
    expect(body).not.toContain("'smooth'");
  });

  it("targets the sole password input in the document, inside the Voice model fieldset", () => {
    // Exactly one masked field ships, and it lives in the fieldset whose
    // legend is "Voice model" — the structural lookup in main.ts is
    // therefore unambiguous today, and this test fails loudly if a second
    // password field is ever added to Settings.
    const passwordInputs = [...html.matchAll(/type="password"/g)];
    expect(passwordInputs).toHaveLength(1);
    const fieldsetAt = html.lastIndexOf("<fieldset", passwordInputs[0].index ?? -1);
    expect(fieldsetAt).toBeGreaterThan(-1);
    const fieldset = html.slice(fieldsetAt, html.indexOf("</fieldset>", fieldsetAt));
    expect(fieldset).toContain("<legend>Voice model</legend>");
    expect(fieldset).toContain('id="voice-api-key"');
    expect(fieldset).toContain('id="voice-model-id"');
    // The fieldset sits inside #settings-panel (the reveal target).
    const panelAt = html.indexOf('id="settings-panel"');
    expect(panelAt).toBeGreaterThan(-1);
    expect(fieldsetAt).toBeGreaterThan(panelAt);
  });
});

describe("pass 327: no secret path is introduced by the scroll", () => {
  it("keeps every key identifier out of client source", () => {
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

  it("keeps both Voice model fields disabled and valueless; typed mode enabled", () => {
    for (const id of ["voice-api-key", "voice-model-id"]) {
      const at = html.indexOf(`id="${id}"`);
      expect(at, id).toBeGreaterThan(-1);
      const tag = html.slice(html.lastIndexOf("<", at), html.indexOf(">", at) + 1);
      expect(tag, id).toMatch(/\bdisabled\b/);
      expect(tag, id).not.toMatch(/\bvalue\s*=/);
    }
    const keyAt = html.indexOf('id="voice-api-key"');
    const keyTag = html.slice(
      html.lastIndexOf("<", keyAt),
      html.indexOf(">", keyAt) + 1,
    );
    expect(keyTag).toMatch(/type="password"/);
    expect(keyTag).toMatch(/autocomplete="off"/);
    const typedAt = html.indexOf('id="voice-text"');
    const typedTag = html.slice(
      html.lastIndexOf("<", typedAt),
      html.indexOf(">", typedAt) + 1,
    );
    expect(typedTag).not.toMatch(/\bdisabled\b/);
  });
});
