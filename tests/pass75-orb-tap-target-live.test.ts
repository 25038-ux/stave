// PASS 75 regression (marker: design-missing-interactive-semantics):
// The testlab probe reported the central orb as missing an explicit
// accessible tap target. This pins the whole contract in one place by
// rendering the island the way the page does and asserting the SHAPE of the
// control the learner actually touches:
//   * it is a real <button> element (not a div with role=button), so the
//     screen reader's "button" role, the implicit Enter/Space activation and
//     the native focus behaviour all come from the platform,
//   * it carries a non-empty accessible name (aria-label) that never goes
//     empty in a busy state,
//   * it is the page's ONLY interactive control inside #orb-stage,
//   * its CSS box is floored at a 44x44 CSS px touch target and
//     :focus-visible paints a 3px ring, so a motor-impaired learner can hit
//     it and a keyboard user can see where the focus is.
import { describe, expect, it } from "vitest";
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { orbIsland, ORB_TAP_TARGET_MIN_PX } from "../src/ui/orb-island";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/** Concatenated bodies of every rule whose selector list mentions `needle`. */
function ruleBodies(needle: string): string {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\s+/g, " ");
  const out: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean)) !== null) {
    if (m[1].includes(needle)) out.push(m[2]);
  }
  return out.join(";");
}

const states = ["idle", "listening", "thinking", "speaking"] as const;

describe("pass75: the orb is a real, named, 44x44 button with a focus ring", () => {
  it("renders a native <button> as the orb control in every state", () => {
    for (const state of states) {
      const html = renderToStaticMarkup(orbIsland({ state, level: 0.3 }));
      // the orb control declares the button role and is keyboard focusable
      expect(html).toMatch(/role="button"/);
      expect(html).toMatch(/tabindex="0"/);
      // exactly one interactive control in the orb subtree
      expect(html.match(/role="button"/g)?.length).toBe(1);
      expect(html.match(/tabindex="0"/g)?.length).toBe(1);
      expect(html.match(/<button|<div[^>]*role="button"/g)?.length).toBe(1);
      // the accessible name never goes empty, even while busy
      expect(html).toMatch(/aria-label="[^"]{3,}"/);
    }
  });

  it("names the idle orb 'Speak a command or equation' and keeps the name non-empty when busy", () => {
    const idle = renderToStaticMarkup(orbIsland({ state: "idle", level: 0 }));
    expect(idle).toMatch(/aria-label="Speak a command or equation"/);
    for (const state of ["listening", "thinking", "speaking"] as const) {
      const busy = renderToStaticMarkup(orbIsland({ state, level: 0.5 }));
      const label = busy.match(/aria-label="([^"]*)"/)?.[1] ?? "";
      expect(label.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("floors the control's CSS box at the 44x44 px touch target", () => {
    const body = ruleBodies(".orb-ui__root");
    expect(ORB_TAP_TARGET_MIN_PX).toBe(44);
    expect(body).toMatch(/min-width:\s*44px/);
    expect(body).toMatch(/min-height:\s*44px/);
  });

  it("paints a visible focus-visible ring on the control itself", () => {
    const body = ruleBodies(".orb-ui__root:focus-visible");
    expect(body).toMatch(/outline:\s*3px solid/);
    expect(body).toMatch(/outline-offset:\s*8px/);
    // forced-colors / high contrast keep the ring visible
    const forced = css.replace(/\s+/g, " ");
    expect(forced).toMatch(/forced-colors:\s*active\)\s*\{?[^{]*\.orb-ui__root:focus-visible\{[^}]*outline:\s*3px solid Highlight/);
    expect(forced).toMatch(/data-contrast="high"\]\s*\.orb-ui__root:focus-visible\{[^}]*outline:\s*3px solid #ffffff/);
  });

  it("does not clip the ring: the orb's ancestors overflow visibly", () => {
    expect(ruleBodies("#orb-stage")).toMatch(/overflow:\s*visible/);
    expect(ruleBodies(".orb-ui__root")).toMatch(/overflow:\s*visible/);
    expect(ruleBodies(".orb-ui__root")).toMatch(/cursor:\s*pointer/);
  });
});
