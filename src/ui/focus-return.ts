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
