/**
 * Pass 288: one native Tools disclosure owns every secondary panel.
 *
 * The markup is a real `<details id="tools-disclosure">` with a `<summary
 * id="tools-toggle">` and a `<div id="tools-panel">`. Native semantics give
 * keyboard operation and Tab order for free; this module keeps three things
 * truthful around it:
 *
 * 1. `aria-expanded` on the summary always matches the open state, and the
 *    panel carries `hidden` while collapsed, so its layout height is exactly
 *    zero (`.tools-panel[hidden] { display: none }` in style.css).
 * 2. Any shortcut, jump, or `[data-go]` link whose target lives inside the
 *    panel reveals it *before* focus moves, so focus never lands in a
 *    collapsed (unfocusable, invisible) subtree.
 * 3. Escape inside the panel closes it and returns focus to the summary.
 *
 * The element surface is structural so the policy can be unit-tested with
 * stubs and no DOM library, mirroring `focus-return.ts`.
 */

import { isTextEntryTarget } from "./keys";

export interface ToolsDetailsLike {
  open: boolean;
  contains?: (node: unknown) => boolean;
  addEventListener?: (type: string, listener: (event: never) => void) => void;
}

export interface ToolsToggleLike {
  id?: string;
  setAttribute: (name: string, value: string) => void;
  getAttribute?: (name: string) => string | null;
  focus: (options?: { preventScroll?: boolean }) => void;
  contains?: (node: unknown) => boolean;
  addEventListener?: (type: string, listener: (event: never) => void) => void;
}

export interface ToolsPanelLike {
  id?: string;
  hidden: boolean;
  contains?: (node: unknown) => boolean;
  setAttribute?: (name: string, value: string) => void;
}

export interface ToolsDisclosureElements {
  details: ToolsDetailsLike;
  toggle: ToolsToggleLike;
  panel: ToolsPanelLike;
  /** Current focus owner when known; defaults to document.activeElement. */
  activeElement?: () => unknown;
}

export interface ToolsEscapeEvent {
  key: string;
  target?: unknown;
  preventDefault?: () => void;
  stopPropagation?: () => void;
  stopImmediatePropagation?: () => void;
}

export interface ToolsDisclosure {
  /** True when the `<details>` element is open. */
  isOpen(): boolean;
  /** Re-derive `aria-expanded` + `panel.hidden` from the open state. */
  sync(): boolean;
  /** Open the panel and sync; returns the resulting open state. */
  open(): boolean;
  /** Close the panel and sync; returns the resulting open state (false). */
  close(): boolean;
  /** Flip the panel; returns the resulting open state. */
  toggle(): boolean;
  /** Open the panel unconditionally (alias for `open`). */
  reveal(): boolean;
  /**
   * Open the panel only when `target` lives inside it, so callers can ask
   * before every focus move without opening Tools for outside targets such
   * as the equation surface. Returns true when the target is inside.
   */
  revealFor(target: unknown): boolean;
  /** Reveal (when needed) then focus `target`; returns whether it was inside. */
  revealAndFocus(target: { focus: (options?: { preventScroll?: boolean }) => void }): boolean;
  /**
   * Escape inside an open panel: close it, return focus to the summary, and
   * report whether the press was consumed.
   */
  handleEscape(event: ToolsEscapeEvent): boolean;
  /** Attach native listeners; safe to call more than once. */
  bind(doc?: Document): void;
}

function contains(container: { contains?: (node: unknown) => boolean } | null | undefined, node: unknown): boolean {
  if (!container || node == null) return false;
  if (container === (node as never)) return true;
  if (typeof container.contains === "function") {
    try {
      return container.contains(node);
    } catch {
      return false;
    }
  }
  return false;
}

