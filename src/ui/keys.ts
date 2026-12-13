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
  target?: EventTarget | null;
};

type TargetLike = {
  tagName?: unknown;
  isContentEditable?: unknown;
  getAttribute?: (name: string) => string | null;
};

/**
 * Input types that accept typed text. A checkbox, radio button, colour well or
 * range slider is a form control but not a text field: letters typed there do
 * nothing natively, so the documented shortcuts must keep working.
 */
const TEXT_INPUT_TYPES = new Set([
  "",
  "text",
  "search",
  "email",
  "url",
  "tel",
  "password",
  "number",
]);

/**
 * Keys a focused range slider already owns. Releasing them keeps native
 * stepping, Home/End and PageUp/PageDown working on the graph scrub.
 */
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

function elementOf(target: EventTarget | null | undefined): TargetLike | null {
  if (!target || typeof target !== "object") return null;
  return target as TargetLike;
}

function tagOf(element: TargetLike | null): string {
  if (!element || typeof element.tagName !== "string") return "";
  return element.tagName.toUpperCase();
}

function attributeOf(element: TargetLike | null, name: string): string | null {
  if (!element || typeof element.getAttribute !== "function") return null;
  return element.getAttribute(name);
}

function inputTypeOf(element: TargetLike | null): string {
  // A stub without getAttribute is treated as a plain text input, which was the
  // behaviour for every INPUT before typed controls were distinguished.
  return (attributeOf(element, "type") ?? "").trim().toLowerCase();
}

/** True for editable controls and contenteditable surfaces. */
export function isTextEntryTarget(target: EventTarget | null | undefined): boolean {
  const element = elementOf(target);
  if (!element) return false;
  const tag = tagOf(element);
  // A native select owns both letter keys (type-ahead) and the arrow keys.
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") return TEXT_INPUT_TYPES.has(inputTypeOf(element));
  if (element.isContentEditable === true) return true;
  const role = attributeOf(element, "role");
  if (role === "textbox" || role === "searchbox") return true;
  return false;
}

/**
 * Arrow keys a native radio button already owns inside its group. Pass 105:
 * pressing ArrowDown on a focused export-scope radio used to move the equation
 * cursor (row -> nested row) while the radio set stayed unchanged, so the key
 * that should choose "Focused part only" performed an invisible structural move.
 */
const RADIO_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

/** True for a range slider, which keeps its own arrow and page stepping. */
export function isSliderTarget(target: EventTarget | null | undefined): boolean {
  const element = elementOf(target);
  return tagOf(element) === "INPUT" && inputTypeOf(element) === "range";
}

/**
 * True for a radio button. Inside its group a radio owns the four arrow keys
 * natively (they move the selection and drag focus with it), so the structural
 * cursor must not steal them. Letters still route to the shared commands: a
 * radio has no type-ahead, and the export choice is not a text field.
 */
export function isRadioTarget(target: EventTarget | null | undefined): boolean {
  const element = elementOf(target);
  return tagOf(element) === "INPUT" && inputTypeOf(element) === "radio";
}

/**
 * Any form control. Escape returns focus to the equation from all of them,
 * including the slider and the checkboxes that are not text-entry targets.
 */
