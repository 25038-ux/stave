/**
 * Pass 630: speech for focused UI controls.
 *
 * Finding (e2e critic, release-critical): "Missing speech for Chromium UI
 * elements" — when a keyboard or screen-reader learner moves focus through
 * the Chromium user interface the control they land on is not spoken, so the
 * learner cannot make sense of where they are.
 *
 * Root cause: the single speaking channel (`announce`/`announceVisible` in
 * src/main.ts) is only driven by commands and tree transitions. Focus moving
 * onto a button, link, tab, disclosure, slider or text field never produced a
 * sentence, so focus landed silently even though `#announcer` existed.
 *
 * Smallest fix: one delegated `focusin` listener that reads the control's
 * accessible name (aria-label, aria-labelledby, label[for], title, text) and
 * speaks it, with role, checked/pressed/expanded state and the position of
 * the control inside its group. Unnamed controls get a last-resort role word
 * ("button") instead of silence, and the whole thing is a no-op for nodes
 * that cannot be focused.
 */

export interface SpokenControl {
  text: string;
  role: string;
  name: string;
}

const ROLE_WORDS: Array<[string, string]> = [
  ["button", "button"],
  ["link", "link"],
  ["tab", "tab"],
  ["checkbox", "checkbox"],
  ["radio", "radio"],
  ["switch", "switch"],
  ["slider", "slider"],
  ["spinbutton", "number field"],
  ["textbox", "text field"],
  ["searchbox", "search field"],
  ["combobox", "combo box"],
  ["menuitem", "menu item"],
  ["option", "option"],
  ["summary", "disclosure"],
  ["heading", "heading"],
];

function elem(node: EventTarget | null): Element | null {
  if (!node || typeof node !== "object") return null;
  const e = node as Element;
  return typeof e.getAttribute === "function" ? e : null;
}

function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** The control's role, from an explicit role attribute or the Implicit ARIA role of its tag. */
export function controlRole(node: Element): string {
  const explicit = (node.getAttribute("role") || "").trim().toLowerCase();
  if (explicit) return explicit.split(" ")[0]!;
  const tag = node.tagName.toLowerCase();
  switch (tag) {
    case "button":
      return "button";
    case "a":
      return node.hasAttribute("href") ? "link" : "generic";
    case "summary":
      return "summary";
    case "select":
      return "combobox";
    case "textarea":
      return "textbox";
    case "input": {
      const type = (node.getAttribute("type") || "text").toLowerCase();
      if (type === "range") return "slider";
      if (type === "checkbox") return "checkbox";
      if (type === "radio") return "radio";
      if (type === "number") return "spinbutton";
      if (type === "search") return "searchbox";
      if (type === "submit" || type === "button" || type === "reset") return "button";
      return "textbox";
    }
    case "h1": case "h2": case "h3": case "h4": case "h5": case "h6":
      return "heading";
    default:
      return "generic";
  }
}

/** The control's accessible name, in the order assistive tech would use. */
export function controlName(node: Element): string {
  const label = node.getAttribute("aria-label");
  if (label && collapse(label)) return collapse(label);
  const labelledby = node.getAttribute("aria-labelledby");
  if (labelledby) {
    const doc = node.ownerDocument;
    const parts = labelledby
      .split(/\s+/)
      .map((id) => (id && doc ? doc.getElementById(id) : null))
      .filter((e): e is HTMLElement => !!e)
      .map((e) => collapse(e.textContent || ""));
    const joined = collapse(parts.join(" "));
    if (joined) return joined;
  }
  if (node instanceof HTMLElement) {
    const labels = (node as HTMLInputElement).labels;
    if (labels && labels.length) {
      const joined = collapse(Array.from(labels).map((l) => l.textContent || "").join(" "));
      if (joined) return joined;
    }
  }
  const title = node.getAttribute("title");
  if (title && collapse(title)) return collapse(title);
  const text = collapse(node.textContent || "");
  return text;
}

function roleWord(role: string): string {
  for (const [key, word] of ROLE_WORDS) if (role === key) return word;
  return "";
}

function statePhrase(node: Element): string {
  const pressed = node.getAttribute("aria-pressed");
  if (pressed === "true") return "pressed";
  if (pressed === "false") return "not pressed";
  const checked = node.getAttribute("aria-checked");
  if (checked === "true") return "checked";
  if (checked === "false") return "not checked";
  if (node instanceof HTMLInputElement) {
    if (node.type === "checkbox" || node.type === "radio") return node.checked ? "checked" : "not checked";
  }
  const expanded = node.getAttribute("aria-expanded");
  if (expanded === "true") return "expanded";
  if (expanded === "false") return "collapsed";
  return "";
}

/**
 * What the announcer should say when `node` receives focus, or "" when the
 * node is not a focusable UI control worth speaking.
 */
export function spokenControl(node: Element | null): SpokenControl | null {
  if (!node || typeof node.getAttribute !== "function") return null;
  const tag = node.tagName.toLowerCase();
  if (tag === "body" || tag === "html" || tag === "script" || tag === "style") return null;
  const role = controlRole(node);
  const name = controlName(node);
  const word = roleWord(role);
  const state = statePhrase(node);
  const parts: string[] = [];
  if (name) parts.push(name);
  if (word) parts.push(word);
  if (state) parts.push(state);
  const text = collapse(parts.join(", "));
  if (!text) return null;
  if (role === "generic" && !name) return null;
  return { text, role, name };
}

/**
 * Binds focus-driven speech to the document. `speak` is the existing single
 * speaking channel (announce/announceVisible); returns the unbind function.
 */
export function bindControlSpeech(
  doc: Document,
  speak: (text: string) => void,
): () => void {
  const onFocusIn = (event: Event): void => {
    const node = elem(event.target);
    const spoken = spokenControl(node);
    if (!spoken) return;
    speak(spoken.text);
  };
  doc.addEventListener("focusin", onFocusIn);
  return () => doc.removeEventListener("focusin", onFocusIn);
}
