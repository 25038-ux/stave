/**
 * Keyboard routing. Named single-key shortcuts are intentionally suppressed
 * while focus is in a text field; only Escape leaves an editor. Browser and
 * operating-system chords are never intercepted.
 *
 * Form controls that are not text entry (slider, checkbox, radio) keep their
 * native keys: arrows/Home/End/PageUp/PageDown on the scrub slider and the
 * arrows on an export-scope radio stay with the control, while letters, `?`
 * and Escape still reach the shared router.
 */

export type Shortcut =
  | "left"
  | "right"
  | "up"
  | "down"
  | "enter"
  | "deepest"
  | "escape"
  | "tab"
  | "shiftTab"
  | "next-operand"
  | "previous-operand"
  | "next-named-point"
  | "previous-named-point"
  | "speak-coordinates"
  | "graph-summary"
  | "graph-change"
  | "balance-cue"
  | "play-graph"
  | "pitch-scale"
  | "point-pitch"
  | "zero-line-sweep"
  | "stop-audio"
  | "toggle-graph-audio"
  | "repeat-announcement"
  | "cycle-register"
  | "read-equation"
  | "read-part"
  | "part-complexity"
  | "position"
  | "surroundings"
  | "next-issue"
  | "edit-value"
  | "solve-height"
  | "remove-part"
  | "move-earlier"
  | "move-later"
  | "nudge-up"
  | "nudge-down"
  | "undo"
  | "redo"
  | "new-document"
  | "toggle-mirror"
  | "coordinate-table"
  | "jump-panel"
  | "find-part"
  | "outline-document"
  | "insert-symbol"
  | "insert-part"
  | "quick-symbol"
  | "go-to-root"
  | "help";

type KeyLike = {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  target?: unknown;
};

/** Ctrl, Meta and Alt are browser/OS chords; Shift widens a few bindings. */
function hasCommandModifier(event: KeyLike): boolean {
  return event.ctrlKey === true || event.metaKey === true || event.altKey === true;
}

function attributeReader(target: unknown): (name: string) => string | null {
  const element = target as { getAttribute?: unknown } | null;
  if (element && typeof element.getAttribute === "function") {
    const read = element.getAttribute as (name: string) => unknown;
    return (name) => {
      const value = read.call(element, name);
      return typeof value === "string" ? value : null;
    };
  }
  return () => null;
}

function elementType(target: unknown): string {
  const element = target as { type?: unknown } | null;
  const fromAttribute = attributeReader(target)("type");
  const raw = fromAttribute ?? (typeof element?.type === "string" ? element.type : null);
  return (raw ?? "text").toLowerCase();
}

const NON_TEXT_INPUT_TYPES = new Set([
  "radio",
  "checkbox",
  "range",
  "button",
  "submit",
  "reset",
  "color",
  "file",
  "image",
  "hidden",
]);

/** True for inputs that accept free text (and selects, textareas, editable). */
export function isTextEntryTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const element = target as {
    tagName?: unknown;
    isContentEditable?: unknown;
    role?: unknown;
  };
  if (element.isContentEditable === true) return true;
  if (typeof element.tagName !== "string") {
    const role = attributeReader(target)("role");
    return role === "textbox" || role === "searchbox" || role === "combobox";
  }
  const tag = element.tagName.toLowerCase();
  if (tag === "textarea" || tag === "select") return true;
  if (tag === "input") return !NON_TEXT_INPUT_TYPES.has(elementType(target));
  const role = typeof element.role === "string" ? element.role : attributeReader(target)("role");
  return role === "textbox" || role === "searchbox" || role === "combobox";
}

/** True for every native form control, including text entry and buttons. */
export function isFormControlTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const element = target as { tagName?: unknown };
  if (typeof element.tagName !== "string") return false;
  const tag = element.tagName.toLowerCase();
  return tag === "input" || tag === "select" || tag === "textarea" || tag === "button";
}

export function isSliderTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const element = target as { tagName?: unknown };
  return (
    typeof element.tagName === "string" &&
    element.tagName.toLowerCase() === "input" &&
    elementType(target) === "range"
  );
}

export function isRadioTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const element = target as { tagName?: unknown };
  return (
    typeof element.tagName === "string" &&
    element.tagName.toLowerCase() === "input" &&
    elementType(target) === "radio"
  );
}

/** Native keys the scrub slider and the export-scope radio group keep. */
const SLIDER_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);
const RADIO_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

/**
 * The digit row addresses the first ten palette chips in printed order:
 * `1`-`9` are slots 1-9 and `0` is the tenth. Anything else is not a slot.
 */
