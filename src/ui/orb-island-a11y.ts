/**
 * PASS 97 (marker: a11y-audit-1) — orb accessible-state ownership.
 *
 * Measured barrier (Playwright against the shipped build, 1280x800):
 *   REST {"pressed":null,"label":"Speak a command or equation","state":"idle"}
 *   LIVE {"pressed":null,"label":"Speak a command or equation","state":"listening",
 *         "stateLine":"The microphone is blocked. You can type your question.",
 *         "stage":"true"}
 *
 * The voice loop (src/ui/voice-loop.ts `syncOrbA11y`) writes `aria-pressed` and
 * the live `aria-label` onto the object it is configured with — `#orb-stage`.
 * `#orb-stage` is a `role="group"` wrapper (review 560 nested-interactive), so
 * neither attribute is exposed as a pressed state, and the node that actually
 * takes focus and is read by the accessibility tree is the island's own
 * `<button data-orb-ui-slot="root" data-orb-a11y-owner=...>`. Result: the visible state line said
 * "Listening" while the announced control still said "Speak a command or
 * equation", pressed=false — speech and text disagreed.
 *
 * The fix keeps the loop's contract (it still owns the state) and adds one
 * relay: the single focusable control inside the island mirrors the loop's
 * `aria-pressed` / `aria-label`, and `#orb-stage` drops its own duplicate
 * `aria-pressed` once the control is present (a pressed state on a bare group
 * is not exposed by any screen reader; leaving it there double-describes the
 * turn).
 */

/** Marks the element that legitimately owns the orb's accessible state. */
export const ORB_A11Y_OWNER_SLOT = "data-orb-a11y-owner";

/** The one focusable control inside the orb island: orb-island marks the
 *  orb-ui root <button> with ORB_A11Y_OWNER_SLOT, so the selector matches by
 *  that marker (orb-ui@0.10.2 renders slots root/content/glow/surface, not
 *  a "control" slot). */
export const ORB_ISLAND_CONTROL_SELECTOR = "[data-orb-a11y-owner]";

/** Only a real `aria-pressed` value and a non-empty label are structure-bound. */
export function orbA11yPayload(input: { pressed: string | null; label: string | null }): Record<string, string> {
  const out: Record<string, string> = {};
  const pressed = input.pressed === "true" || input.pressed === "false" ? input.pressed : null;
  if (pressed) out["aria-pressed"] = pressed;
  const label = typeof input.label === "string" ? input.label.trim() : "";
  if (label) out["aria-label"] = label;
  return out;
}

/**
 * Copies the loop's announced state from the wrapper onto the focusable
 * control, and drops the wrapper's duplicate `aria-pressed`. Idempotent: safe
 * to call from a MutationObserver.
 */
export function relayOrbA11y(owner: Element, control: Element | null): void {
  if (!control) return;
  const payload = orbA11yPayload({
    pressed: owner.getAttribute("aria-pressed"),
    label: owner.getAttribute("aria-label"),
  });
  for (const [name, value] of Object.entries(payload)) {
    if (control.getAttribute(name) !== value) control.setAttribute(name, value);
  }
  if (owner.getAttribute("aria-pressed") !== null) owner.removeAttribute("aria-pressed");
}
