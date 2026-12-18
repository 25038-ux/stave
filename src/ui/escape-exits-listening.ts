// escape-exits-listening
//
// Pass 547: pressing Escape while the orb is in the middle of a voice turn
// used to cancel speech only — the voice loop stayed in "listening" (mic open,
// state line "Listening."), so the learner had no way out with the keyboard.
// This helper owns the decision: it is the Escape route for the orb turn and
// stops the loop so the orb returns to idle ("Your turn.", aria-pressed false,
// --orb-level 0, capture stopped, speech cancelled by the loop's own stop).

export interface EscapeVoiceLoop {
  state(): string;
  stop(): void;
}

export interface EscapeVoiceEvent {
  key: string;
  target: unknown;
  preventDefault?: () => void;
}

/** Minimal element shape used to decide which surface owns the key. */
export interface EscapeTarget {
  closest?(selector: string): unknown;
}

/** Surfaces whose own Escape handling must win over the voice stop. */
const OTHER_ESCAPE_OWNERS = "[data-tools-panel], #tools-panel, #tools-toggle, dialog[open], #help-dialog";

/**
 * True when the Escape press belongs to the live voice turn rather than to a
 * dialog, the Tools panel, an equation field or the equation surface itself.
 */
export function escapeStopsVoiceTurn(
  key: string,
  target: unknown,
  state: string,
): boolean {
  if (key !== "Escape" && key !== "Esc") return false;
  if (state === "idle") return false;
  const el = target as EscapeTarget | null;
  if (el && typeof el.closest === "function") {
    if (el.closest(OTHER_ESCAPE_OWNERS)) return false;
    if (el.closest("#expression")) return false;
  }
  return true;
}

/**
 * The Escape route for the orb voice turn. Returns true when it stopped the
 * loop, false when another owner keeps the key.
 */
export function escapeStopsVoiceLoop(
  event: EscapeVoiceEvent | null | undefined,
  loop: EscapeVoiceLoop | null | undefined,
): boolean {
  if (!event || !loop) return false;
  if (!escapeStopsVoiceTurn(event.key, event.target, loop.state())) return false;
  event.preventDefault?.();
  loop.stop();
  return true;
}