export function quickSymbolSlot(key: string): number | null {
  if (key.length !== 1) return null;
  if (key >= "1" && key <= "9") return Number(key);
  if (key === "0") return 10;
  return null;
}

export function shortcutForEvent(event: KeyLike): Shortcut | null {
  if (hasCommandModifier(event)) return null;
  if (isTextEntryTarget(event.target)) {
    return event.key === "Escape" ? "escape" : null;
  }
  if (isSliderTarget(event.target)) {
    // The graph scrub remains a native slider; Space is unbound natively, so
    // it carries the play/stop promise from the help table instead of scrolling.
    if (SLIDER_KEYS.has(event.key)) return null;
    if (event.key === " ") return "toggle-graph-audio";
  }
  if (isRadioTarget(event.target) && RADIO_KEYS.has(event.key)) return null;

  if (quickSymbolSlot(event.key) !== null) return "quick-symbol";

  switch (event.key) {
    case "ArrowLeft":
      return "left";
    case "ArrowRight":
      return "right";
    case "ArrowUp":
      return "up";
    case "ArrowDown":
      return "down";
    // Shift+Enter jumps to the innermost point of the current part: the deepest
    // descendant, first in reading order on a tie. Structural counterpart of the
    // N operand scan, so the numerator nested in term x is one press from the
    // root instead of six. Plain Enter still descends one level or commits.
    case "Enter":
      return event.shiftKey === true ? "deepest" : "enter";
    case "Tab":
      return event.shiftKey === true ? "shiftTab" : "tab";
    case "Escape":
      return "escape";
    // Home returns the structural cursor to the document root from any depth.
    // Released on form controls: there Home is the browser's own "first item /
    // start of field" key. Escape already carries "back to the equation".
    case "Home":
      return isFormControlTarget(event.target) ? null : "go-to-root";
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
      return "speak-coordinates";
    // Shift+S is the same pair as Shift+P: plain S reads the value, Shift+S
    // reads the pitch that value is played at. Caps Lock still reaches the
    // coordinates, because the unshifted "S" case keeps its old meaning.
    case "S":
      return event.shiftKey === true ? "point-pitch" : "speak-coordinates";
    case "g":
    case "G":
      return "graph-summary";
    case "b":
    case "B":
      return "balance-cue";
    case "d":
    case "D":
      return "graph-change";
    // Shift+P is the pitch scale for the same sweep: P plays the curve, Shift+P
    // first names the two (or three) pitches that curve is played between, so a
    // single value can be read back from a pitch instead of only the shape.
    case "p":
      return "play-graph";
    case "P":
      return event.shiftKey === true ? "pitch-scale" : "play-graph";
    case "z":
    case "Z":
      return "zero-line-sweep";
    case "r":
    case "R":
      return "repeat-announcement";
    case "v":
    case "V":
      return "cycle-register";
    case "w":
    case "W":
      return "read-equation";
    case "l":
    case "L":
      return "read-part";
    case "h":
    case "H":
      return "part-complexity";
    // Shift+I inserts a part by name; bare I says where the node sits.
    case "I":
      return event.shiftKey === true ? "insert-part" : "position";
    case "i":
      return "position";
    case "a":
    case "A":
      return "surroundings";
    case "e":
    case "E":
      return "next-issue";
    case "f":
    case "F":
      return "edit-value";
    // Q is the reverse of Value at x: it moves focus to the height field, so
    // "solve f(x) = 3" is one press from the equation, not a tab walk past the
    // plot, the transport and the probe.
    case "q":
    case "Q":
      return "solve-height";
    case "o":
    case "O":
      return "outline-document";
    case "u":
    case "U":
      return "undo";
    case "y":
    case "Y":
      return "redo";
    case "c":
    case "C":
      return "new-document";
    case "m":
    case "M":
      return "toggle-mirror";
    case "t":
    case "T":
      return "coordinate-table";
    case "j":
    case "J":
      return "jump-panel";
    case "k":
    case "K":
      return "find-part";
    case "x":
    case "X":
      return "insert-symbol";
    case ",":
      return "move-earlier";
    case ".":
      return "move-later";
    case "=":
    case "+":
      return "nudge-up";
    case "-":
    case "_":
      return "nudge-down";
    case "?":
      return "help";
    case "Delete":
    case "Backspace":
      return "remove-part";
    default:
      return null;
  }
}

/**
 * True when the router claims this event. Text entry keeps everything except
 * Escape, and browser/OS chords are never claimed.
 */
export function shouldHandleShortcut(event: KeyLike): boolean {
  return shortcutForEvent(event) !== null;
}

/**
 * Tab/Shift+Tab leaves the editor at its traversal edges so the surface is
 * never a keyboard trap (WCAG 2.1.2). Inside the editor they walk nodes.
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
