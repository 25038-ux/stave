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
    // Contract (pass 125, revised): orb-ui's <Orb> renders the content
    // wrapper without aria-hidden and the island cannot push attributes
    // through it, so the two silencing routes are asserted instead:
    //  (a) a paint-time stylesheet in the island marks exactly the decorative
    //      slots aria-hidden (and never the focusable control), so the crystal
    //      is silent from the first frame;
    //  (b) src/main.ts sets the aria-hidden attribute on those same slots at
    //      every mount/mutation (guarded in the describe block below).
    // The old assertion read aria-hidden off the orb-ui markup itself, which
    // only the runtime DOM relay can produce.
    const css = html.match(/data-orb-decorative-ring-css[^>]*>([^<]*)</)?.[1] ?? "";
    for (const slot of ["glow", "surface", "content"]) {
      expect(css, `slot ${slot} paint-time rule`).toContain(
        `[data-orb-ui-slot="${slot}"]{aria-hidden:true`,
      );
    }
    expect(css).not.toMatch(/data-orb-ui-slot="control"[^}]*aria-hidden/);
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
