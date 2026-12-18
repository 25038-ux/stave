import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
// pass 125: raw source of the shell orb relay, read with Vite ?raw so the
// client tsconfig needs no node typings.
import MAIN_TS_SOURCE from "../src/main.ts?raw";
import { orbIsland } from "../src/ui/orb-island";

describe("pass 125: orb crystal layers are silenced for screen readers", () => {
  it("silences every non-focusable orb-ui paint slot, at paint time and at relay time", () => {
    const html = renderToStaticMarkup(orbIsland({ state: "idle", level: 0 }));
    // measured: the orb is a role=button whose painted layers (glow, surface,
    // and the orb-ui content wrapper) reached the AX tree as nameless nodes.
    // Contract (pass 133, marker: a11y-audit-1 — retires the pass 125
    // "paint-time stylesheet" contract): the pass 125 rule
    //   [data-orb-ui-slot="glow"]{aria-hidden:true;pointer-events:none}
    // could never hold: `aria-hidden` is not a CSS property, and orb-ui sets
    // the same slots with INLINE position/display/pointer-events which beat
    // any author sheet rule. The silencing is asserted where it does hold:
    //  (a) orb-ui's own rings (glow, surface) already ship aria-hidden="true";
    //  (b) the island declares the decorative slot list as an attribute
    //      (data-orb-decorative-slots: glow surface content, never control)
    //      and src/main.ts marks exactly those slots aria-hidden at every
    //      mount/mutation (guarded in the describe block below).
    // The ring stylesheet block must stay inert so nothing pretends to style
    // an ARIA attribute or to win against the inline styles.
    const css = html.match(/data-orb-decorative-ring-css[^>]*>([^<]*)</)?.[1] ?? "";
    expect(css.trim()).toBe("");
    for (const slot of ["glow", "surface"]) {
      const tag = html.match(new RegExp(`<[a-z]+[^>]*data-orb-ui-slot="${slot}"[^>]*>`))?.[0] ?? "";
      expect(tag, `slot ${slot} stays aria-hidden in the orb-ui markup`).toContain(
        'aria-hidden="true"',
      );
    }
    const slots = (html.match(/data-orb-decorative-slots="([^"]*)"/)?.[1] ?? "").split(" ");
    for (const slot of ["glow", "surface", "content"]) expect(slots).toContain(slot);
    expect(slots).not.toContain("control");
    // the one focusable control keeps its name, role and description
    // the focusable control is a native <button> with the interactive label;
    // it is the only orb-ui node the decorative rule must leave audible.
    const controlAt = html.search(/<(button|div)[^>]*role="button"/);
    expect(controlAt).toBeGreaterThan(-1);
    const controlOpen = html.slice(controlAt, html.indexOf(">", controlAt) + 1);
    expect(controlOpen).toContain('aria-label="Speak a command or equation"');
    expect(controlOpen).not.toContain('aria-hidden');
  });

  it("keeps the one real control named and described by the state line", () => {
    const html = renderToStaticMarkup(orbIsland({ state: "listening", level: 0.4 }));
    expect(html).toContain('role="button"');
    expect(html).toContain('aria-label="Speak a command or equation"');
    expect(html).toContain('aria-describedby="state-line"');
  });
});

// The orb-ui `circle` theme ships glow/surface aria-hidden but leaves its
// `.orb-ui__content` paint wrapper (which holds those rings) unlabeled, so the
// accessibility tree got a nameless group inside the one role=button. orb-island
// cannot push attributes through orb-ui's <Orb>, so src/main.ts marks the paint
// slots decorative at every mount/mutation. Guard that wiring statically.
describe("pass 125: orb paint slots are silenced at the DOM relay", () => {
  it("orb-island declares the decorative slot list", async () => {
    const mod = await import("../src/ui/orb-island");
    expect(mod.ORB_DECORATIVE_SLOTS).toEqual(["glow", "surface", "content"]);
    expect(mod.orbDecorativeSlotAttrs["data-orb-decorative-slots"]).toContain("content");
  });

  it("src/main.ts sets aria-hidden on every non-focusable orb-ui slot", () => {
    const main = MAIN_TS_SOURCE;
    expect(main).toMatch(/ORB_DECORATIVE_SELECTOR/);
    expect(main).toMatch(/silenceOrbDecorativeLayers/);
    expect(main).toMatch(/aria-hidden", "true"/);
    // the focusable control itself must never be hidden
    expect(main).not.toMatch(/ORB_ISLAND_CONTROL_SELECTOR\]?"\)[^\n]*aria-hidden/);
  });
});
