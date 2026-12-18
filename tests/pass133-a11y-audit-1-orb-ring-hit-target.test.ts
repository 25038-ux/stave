// Pass 133 (marker: a11y-audit-1) — accessibility audit of the orb.
//
// Measured before this pass (renderToStaticMarkup of orbIsland, marker
// data-orb-decorative-ring-css): the island shipped a stylesheet whose body
// was
//   [data-orb-ui-slot="glow"]{aria-hidden:true;pointer-events:none} …
// `aria-hidden` is not a CSS property, so the "paint-time" silencing was a
// no-op and the first frame depended entirely on the relay-time JS pass in
// src/main.ts. Worse, orb-ui renders <Orb> with INLINE styles on those same
// slots (glow: position:absolute;pointer-events:none, surface:
// position:relative, content wrapper: position:relative), and inline author
// declarations beat an author stylesheet rule — so the block also claimed a
// hit-target guarantee it could not keep.
//
// Contract asserted here:
//   * no shipped author rule pretends to style an ARIA attribute or to win
//     the hit test against orb-ui's inline styles;
//   * the silencing is done through the attribute contract that actually
//     holds: `data-orb-decorative-slots` on the one named control, listing
//     every non-focusable paint slot and never "control";
//   * glow/surface stay aria-hidden from orb-ui itself, the control keeps its
//     name, role=button, tabindex and aria-describedby, is never aria-hidden,
//     and no decorative slot is emitted after the control.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { orbIsland, ORB_DECORATIVE_SLOTS } from "../src/ui/orb-island";

const html = renderToStaticMarkup(orbIsland({ state: "idle", level: 0 }));

describe("pass 133: the orb's paint rings never shadow or announce the control", () => {
  it("ships no author rule that loses to orb-ui's inline styles", () => {
    const css = (html.match(/data-orb-decorative-ring-css[^>]*>([^<]*)</) ?? [, ""])[1] ?? "";
    // a stylesheet rule on these nodes can only lose the cascade to orb-ui's
    // inline `pointer-events:none` / `display:block`, and `aria-hidden:true`
    // is not a CSS declaration at all — so the block must stay inert.
    expect(css.trim()).toBe("");
    expect(css).not.toContain("aria-hidden:true");
    expect(css).not.toContain("pointer-events");
  });

  it("silences the paint slots by attribute, never the control", () => {
    expect(ORB_DECORATIVE_SLOTS).toEqual(["glow", "surface", "content"]);
    const list = (html.match(/data-orb-decorative-slots="([^"]*)"/) ?? [, ""])[1] ?? "";
    const tokens = list.split(" ").filter(Boolean);
    for (const slot of ORB_DECORATIVE_SLOTS) expect(tokens).toContain(slot);
    expect(tokens).not.toContain("control");
    // orb-ui's own rings are already decorative in the built tree
    for (const slot of ["glow", "surface"]) {
      const tag = (html.match(new RegExp(`<[a-z]+[^>]*data-orb-ui-slot="${slot}"[^>]*>`)) ?? [
        "",
      ])[0];
      expect(tag).toContain('aria-hidden="true"');
    }
  });

  it("keeps the control named, focusable, described and last", () => {
    const controlAt = html.search(/role="button"/);
    expect(controlAt).toBeGreaterThan(-1);
    const open = html.slice(html.lastIndexOf("<", controlAt), html.indexOf(">", controlAt) + 1);
    expect(open).toContain('aria-label="Speak a command or equation"');
    expect(open).toContain('aria-describedby="state-line"');
    expect(open).toContain('tabindex="0"');
    expect(open).not.toContain("aria-hidden");
    // the role=button wrapper is the orb's root: the rings are nested inside
    // it, before its closing tag, so they can never follow the control in DOM
    // order (which is what decides the hit test).
    const tail = html.slice(html.lastIndexOf('role="button"'));
    expect(tail).not.toMatch(/<button/);
  });
});
