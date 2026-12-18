/**
 * PASS 166 (marker: orb-control-relay) — regression test for the measured
 * barrier on build a2a165a: ORB_ISLAND_CONTROL_SELECTOR was
 * `[data-orb-ui-slot="control"]`, but orb-ui@0.10.2 renders the focusable orb
 * as `<button data-orb-ui-slot="root" class="orb-ui__root ... orb-ui__control">`
 * marked with data-orb-a11y-owner. querySelector returned null, so the relay
 * never ran and the focusable button never received aria-pressed / live label.
 */
import { describe, expect, it } from "vitest";
import { ORB_ISLAND_CONTROL_SELECTOR, relayOrbA11y } from "../src/ui/orb-island-a11y";

function el(attrs: Record<string, string | null>) {
  const store = new Map(Object.entries(attrs));
  return {
    getAttribute: (n: string) => (store.has(n) ? (store.get(n) as string | null) : null),
    setAttribute: (n: string, v: string) => void store.set(n, v),
    removeAttribute: (n: string) => void store.delete(n),
    attrs: store,
  };
}

describe("pass166 orb-control-relay: the focusable orb button owns the announced state", () => {
  it("matches the rendered orb root button, not the role=group stage", () => {
    expect(ORB_ISLAND_CONTROL_SELECTOR).toBe("[data-orb-a11y-owner]");
    const button = el({
      role: "button",
      tabindex: "0",
      "data-orb-ui-slot": "root",
      class: "orb-ui__root orb-ui orb-ui--circle orb-ui__control",
      "data-orb-a11y-owner": ORB_ISLAND_CONTROL_SELECTOR,
      "aria-label": "Speak a command or equation",
    });
    const stage = el({ id: "orb-stage", role: "group", "aria-pressed": "true" });
    expect(button.getAttribute("data-orb-a11y-owner")).not.toBeNull();
    expect(stage.getAttribute("data-orb-a11y-owner")).toBeNull();
  });

  it("relays active and idle pressed/label states to the button and keeps the stage clean", () => {
    const control = el({ "data-orb-a11y-owner": ORB_ISLAND_CONTROL_SELECTOR, "aria-label": "Speak a command or equation" });
    const stage = el({ "aria-pressed": "true", "aria-label": "Stop listening. Listening." });
    relayOrbA11y(stage as unknown as Element, control as unknown as Element);
    expect(control.getAttribute("aria-pressed")).toBe("true");
    expect(control.getAttribute("aria-label")).toBe("Stop listening. Listening.");
    expect(stage.getAttribute("aria-pressed")).toBeNull();

    stage.setAttribute("aria-pressed", "false");
    stage.setAttribute("aria-label", "Speak a command or equation");
    relayOrbA11y(stage as unknown as Element, control as unknown as Element);
    expect(control.getAttribute("aria-pressed")).toBe("false");
    expect(control.getAttribute("aria-label")).toBe("Speak a command or equation");
    expect(stage.getAttribute("aria-pressed")).toBeNull();
  });
});
