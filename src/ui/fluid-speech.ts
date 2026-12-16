/**
 * Pass 383: fluid speech control inside Tools (#fluid-speech).
 *
 * One dedicated correction field with Repeat / Slower / Stop buttons.
 * A correction interrupts whatever is being spoken and replaces the last
 * line: main.ts routes every outcome through the single announceVisible
 * path, and the Presenter cancels the previous utterance before speaking
 * the replacement, so the old line is never queued behind the correction.
 *
 * Typed parity: the same parser accepts the words a learner would say
 * ("repeat", "slower", "stop", "correction: ...") and the buttons fire the
 * identical intents, so speaking, typing and clicking cannot diverge.
 * Bare words in this field are the correction itself. No microphone is
 * required; main.ts owns announcement routing (instrument voice vs the
 * screen-reader live region), which is what stops the app's own speech
 * being fed back into recognition. This module only binds controls and
 * parses intents — it never focuses, announces or edits the document.
 */
import { parseVoiceInput, type VoiceCommand } from "./commands";

export type FluidSpeechIntent =
  | { kind: "correction"; text: string }
  | { kind: "repeat" }
  | { kind: "slower" }
  | { kind: "stop" }
  | { kind: "speed"; command: Extract<VoiceCommand, { kind: "speech-speed" }> }
  | { kind: "unknown"; message: string };

const CORRECTION_PREFIX =
  /^(?:correction|correct|corrected|actually|sorry|interrupt|interruption)\b\s*[:\-]?\s+/i;
const NO_PREFIX = /^no\s*,\s+/i;

export function parseFluidSpeechInput(raw: string): FluidSpeechIntent {
  const text = raw.trim().replace(/\s+/g, " ");
  if (!text) {
    return {
      kind: "unknown",
      message: "Type a correction first, or choose Repeat, Slower or Stop. Nothing changed.",
    };
  }
  const stripped = text.replace(NO_PREFIX, "").replace(CORRECTION_PREFIX, "").trim();
  if (stripped !== text) {
    if (!stripped) {
      return {
        kind: "unknown",
        message: "That correction was empty. Type the line you meant to hear. Nothing changed.",
      };
    }
    return { kind: "correction", text: stripped };
  }
  const parsed = parseVoiceInput(text);
  if (parsed.status === "command") {
    const kind = (parsed.command as { kind: string }).kind;
    if (kind === "repeat-announcement" || kind === "repeat") return { kind: "repeat" };
    if (kind === "stop") return { kind: "stop" };
    if (kind === "speech-speed") {
      const command = parsed.command as Extract<VoiceCommand, { kind: "speech-speed" }>;
      return command.mode === "slower" ? { kind: "slower" } : { kind: "speed", command };
    }
    return {
      kind: "unknown",
      message: `“${text}” belongs in the main command field. Here, type a correction or “repeat”, “slower” or “stop”. Nothing changed.`,
    };
  }
  // Dedicated correction field: any other words are the replacement line.
  return { kind: "correction", text };
}

export interface FluidSpeechControls {
  input: HTMLInputElement;
  useButton: HTMLButtonElement;
  repeatButton: HTMLButtonElement;
  slowerButton: HTMLButtonElement;
  stopButton: HTMLButtonElement;
  onSubmit: (text: string) => void;
  onAction: (intent: FluidSpeechIntent) => void;
}

/** Binds the correction field and buttons; Enter acts like Use correction. */
export function bindFluidSpeechControls(opts: FluidSpeechControls): { destroy(): void } {
  const submit = (): void => opts.onSubmit(opts.input.value);
  const onUse = (): void => submit();
  const onRepeat = (): void => opts.onAction({ kind: "repeat" });
  const onSlower = (): void => opts.onAction({ kind: "slower" });
  const onStop = (): void => opts.onAction({ kind: "stop" });
  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key === "Enter") {
      event.preventDefault();
      submit();
    }
  };
  opts.useButton.addEventListener("click", onUse as never);
  opts.repeatButton.addEventListener("click", onRepeat as never);
  opts.slowerButton.addEventListener("click", onSlower as never);
  opts.stopButton.addEventListener("click", onStop as never);
  opts.input.addEventListener("keydown", onKeydown as never);
  return {
    destroy(): void {
      opts.useButton.removeEventListener("click", onUse as never);
      opts.repeatButton.removeEventListener("click", onRepeat as never);
      opts.slowerButton.removeEventListener("click", onSlower as never);
      opts.stopButton.removeEventListener("click", onStop as never);
      opts.input.removeEventListener("keydown", onKeydown as never);
    },
  };
}
