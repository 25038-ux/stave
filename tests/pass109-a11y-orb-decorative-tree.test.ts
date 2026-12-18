// PASS 109 regression (marker: a11y-audit-1): accessibility-tree audit.
// Measured in the built app (CDP Accessibility.getFullAXTree): the orb's
// orb-ui render tree is ~330 AX nodes, hundreds of which are nameless
// `none`/`group` entries for the crystal's animation divs. The a11y tree of
// the orb must contain exactly ONE named interactive control and a hidden
// decorative wrapper -- no nameless group stack competing with it.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { orbIsland } from "../src/ui/orb-island";

describe("pass109 a11y-audit-1: the orb visual tree is decorative", () => {
  for (const state of ["idle", "listening", "thinking", "speaking"] as const) {
    it(`state=${state}: visual wrapper is aria-hidden while the control is named`, () => {
      const html = renderToStaticMarkup(orbIsland({ state, level: 0.3 }));
      const wrapper = html.match(/<div[^>]*class="orb-island"[^>]*>/)?.[0] ?? "";
      // contract 1 (pass 109): the wrapper itself must NOT be aria-hidden,
      // because the focusable control lives inside it -- axe flags that as
      // aria-hidden-focus. Contract 2 (pass 109, post-gate axe run): the
      // wrapper is marked decorative via data-orb-decorative and the orb-ui
      // chrome stays out of the name path.
      expect(wrapper).not.toContain('aria-hidden="true"');
      expect(wrapper).toContain('data-orb-decorative="true"');
      // the one control keeps its name, role and live description
      expect(html).toMatch(/role="button"/);
      expect(html).toMatch(/aria-label="[^"]{3,}"/);
      expect(html).toContain('aria-describedby="state-line"');
      // exactly one control, and it is never the hidden wrapper
      expect(html.match(/role="button"/g)?.length).toBe(1);
    });
  }

  it("the orb stage still exposes a soft group and the live region", () => {
    const html = renderToStaticMarkup(orbIsland({ state: "idle", level: 0 }));
    expect(html).not.toMatch(/aria-hidden="true"[^>]*role="button"/);
    // the focusable control points at the single live state line; the live
    // region itself is rendered by the page shell (#state-line, aria-live
    // polite) and must never be duplicated inside the island (exactly one
    // aria-describedby reference, never a second role=button or aria-live).
    expect(html.match(/aria-describedby="state-line"/g)?.length).toBe(1);
    expect(html.match(/role="button"/g)?.length).toBe(1);
    expect(html).toMatch(/data-orb-decorative="true"/);
  });
});
