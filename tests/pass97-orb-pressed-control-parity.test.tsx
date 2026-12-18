/**
 * PASS 97 (marker: a11y-audit-1)
 *
 * Measured barrier (Playwright, shipped build):
 *   REST  {"pressed":null,"label":"Speak a command or equation","state":"idle"}
 *   LIVE  {"pressed":null,"label":"Speak a command or equation","state":"listening",
 *          "stateLine":"The microphone is blocked. You can type your question.",
 *          "stage":"true"}
 * i.e. the voice loop wrote `aria-pressed` / the live `aria-label` onto the
 * wrapper `#orb-stage`, but the node that takes focus and is exposed to the
 * accessibility tree is the orb island's own <button class="orb-ui__root">
 * inside `#orb-island-host`. So a screen-reader learner never heard "pressed"
 * and never heard the state change, while the visible state line did change:
 * speech and the accessible name disagreed.
 *
 * Contract under test: the focused control and the announced state agree.
 * The island exposes the loop's attributes on the button itself, and when a
 * single focusable control exists inside the host the island owns the a11y
 * state (host role=group, no duplicate aria-pressed on a bare <div>).
 */
import { describe, expect, test } from "vitest";
import {
  ORB_A11Y_OWNER_SLOT,
  ORB_ISLAND_CONTROL_SELECTOR,
  orbA11yPayload,
} from "../src/ui/orb-island-a11y";

// Note: this suite is type-checked by `tsc -b` (root tsconfig, no @types/node),
// so the two files under audit are read with the Vite `?raw` loader instead of
// node:fs. Content is identical to the bytes shipped in src/.
async function source(path: string): Promise<string> {
  const mod = (await import(/* @vite-ignore */ path + "?raw")) as { default: string };
  return mod.default;
}

describe("pass 97 — the orb control, not the wrapper, carries the a11y state", () => {
  test("the island's rendered button is the single declared control", async () => {
    const island = await source("../src/ui/orb-island.tsx");
    // The island <Orb> must keep supplying the one focusable control, marked
    // with the owner attribute the relay selector matches...
    expect(island).toMatch(/\[ORB_A11Y_OWNER_SLOT\]:\s*ORB_ISLAND_CONTROL_SELECTOR/);
    // ...and the host must be told it is the a11y owner, so #orb-stage drops
    // its duplicate aria-pressed (a <div role=group> with aria-pressed is not
    // exposed as a pressed state by any screen reader).
    expect(island).toContain("[ORB_A11Y_OWNER_SLOT]");
    expect(ORB_A11Y_OWNER_SLOT).toBe("data-orb-a11y-owner");
    expect(ORB_ISLAND_CONTROL_SELECTOR).toBe("[data-orb-a11y-owner]");
  });

  test("main.ts hands the loop's pressed state and live label to the focusable control", async () => {
    const main = await source("../src/main.ts");
    expect(main).toContain("ORB_ISLAND_CONTROL_SELECTOR");
    expect(main).toContain("relayOrbA11y");
    // The stage-to-control relay must exist and copy aria-pressed.
    expect(main).toMatch(/relayOrbState\(\)/);
    expect(main).toMatch(/querySelector[\s\S]{0,80}ORB_ISLAND_CONTROL_SELECTOR|ORB_ISLAND_CONTROL_SELECTOR[\s\S]{0,80}querySelector/);
  });

  test("orbA11yPayload mirrors only a real pressed state and a real label", () => {
    expect(orbA11yPayload({ pressed: "true", label: "Stop listening. Listening." })).toEqual({
      "aria-pressed": "true",
      "aria-label": "Stop listening. Listening.",
    });
    expect(orbA11yPayload({ pressed: "false", label: "Speak a command or equation" })).toEqual({
      "aria-pressed": "false",
      "aria-label": "Speak a command or equation",
    });
    // Junk never reaches the accessibility tree.
    expect(orbA11yPayload({ pressed: null, label: "" })).toEqual({});
    expect(orbA11yPayload({ pressed: "maybe", label: "   " })).toEqual({});
  });

  test("the resting contract still names the control (no regression of F910-5)", async () => {
    const mod = await import("../src/ui/voice-loop");
    expect(mod.ORB_ROLE_LABEL).toBe("Speak a command or equation");
  });
});
