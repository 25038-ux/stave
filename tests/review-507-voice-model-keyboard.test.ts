// Pass 507 — the Voice model fieldset must be reachable by keyboard.
//
// Pass 309 shipped the Voice model placeholders (disabled, empty, no client
// secret path) and pass 327/506 made the status scroll into view on the
// `voice model status` query. But both fields are `disabled`, so they sit
// outside the tab order: measured in Chromium at 390x844, Tab through the
// open Tools panel never reached the fieldset (last stops: speech-mode,
// register, speed, equation-scale, pack-select) and the "Not connected"
// status was unreachable for a keyboard-only or screen-reader learner.
//
// The fieldset itself is now the tab stop (tabindex="0") and carries the
// status as its description (aria-describedby="voice-model-status"), so the
// notice is announced when the stop is focused. Nothing is enabled, no value
// is stored, no network or log path is added, and the key id still never
// appears in client source.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/** Exact notice from index.html #voice-model-status, whitespace-normalised. */
function statusNotice(): string {
  const at = html.indexOf('id="voice-model-status"');
  expect(at).toBeGreaterThan(-1);
  const text = html.slice(html.indexOf(">", at) + 1, html.indexOf("</p>", at));
  return text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

/** The opening tag of the Voice model fieldset, located structurally. */
function voiceFieldsetTag(): string {
  const passwordInputs = [...html.matchAll(/type="password"/g)];
  expect(passwordInputs).toHaveLength(1);
  const at = html.lastIndexOf("<fieldset", passwordInputs[0].index ?? -1);
  expect(at).toBeGreaterThan(-1);
  return html.slice(at, html.indexOf(">", at) + 1);
}

function voiceFieldsetBody(): string {
  const passwordInputs = [...html.matchAll(/type="password"/g)];
  const at = html.lastIndexOf("<fieldset", passwordInputs[0].index ?? -1);
  return html.slice(at, html.indexOf("</fieldset>", at));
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

describe("pass 507: the Voice model fieldset is a keyboard stop", () => {
  it("gives the fieldset tabindex=0 so Tab reaches it despite both fields being disabled", () => {
    const tag = voiceFieldsetTag();
    expect(tag).toContain('class="voice-model-field"');
    expect(tag).toMatch(/\btabindex="0"/);
    // The two fields inside stay disabled: the fieldset is the only stop.
    const body = voiceFieldsetBody();
    for (const id of ["voice-api-key", "voice-model-id"]) {
      const at = body.indexOf(`id="${id}"`);
      expect(at, id).toBeGreaterThan(-1);
      const fieldTag = body.slice(body.lastIndexOf("<", at), body.indexOf(">", at) + 1);
      expect(fieldTag, id).toMatch(/\bdisabled\b/);
    }
  });

  it("describes the fieldset with the unconnected status so focusing it announces the notice", () => {
    const tag = voiceFieldsetTag();
    expect(tag).toContain('aria-describedby="voice-model-status"');
    // The description target exists and is the exact unconnected notice.
    expect(html).toContain('id="voice-model-status"');
    expect(statusNotice()).toBe(
      "Not connected — no voice model is configured. Typed commands and browser speech remain available.",
    );
    // The status paragraph is still plain text, not a live region: the
    // description is what speaks, so nothing is announced twice.
    const at = html.indexOf('id="voice-model-status"');
    const statusTag = html.slice(html.lastIndexOf("<", at), html.indexOf(">", at) + 1);
    expect(statusTag).not.toMatch(/aria-live|role=/);
  });

  it("gives the new tab stop a visible focus ring", () => {
    expect(css).toMatch(/\.voice-model-field:focus-visible\s*\{[^}]*outline:\s*2px solid/);
    // The existing disabled-field styling is untouched.
    expect(css).toMatch(/\.voice-model-field input:disabled\s*\{[^}]*cursor:\s*not-allowed/);
  });

  it("adds no secret path: no key id, no value, no network or log in client source", () => {
    const src = srcFiles();
    expect(src.length).toBeGreaterThan(10);
    const all = src.map((file) => file.text).join(String.fromCharCode(10));
    expect(all).not.toContain("voice-api-key");
    expect(all).not.toContain("voice-model");
    expect(all).not.toContain("VOICE_MODEL");
    // The fieldset's new attributes live in index.html only; no src file
    // gained a tabindex or a describedby for it.
    expect(all).not.toContain("voice-model-status");
    const networkFiles = ["ui/model-router.ts", "ui/model-setup.ts"];
    const offenders = src.filter(
      (file) => /\bfetch\s*\(/.test(file.text) && !networkFiles.some((name) => file.path.endsWith(name)),
    );
    expect(offenders.map((file) => file.path)).toEqual([]);
    expect(all).not.toMatch(/\bconsole\s*\.\s*(log|info|warn|error|debug)\s*\(/);
    // Still exactly one masked field, still valueless.
    const keyAt = html.indexOf('id="voice-api-key"');
    const keyTag = html.slice(html.lastIndexOf("<", keyAt), html.indexOf(">", keyAt) + 1);
    expect(keyTag).toMatch(/type="password"/);
    expect(keyTag).not.toMatch(/\bvalue\s*=/);
  });
});
