/**
 * Keyboard routing. Named single-key shortcuts are intentionally suppressed
 * while focus is in a text field; only Escape leaves an editor. Browser and
 * operating-system chords are never intercepted.
 */

export type Shortcut =
  | "left"
  | "right"
  | "up"
  | "down"
  | "enter"
  | "escape"
  | "tab"
  | "shiftTab"
  | "next-operand"
  | "previous-operand"
  | "next-named-point"
  | "previous-named-point"
  | "speak-coordinates"
  | "graph-summary"
  | "play-graph"
  | "stop-audio"
  | "repeat-announcement"
  | "read-equation"
  | "next-issue"
  | "undo"
  | "new-document"
  | "toggle-mirror"
  | "coordinate-table"
  | "help";

type KeyLike = {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  target?: EventTarget | null;
};

type TargetLike = {
  tagName?: unknown;
  isContentEditable?: unknown;
  getAttribute?: (name: string) => string | null;
};

const TEXT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/** True for editable controls and contenteditable surfaces. */
export function isTextEntryTarget(target: EventTarget | null | undefined): boolean {
  if (!target || typeof target !== "object") return false;
  const element = target as TargetLike;
  const tag = typeof element.tagName === "string" ? element.tagName.toUpperCase() : "";
  if (TEXT_TAGS.has(tag)) return true;
  if (element.isContentEditable === true) return true;
  if (typeof element.getAttribute === "function") {
    const role = element.getAttribute("role");
    if (role === "textbox" || role === "searchbox") return true;
  }
  return false;
}

function hasCommandModifier(event: KeyLike): boolean {
  return event.ctrlKey === true || event.metaKey === true || event.altKey === true;
}

/** Maps a key event to a structural or product command, or null. */
export function shortcutForEvent(event: KeyLike): Shortcut | null {
  if (hasCommandModifier(event)) return null;
  const inText = isTextEntryTarget(event.target);
  if (inText) return event.key === "Escape" ? "escape" : null;

  switch (event.key) {
    case "ArrowLeft":
      return "left";
    case "ArrowRight":
      return "right";
    case "ArrowUp":
      return "up";
    case "ArrowDown":
      return "down";
    case "Enter":
      return "enter";
    case "Tab":
      return event.shiftKey === true ? "shiftTab" : "tab";
    case "Escape":
      return "escape";
    case "n":
      return "next-operand";
    case "N":
      return "previous-operand";
    // Brackets step between exact named points (roots, vertex, intercept).
    case "]":
      return "next-named-point";
    case "[":
      return "previous-named-point";
    case "s":
    case "S":
      return "speak-coordinates";
    case "g":
    case "G":
      return "graph-summary";
    case "p":
    case "P":
      return "play-graph";
    case "r":
    case "R":
      return "repeat-announcement";
    // Reads the whole document once, in reading order, then says where the cursor is.
    case "w":
    case "W":
      return "read-equation";
    // Jumps the structural cursor to the next node validation complained about.
    case "e":
    case "E":
      return "next-issue";
    // U reverses the last destructive edit (remove, insert, value, reset).
    case "u":
    case "U":
      return "undo";
    // C clears the document to one empty row in the current lexicon (undoable).
    case "c":
    case "C":
      return "new-document";
    case "m":
    case "M":
      return "toggle-mirror";
    case "t":
    case "T":
      return "coordinate-table";
    case "?":
      return "help";
    default:
      return null;
  }
}

/** Whether the app should call preventDefault and act on this key. */
export function shouldHandleShortcut(event: KeyLike): boolean {
  return shortcutForEvent(event) !== null;
}

/**
 * Tab is consumed inside the equation surface to walk nodes in document order,
 * so at the traversal edges it must be handed back to the browser. Without an
 * edge exit a keyboard user could focus the surface and never Tab away from it
 * (WCAG 2.1.2 keyboard trap). Returning an exit direction means: do not call
 * preventDefault and let the browser move focus to the next/previous control.
 */
export function expressionExit(
  shortcut: Shortcut | null,
  atFirst: boolean,
  atLast: boolean,
): "forward" | "backward" | null {
  if (shortcut === "tab" && atLast) return "forward";
  if (shortcut === "shiftTab" && atFirst) return "backward";
  return null;
}

/** Shortcuts are only active in explicit command mode when an editor has focus. */
export function isCommandMode(): boolean {
  return false;
}
