/**
 * Focus provenance for a modal surface.
 *
 * The keyboard-help dialog is modal, so opening it moves focus inside it. On
 * close the browser does not restore the control the reader was using, and the
 * fixed footer button is the wrong destination: the next arrow key would then
 * move the equation cursor while focus (and the visible focus ring) sat outside
 * the editor. This module remembers the origin and hands focus back.
 *
 * It is deliberately DOM-free apart from the structural `focus` /
 * `isConnected` members, so the policy can be unit-tested without a browser.
 */

export interface FocusTarget {
  focus: (options?: { preventScroll?: boolean }) => void;
  /** Browsers set this false when the node was removed from the document. */
  isConnected?: boolean;
  /** Set on native form controls; a disabled control cannot take focus. */
  disabled?: boolean;
}

export interface FocusReturn {
  /** Remembers the first origin; later calls while pending are ignored. */
  remember(target: FocusTarget | null | undefined): void;
  /** Focuses the remembered origin, else `fallback`; null when both are unusable. */
  restore(fallback?: FocusTarget | null): FocusTarget | null;
  /** True while an origin is stored and not yet restored. */
  pending(): boolean;
  /** The remembered origin (if usable) without consuming it. */
  peek(): FocusTarget | null;
}

/** A detached node (removed from the document) cannot take focus again. */
function usable(target: FocusTarget | null | undefined): target is FocusTarget {
  if (!target || typeof target.focus !== "function") return false;
  return target.isConnected !== false;
}

/** Remembers and restores focus across one modal open/close cycle. */
export function createFocusReturn(): FocusReturn {
  let origin: FocusTarget | null = null;
  return {
    remember(target: FocusTarget | null | undefined): void {
      if (origin) return;
      origin = usable(target) ? target : null;
    },
    pending(): boolean {
      return origin !== null;
    },
    peek(): FocusTarget | null {
      return usable(origin) ? origin : null;
    },
    restore(fallback: FocusTarget | null = null): FocusTarget | null {
      const remembered = origin;
      origin = null;
      const target = usable(remembered) ? remembered : usable(fallback) ? fallback : null;
      if (!target) return null;
      target.focus({ preventScroll: true });
      return target;
    },
  };
}

/**
 * Focus rescue for a control that disables itself.
 *
 * Undo after the last step, Redo after the last redo, and Remove when only the
 * root is selected all turn their own button off during the render they
 * triggered. Chromium blurs a control the moment it becomes disabled, so focus
 * falls to `<body>`: measured on the built instrument, Enter on "Undo (1)"
 * emptied the history, disabled the button, and left `document.activeElement`
 * on BODY — the visible focus ring vanished and the next Tab restarted at the
 * skip link, 56 stops away from the equation. The reader must never be dropped
 * out of the instrument by using it.
 *
 * The policy is DOM-free: the caller passes an `active()` accessor that reports
 * `null` when nothing owns focus (which is how `<body>` reads), so it can be
 * unit-tested without a browser and cannot steal focus from a control the
 * reader moved to themselves.
 */
export interface DisabledFocusRescue {
  /** Remembers the focus owner before the disabled flags are recomputed. */
  capture(): void;
  /**
   * Focuses the fallback surface only when the remembered control can no longer
   * hold focus and nothing else took it. Returns the focused target, else null.
   */
  settle(): FocusTarget | null;
}

export function createDisabledFocusRescue(options: {
  /** Current focus owner, or null when no element owns focus. */
  active: () => FocusTarget | null;
  /** The surface that owns the action: the equation group, with a visible ring. */
  fallback: FocusTarget;
}): DisabledFocusRescue {
  let owner: FocusTarget | null = null;
  return {
    capture(): void {
      owner = options.active();
    },
    settle(): FocusTarget | null {
      const captured = owner;
      owner = null;
      if (!captured) return null;
      // Detached nodes and disabled form controls are both unfocusable.
      if (captured.disabled !== true && captured.isConnected !== false) return null;
      // Chromium's blur of a just-disabled control is not guaranteed to have
      // run when this is called, so the owner may still report as active. Only
      // a *different* element holding focus means the reader moved on, which is
      // the one case where moving focus would be a theft rather than a rescue.
      const current = options.active();
      if (current !== null && current !== captured) return null;
      options.fallback.focus({ preventScroll: true });
      return options.fallback;
    },
  };
}

/**
 * Pass 190: which control in a modal's own Tab cycle comes next.
 *
 * Measured in the shipped Chromium build, a modal `<dialog>` leaves the page
 * body and the dialog element itself in the browser's Tab cycle. From the
 * symbol picker's query field one Tab landed on `body` — no visible focus ring,
 * and the next keystrokes were dropped because no field held focus — then one
 * more Tab landed on the dialog element, and only the third reached Close. The
 * same two invisible stops appear in the older help, find, jump and outline
 * dialogs (help: `help-filter` then `body` then `help-dialog` then
 * `help-close`). Two presses of silently-lost focus inside a keyboard-only
 * product is a real failure, so every modal now owns its cycle.
 *
 * The decision is separated from the DOM so it can be unit-tested: given how
 * many tab stops the dialog has and where focus currently is, it returns the
 * index to move to when the cycle must wrap, or null to let the browser move
 * focus normally.
 */
export function modalTabTarget(options: {
  /** Number of tab stops inside the dialog. */
  count: number;
  /** Index of the focused stop, or -1 when focus is on the dialog or the body. */
  current: number;
  shift: boolean;
}): number | null {
  const { count, current, shift } = options;
  // A dialog with no tab stop cannot be wrapped into; leave the browser alone.
  if (count <= 0) return null;
  // Focus has slipped onto the body or the dialog element: pull it back to an
  // end of the cycle rather than burning a press on an invisible stop.
  if (current < 0) return shift ? count - 1 : 0;
  if (current >= count) return shift ? count - 1 : 0;
  if (shift) return current === 0 ? count - 1 : null;
  return current === count - 1 ? 0 : null;
}

/** The structural shape of a candidate Tab stop, for `isTabStop`. */
export interface TabStopLike {
  disabled?: boolean;
  tabIndex?: number;
  hidden?: boolean;
  getAttribute?: (name: string) => string | null;
}

/**
 * True when a control belongs in a modal's Tab cycle. The picker's result rows
 * are deliberately `tabindex="-1"` `role="option"` buttons so the arrow keys
 * walk them and Tab does not stop on all of them; this predicate keeps them out
 * of the wrapped cycle for the same reason, and skips disabled or hidden ones.
 */
export function isTabStop(element: TabStopLike | null | undefined): boolean {
  if (!element) return false;
  if (element.disabled === true) return false;
  if (element.hidden === true) return false;
  if (element.getAttribute?.("aria-hidden") === "true") return false;
  if (typeof element.tabIndex === "number" && element.tabIndex < 0) return false;
  return true;
}