export function isFormControlTarget(target: EventTarget | null | undefined): boolean {
  const tag = tagOf(elementOf(target));
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

function hasCommandModifier(event: KeyLike): boolean {
  return event.ctrlKey === true || event.metaKey === true || event.altKey === true;
}

/**
 * Digits address the palette by position: 1-9 for the first nine symbols and 0
 * for the tenth. The palette prints itself in the same order, so the mapping is
 * read off the screen instead of memorised, and a symbol the lexicon has no
 * letter for (plus, equals, fraction bar) is reachable without the mouse.
 */
export function quickSymbolSlot(key: string): number | null {
  if (key.length !== 1) return null;
  if (key >= "1" && key <= "9") return Number(key);
  if (key === "0") return 10;
  return null;
}

/** Maps a key event to a structural or product command, or null. */
export function shortcutForEvent(event: KeyLike): Shortcut | null {
  if (hasCommandModifier(event)) return null;
  const inText = isTextEntryTarget(event.target);
  if (inText) return event.key === "Escape" ? "escape" : null;
  if (isSliderTarget(event.target)) {
    // The graph scrub remains a native slider; Space is unbound natively, so it
    // carries the play/stop promise in the help table instead of scrolling.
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
    // Released on form controls (export-scope radio, pack select, scrub slider,
    // checkboxes): there Home is the browser's own "first item / start of field"
    // key, and claiming it moved an off-screen cursor and pulled focus out of
    // the export section while the control's value stayed put. Escape already
    // carries "back to the equation" from every control.
    case "Home":
      if (isFormControlTarget(event.target)) return null;
      return "go-to-root";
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
    // D answers what changed since the last time D (or a fresh graph) was read.
    case "d":
    case "D":
      return "graph-change";
    // B hears a chemistry reaction's atom counts as pulses: one per atom on
    // each side of the arrow. A plain letter, like every other command here,
    // so no browser or operating-system chord is taken over.
    case "b":
    case "B":
      return "balance-cue";
    case "p":
    case "P":
      return "play-graph";
    // Same samples, but anchored on y = 0 so the sign of y is audible.
    case "z":
    case "Z":
      return "zero-line-sweep";
    case "r":
    case "R":
      return "repeat-announcement";
    // V cycles the speech register (terse, standard, verbose) and re-reads the
    // current node in the new wording, so the three vocabularies can be compared
    // on the same node without leaving the equation. On the settings radio group
    // an arrow key already moves between registers; V is the shortcut from the
    // equation surface, where the radios are not reachable without leaving the
    // cursor.
    case "v":
    case "V":
      return "cycle-register";
    // Reads the whole document once, in reading order, then says where the cursor is.
    case "w":
    case "W":
      return "read-equation";
    // Reads only the selected subtree, with the same linear boundaries as the
    // alt-text export: use it to isolate one nested operand in one key.
    case "l":
    case "L":
      return "read-part";
    // Pass 188: H summarises how large the focused part is and how deeply it
    // nests, without listing every node (O) or moving the cursor. Free bare
    // letter; the router refuses it inside a text field, so typing h still works.
    case "h":
    case "H":
      return "part-complexity";
    // Says which child of how many the cursor is, at every level to the root.
    // Shift+I is the structural counterpart of X: the Insert node select sits
    // after the whole equation in the tab order (measured: 18 presses from
    // #expression, 19 to Insert), so a part could not be added without that
    // walk. The shifted letter is free: nothing else uses it, and a text field
    // keeps its own I and Shift+I because the router refuses both there.
    case "i":
      return "position";
    case "I":
      return event.shiftKey === true ? "insert-part" : "position";
    // A names what is *around* the selected part — its place among siblings,
    // the part before and after it, its parent and what Down would enter —
    // without moving the cursor. Hearing the neighbour on the other side used
    // to cost a cursor move and a move back (measured: 2 moves, 2 speeches).
    case "a":
    case "A":
      return "surroundings";
    // Jumps the structural cursor to the next node validation complained about.
    case "e":
    case "E":
      return "next-issue";
    // F moves focus into the value editor for the part under the cursor. The
    // editor sits after the whole expression in the tab order, so the only
    // earlier keyboard route was Tab-walking to the last node and off the end
    // (measured: 6 presses from the demo numerator, 13 from the root).
    case "f":
    case "F":
      return "edit-value";
    // U reverses the last destructive edit (remove, insert, value, reset).
    case "u":
    case "U":
      return "undo";
    // Y returns to the edit U just stepped back from.
    case "y":
    case "Y":
      return "redo";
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
    // J opens the panel list from anywhere the structural keys work, so a pane
    // that is dozens of Tab stops away (the graph's Play button was measured at
    // 38 presses from the equation surface) is two keys away: J then its number.
    case "j":
    case "J":
      return "jump-panel";
    // K searches the document for a part by value or plain-language name, so
    // access is bounded by the query rather than by the walk from the cursor.
    // No browser chord uses a bare K, and a text field keeps its own K because
    // the router refuses named shortcuts there.
    case "k":
    case "K":
      return "find-part";
    // O lists the parts of the document themselves, which K cannot do: a search
    // needs a value or a name to type, so "what is in this document, how deep,
    // and which part am I on" had no key at all.
    case "o":
    case "O":
      return "outline-document";
    // Pass 182: X opens the symbol picker. The palette's digits stop at the
    // tenth symbol, so the eight chemistry symbols from (aq) to s could only be
    // reached by Tab-walking the editor (measured: 34 presses from the equation
    // to sodium). X is a bare letter with no browser or OS chord, and the router
    // refuses it in a text field, so a query can still type "x" itself.
    case "x":
    case "X":
      return "insert-symbol";
    case "?":
      return "help";
    // Delete removes the selected part and lands on its parent, like the Remove
    // button but without the 17 Tab presses that walk from the expression to
    // that button. Backspace is the same physical key on Mac keyboards. The
    // keydown router refuses both unless focus is inside #expression, so the
    // destructive key can never fire from the graph, export or settings
    // controls; a text field still gets its own Backspace (Escape leaves).
    case "Delete":
    case "Backspace":
      return "remove-part";
    // Pass 122: comma and period move the selected part one place earlier or
    // later among its siblings, the way "<" and ">" read. Insert and remove
    // existed, but order could only change by removing a part and retyping it,
    // which also threw away whatever was nested inside it. Both keys are plain
    // punctuation, so no browser or OS chord is taken over, and a text field
    // keeps its own comma and period (the router refuses structural keys there).
    case ",":
      return "move-earlier";
    case ".":
      return "move-later";
    // Pass 155: = and - step the selected number by one and go through the same
    // value reducer as the field, so exploring a coefficient does not cost F,
    // a full retype, Enter, Escape and G per trial. The shifted spellings (+
    // and _) are the same physical keys. Like Delete and the reorder keys, both
    // edit the document, so the router below only lets them act while focus is
    // on the equation surface; a text field keeps its own - and =.
    case "=":
    case "+":
      return "nudge-up";
    case "-":
    case "_":
      return "nudge-down";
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
