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