export function createToolsDisclosure(
  supplied?: ToolsDisclosureElements,
): ToolsDisclosure {
  let elements: ToolsDisclosureElements | null = supplied ?? null;
  let boundDetails: ToolsDetailsLike | null = null;

  const resolve = (): ToolsDisclosureElements | null => {
    if (elements) return elements;
    if (typeof document === "undefined") return null;
    const details = document.getElementById("tools-disclosure") as unknown as ToolsDetailsLike | null;
    const toggle = document.getElementById("tools-toggle") as unknown as ToolsToggleLike | null;
    const panel = document.getElementById("tools-panel") as unknown as ToolsPanelLike | null;
    if (!details || !toggle || !panel) return null;
    elements = { details, toggle, panel };
    return elements;
  };

  const sync = (): boolean => {
    const els = resolve();
    if (!els) return false;
    const open = els.details.open === true;
    // Pass 316: capture focus before hiding. Collapsing (native toggle or a
    // programmatic voice "tools" close) while focus sits inside the panel
    // otherwise drops the reader on <body> with no visible ring.
    const active = typeof els.activeElement === "function"
      ? els.activeElement()
      : typeof document !== "undefined" ? document.activeElement : null;
    const focusWasInside = contains(els.panel, active);
    els.toggle.setAttribute("aria-expanded", String(open));
    if (els.panel.id) els.toggle.setAttribute("aria-controls", els.panel.id);
    els.panel.hidden = !open;
    if (!open && focusWasInside) {
      try { els.toggle.focus({ preventScroll: true }); } catch { els.toggle.focus(); }
    }
    return open;
  };

  const isOpen = (): boolean => {
    const els = resolve();
    return els ? els.details.open === true : false;
  };

  const open = (): boolean => {
    const els = resolve();
    if (!els) return false;
    els.details.open = true;
    return sync();
  };

  const close = (): boolean => {
    const els = resolve();
    if (!els) return false;
    els.details.open = false;
    return sync();
  };

  const toggleDisclosure = (): boolean => (isOpen() ? close() : open());

  const revealFor = (target: unknown): boolean => {
    const els = resolve();
    if (!els || target == null) return false;
    if (!contains(els.panel, target)) return false;
    if (!isOpen()) open();
    return true;
  };

  const disclosure: ToolsDisclosure = {
    isOpen,
    sync,
    open,
    close,
    toggle: toggleDisclosure,
    reveal: open,
    revealFor,
    revealAndFocus(target) {
      const inside = revealFor(target);
      try {
        target.focus({ preventScroll: true });
      } catch {
        target.focus();
      }
      return inside;
    },
    handleEscape(event) {
      if (!event || event.key !== "Escape") return false;
      const els = resolve();
      if (!els || !isOpen()) return false;
      // A press aimed entirely outside the disclosure is not ours to eat.
      if (
        event.target != null &&
        !contains(els.details, event.target) &&
        !contains(els.toggle, event.target) &&
        event.target !== els.toggle
      ) {
        return false;
      }
      // Pass 320: a text-entry field inside Tools is promised (main.ts)
      // "Escape returns to the equation"; closing here first would strand
      // focus on the toggle and swallow that exit, so defer to main.ts.
      if (isTextEntryTarget(event.target)) return false;
      event.preventDefault?.();
      event.stopPropagation?.();
      close();
      try {
        els.toggle.focus({ preventScroll: true });
      } catch {
        els.toggle.focus();
      }
      return true;
    },
    bind(doc?: Document) {
      const els = resolve();
      if (!els || boundDetails === els.details) return;
      boundDetails = els.details;
      void doc;
      // Native toggling (Enter/Space/click on the summary) fires `toggle`
      // on the details element; mirror it into aria + hidden.
      els.details.addEventListener?.("toggle", (() => sync()) as never);
      els.toggle.addEventListener?.("click", (() => {
        // The activation behavior that flips `open` runs after the click
        // dispatch; re-sync once it has landed, as a belt-and-braces pair
        // with the `toggle` event above.
        if (typeof setTimeout === "function") setTimeout(() => sync(), 0);
      }) as never);
      els.details.addEventListener?.("keydown", ((event: ToolsEscapeEvent) => {
        disclosure.handleEscape(event);
      }) as never);
      sync();
    },
  };
  return disclosure;
}

/**
 * The live disclosure for `#tools-disclosure` / `#tools-toggle` /
 * `#tools-panel`. Elements are resolved lazily from the document, so this
 * singleton is importable from `voice.ts` before `main.ts` binds it.
 */
export const toolsDisclosure: ToolsDisclosure = createToolsDisclosure();
