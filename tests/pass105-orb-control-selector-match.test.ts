/**
 * PASS 105 (marker: a11y-audit-1) — the orb control selector must match the
 * node orb-ui actually renders.
 *
 * Measured barrier (live DOM on the shipped build, 1280x800):
 *   #orb-stage contains exactly one interactive node:
 *     <button role="button" tabindex="0" aria-label="Speak a command or equation"
 *             aria-describedby="state-line" data-state="idle"
 *             data-orb-a11y-owner='[data-orb-ui-slot="control"]'
 *             class="orb-ui__root orb-ui orb-ui--circle orb-ui__control"
 *             data-orb-ui-slot="root">
 * orb-ui@0.10.2 renders slots root/content/glow/surface; there is NO
 * `data-orb-ui-slot="control"` node. The relay in src/main.ts resolves the
 * control with ORB_ISLAND_CONTROL_SELECTOR, so the selector must match the
 * marked control button (and not the role=group #orb-stage wrapper).
 */
import { describe, expect, it } from "vitest";
import { ORB_ISLAND_CONTROL_SELECTOR, orbA11yPayload, relayOrbA11y } from "../src/ui/orb-island-a11y";
import islandSource from "../src/ui/orb-island.tsx?raw";
import mainSource from "../src/main.ts?raw";

/** Matches a single attribute selector `[name]` or `[name="value"]`. */
function parseSelector(selector: string): { name: string; value: string | null } | null {
  const s = selector.trim();
  const pres = /^\[([a-zA-Z0-9-]+)\]$/.exec(s);
  if (pres) return { name: pres[1], value: null };
  const m = /^\[([a-zA-Z0-9-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\]]*))\]$/.exec(s);
  if (!m) return null;
  return { name: m[1], value: m[3] ?? m[4] ?? m[5] ?? "" };
}

function matches(el: { getAttribute: (n: string) => string | null }, parsed: { name: string; value: string | null }): boolean {
  const v = el.getAttribute(parsed.name);
  if (v === null) return false;
  return parsed.value === null ? true : v === parsed.value;
}

function fakeControl(attrs: Record<string, string | null>) {
  const store = new Map(Object.entries(attrs));
  return {
    getAttribute: (n: string) => (store.has(n) ? (store.get(n) as string | null) : null),
    setAttribute: (n: string, v: string) => void store.set(n, v),
    removeAttribute: (n: string) => void store.delete(n),
    attrs: store,
  };
}

describe("pass105 a11y-audit-1: the orb control selector matches the rendered control", () => {
  it("names a well-formed selector that targets the a11y-owner marker", () => {
    const parsed = parseSelector(ORB_ISLAND_CONTROL_SELECTOR);
    expect(parsed, `selector is not a single attribute selector: ${ORB_ISLAND_CONTROL_SELECTOR}`).not.toBeNull();
    expect(parsed!.name).toBe("data-orb-a11y-owner");
  });

  it("the rendered orb button is matched by the selector and the stage wrapper is not", () => {
    const parsed = parseSelector(ORB_ISLAND_CONTROL_SELECTOR)!;
    const button = fakeControl({
      role: "button",
      tabindex: "0",
      "aria-label": "Speak a command or equation",
      "aria-describedby": "state-line",
      "data-state": "idle",
      "data-orb-a11y-owner": ORB_ISLAND_CONTROL_SELECTOR,
      class: "orb-ui__root orb-ui orb-ui--circle orb-ui__control",
      "data-orb-ui-slot": "root",
    });
    const stage = fakeControl({ id: "orb-stage", role: "group", "aria-pressed": "true" });
    expect(matches(button, parsed)).toBe(true);
    expect(matches(stage, parsed)).toBe(false);
  });

  it("the owner marker React renders for the island is the selector the relay looks up", () => {
    expect(islandSource).toMatch(/\[ORB_A11Y_OWNER_SLOT\]:\s*ORB_ISLAND_CONTROL_SELECTOR/);
    expect(mainSource).toMatch(/querySelector[\s\S]{0,120}ORB_ISLAND_CONTROL_SELECTOR/);
  });

  it("relayOrbA11y mirrors pressed/label onto a control found by that selector and stays idempotent", () => {
    const parsed = parseSelector(ORB_ISLAND_CONTROL_SELECTOR)!;
    const control = fakeControl({ "data-orb-a11y-owner": ORB_ISLAND_CONTROL_SELECTOR, "aria-label": "Speak a command or equation" });
    expect(matches(control, parsed)).toBe(true);

    const stage = fakeControl({ "aria-pressed": "true", "aria-label": "Stop listening. Listening." });
    relayOrbA11y(stage as unknown as Element, control as unknown as Element);
    expect(control.getAttribute("aria-pressed")).toBe("true");
    expect(control.getAttribute("aria-label")).toBe("Stop listening. Listening.");
    expect(stage.getAttribute("aria-pressed")).toBeNull();
    // The observer re-fires after the wrapper's pressed state is removed; the
    // control must keep the pressed value it already received.
    relayOrbA11y(stage as unknown as Element, control as unknown as Element);
    expect(control.getAttribute("aria-pressed")).toBe("true");
    expect(control.getAttribute("aria-label")).toBe("Stop listening. Listening.");
  });
});
