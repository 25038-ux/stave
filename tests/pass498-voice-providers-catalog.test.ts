// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync, readdirSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Pass 498 — full voice-provider catalog.
// docs/voice-providers.md mirrors every entry of /control/voice-providers.json
// (126 placeholders, every value empty) and voice.env.example carries one empty
// VOICE_ line per provider. No VOICE_ secret may ever appear in client source.

const ROOT = new URL("../", import.meta.url);
const doc = readFileSync(new URL("docs/voice-providers.md", ROOT), "utf8");
const envExample = readFileSync(new URL("voice.env.example", ROOT), "utf8");

type Row = { id: string; kind: string; licence: string; free: string; env: string };

function parseRows(text: string): Row[] {
  const rows: Row[] = [];
  const re = /^\| `([^`]+)` \| ([^|]+) \| ([^|]+) \| ([^|]+) \| `([^`]+)` \|$/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    rows.push({
      id: m[1].trim(),
      kind: m[2].trim(),
      licence: m[3].trim(),
      free: m[4].trim(),
      env: m[5].trim(),
    });
  }
  return rows;
}

const rows = parseRows(doc);
const envLines = envExample.split("\n").filter((l: string) => l.startsWith("VOICE_"));

function walk(dir: URL, out: URL[] = []): URL[] {
  for (const name of readdirSync(dir) as string[]) {
    const full = new URL(name, dir);
    if (statSync(full).isDirectory()) walk(new URL(`${name}/`, dir), out);
    else out.push(full);
  }
  return out;
}

describe("pass 498 — voice provider catalog", () => {
  it("carries the voice-providers-30 marker", () => {
    expect(doc).toContain("voice-providers-30");
  });

  it("mirrors all 126 placeholder entries with five columns each", () => {
    expect(rows.length).toBe(126);
    expect(doc).toContain("126 entries");
  });

  it("has unique ids and unique env vars", () => {
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    expect(new Set(rows.map((r) => r.env)).size).toBe(rows.length);
  });

  it("names the expected providers from the brief", () => {
    const ids = new Set(rows.map((r) => r.id));
    for (const id of [
      "web-speech", "piper", "kokoro", "coqui-tts", "xtts-v2", "espeak-ng",
      "marytts", "mimic3", "bark", "tortoise-tts", "styletts2", "vits",
      "melotts", "matcha-tts", "parler-tts", "f5-tts", "fish-speech", "chattts",
      "cosyvoice", "orpheus-tts", "zonos", "moshi", "whisper", "whisper-cpp",
      "faster-whisper", "vosk", "sherpa-onnx", "moonshine",
      "silero-vad", "webrtcvad", "ten-vad", "rnnoise", "deepfilternet", "pyannote-audio",
      "openai", "deepgram", "elevenlabs", "azure-speech", "google-cloud-speech",
      "amazon-polly-transcribe", "playht", "cartesia", "rime", "lmnt", "hume",
      "unreal-speech", "neuphonic", "smallest-ai", "assemblyai", "speechmatics",
      "groq-whisper", "together-ai", "replicate",
    ]) {
      expect(ids.has(id), `missing provider ${id}`).toBe(true);
    }
  });

  it("keeps the licence column honest: every cell is filled, uncertain ones say see upstream", () => {
    for (const r of rows) {
      expect(r.licence.length, `${r.id} licence empty`).toBeGreaterThan(0);
      expect(r.kind.length, `${r.id} kind empty`).toBeGreaterThan(0);
      expect(["yes", "unknown"], `${r.id} free tier`).toContain(r.free);
    }
    expect(doc).toContain("see upstream");
  });

  it("voice.env.example has one empty VOICE_ line per provider and no values", () => {
    expect(envLines.length).toBe(rows.length);
    for (const line of envLines) expect(line.endsWith("="), `${line} has a value`).toBe(true);
    expect(new Set(envLines.map((l: string) => l.slice(0, -1)))).toEqual(new Set(rows.map((r) => r.env)));
    expect(envExample).not.toMatch(/VOICE_[A-Z0-9_]+=\S/);
  });

  it("client source never contains a VOICE_ secret or key", () => {
    // Client modules legitimately export VOICE_LOOP_MARKER / VOICE_ROUTER_MARKER
    // style constants. What must never appear is a provider env var from the
    // catalog, or any VOICE_* assignment with a value.
    const providerEnvs = new Set(rows.map((r) => r.env));
    const files = [...walk(new URL("src/", ROOT)), new URL("index.html", ROOT)];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const token of text.match(/VOICE_[A-Z0-9_]+/g) ?? []) {
        expect(providerEnvs.has(token), `${file} contains provider env ${token}`).toBe(false);
      }
      expect(text, `${file} contains a VOICE_ secret assignment`).not.toMatch(/VOICE_[A-Z0-9_]+=\S/);
      expect(text, `${file} contains a VOICE_ key literal`).not.toMatch(/VOICE_[A-Z0-9_]*(KEY|TOKEN|SECRET)/);
    }
  });
});
