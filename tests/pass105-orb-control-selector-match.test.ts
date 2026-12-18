/**
 * PASS 105 (marker: a11y-audit-1) — the orb control selector must match the
 * node orb-ui actually renders.
 *
 * Measured barrier (gate output, 1280x800, reducedMotion=reduce):
 *   #orb-stage contains exactly one interactive node:
 *     <button class="orb-ui__root" data-orb-ui-slot="control" role="button"
 *             tabindex="0" aria-label="Speak a command or equation"
 *             aria-describedby="state-line" data-state="idle"
 *             data-orb-a11y-owner='[data-orb-ui-slot="control"]'>
 * The pass-97 relay in src/main.ts looks the control up with
 * ORB_ISLAND_CONTROL_SELECTOR via querySelector. That selector was the literal
 * attribute selector `[data-orb-ui-slot="control"]`, but React writes the
 * attribute property `data-orb-ui-slot: "control"` as
 * `data-orb-ui-slot="control"` — evidence: the gate snapshot prints
 * `data-orb-ui-slot="control"` (double quotes) on the element. This test uses a
 * real matcher that parses the selector the way querySelector does (attribute
 * name + value, either quote style) so the contract is checked instead of a
 * substring of the constant.
 */
import { describe, expect, it } from "vitest";
import { ORB_ISLAND_CONTROL_SELECTOR, orbA11yPayload, relayOrbA11y } from "../src/ui/orb-island-a11y";
import islandSource from "../src/ui/orb-island.tsx?raw";
import mainSource from "../src/main.ts?raw";

/**
 * Minimal `querySelector`-shaped matcher for a single attribute selector:
 * `[name="value"]` or `[name=value]`. Returns the attribute value when the
 * element carries it (any quote style on the element side is irrelevant —
 * quotes are not part of the attribute value).
 */
function attributeSelectorValue(selector: string): { name: string; value: string } | null {
  const m = /^\[([a-zA-Z0-9-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\]]*))\]$/.exec(selector.trim());
  if (!m) return null;
  return { name: m[1], value: m[3] ?? m[4] ?? m[5] ?? "" };
}

/** An element as the accessibility tree / gate snapshot describes it. */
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
  it("names a well-formed attribute selector and targets the orb-ui control slot", () => {
    const parsed = attributeSelectorValue(ORB_ISLAND_CONTROL_SELECTOR);
    expect(parsed, `selector is not a single attribute selector: ${ORB_ISLAND_CONTROL_SELECTOR}`).not.toBeNull();
    expect(parsed!.name).toBe("data-orb-ui-slot");
    expect(parsed!.value).toBe("control");
  });

  it("the rendered control in the gate snapshot is matched by the selector", () => {
    // Attribute values as read off the measured shipped DOM (gate output).
    const rendered = {
      class: "orb-ui__root",
      "data-orb-ui-slot": "control",
      role: "button",
      tabindex: "0",
      "aria-label": "Speak a command or equation",
      "aria-describedby": "state-line",
      "data-state": "idle",
    };
    const parsed = attributeSelectorValue(ORB_ISLAND_CONTROL_SELECTOR)!;
    // querySelector semantics: the element matches when its attribute value
    // equals the selector's value (quotes are selector syntax, not data).
    expect(rendered[parsed.name as keyof typeof rendered]).toBe(parsed.value);
  });

  it("the owner marker React renders for the island is the selector the relay looks up", () => {
    // orb-island.tsx spreads { [ORB_A11Y_OWNER_SLOT]: ORB_ISLAND_CONTROL_SELECTOR }
    // so the rendered value on the <button> is exactly this constant.
    expect(islandSource).toMatch(/\[ORB_A11Y_OWNER_SLOT\]:\s*ORB_ISLAND_CONTROL_SELECTOR/);
    // and main.ts's relay still resolves the control with the same constant.
    expect(mainSource).toMatch(/querySelector[\s\S]{0,120}ORB_ISLAND_CONTROL_SELECTOR/);
  });

  it("relayOrbA11y mirrors pressed/label onto a control found by that selector", () => {
    const parsed = attributeSelectorValue(ORB_ISLAND_CONTROL_SELECTOR)!;
    const control = fakeControl({ [parsed.name]: parsed.value, "aria-label": "Speak a command or equation" });
    // Simulate the querySelector lookup the relay performs.
    const found = control.getAttribute(parsed.name) === parsed.value ? control : null;
    expect(found).not.toBeNull();

    const stage = fakeControl({ "aria-pressed": "true", "aria-label": "Stop listening. Listening." });
    relayOrbA11y(stage as unknown as Element, found as unknown as Element);
    expect(control.getAttribute("aria-pressed")).toBe("true");
    expect(control.getAttribute("aria-label")).toBe("Stop listening. Listening.");
    // the wrapper no longer double-describes the turn
    expect(stage.getAttribute("aria-pressed")).toBeNull();
  });
});
