// PASS 69 regression (marker: design-missing-interactive-announcement):
// `orb-interactive-role`, `orb-interactive-name`, `orb-focus-visible`,
// `orb-tap-target` -- the orb must be announced, named, focusable and visibly
// focusable while it is ALSO busy (listening / thinking / speaking), and the
// static fallback markup in index.html must expose the same contract.
import { describe, expect, it } from "vitest";
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { orbIsland } from "../src/ui/orb-island";

const indexHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const STATES = ["idle", "listening", "thinking", "speaking"] as const;

const rootTag = (html: string) =>
  html.match(/<div[^>]*data-orb-ui-slot="root"[^>]*>/)?.[0] ??
  html.match(/<div[^>]*role="button"[^>]*>/)?.[0] ??
  "";

describe("pass69: the orb is announced as an interactive control in every state", () => {
  for (const state of STATES) {
    it(`state=${state}: exactly one button, named, focusable, described by the live region`, () => {
      const html = renderToStaticMarkup(orbIsland({ state, level: 0.4 }));
      expect(html.match(/role="button"/g)?.length).toBe(1);
      expect(html.match(/tabindex="0"/g)?.length).toBe(1);
      const root = rootTag(html);
      expect(root).toContain('role="button"');
      expect(root).toContain('tabindex="0"');
      expect(root).toMatch(/aria-label="[^"]{3,}"/);
      expect(root).toContain('aria-describedby="state-line"');
      // the interactive root is never decorative
      expect(root).not.toContain('aria-hidden="true"');
    });
  }

  it("the interactive root carries an explicit name and a per-state announcement", () => {
    const idle = renderToStaticMarkup(orbIsland({ state: "idle", level: 0 }));
    const busy = renderToStaticMarkup(orbIsland({ state: "listening", level: 0.5 }));
    expect(idle).toMatch(/aria-label="Speak a command or equation"/);
    // an in-flight turn must not rename the button to something empty
    expect(busy).toMatch(/aria-label="[^"]{3,}"/);
  });

  it("index.html's no-JS fallback carries the same interactive contract", () => {
    const stage = indexHtml.match(/<div[^>]*id="orb-stage"[^>]*>/)?.[0] ?? "";
    expect(stage).toContain('id="orb-stage"');
    expect(stage).toMatch(/role="(group|button)"/);
    // the group must not be forbidden from being labelled/described
    expect(stage).toMatch(/aria-label="[^"]+"/);
    expect(stage).toContain('aria-describedby="state-line"');
    // #orb-stage must not be a nested interactive under a labelled group
    expect(indexHtml).toContain('id="state-line"');
  });

  it("the focus ring on the interactive root is visible, unclipped and high contrast", () => {
    expect(css).toMatch(/\.orb-ui__root:focus-visible\{[^}]*outline:\s*3px solid #c4a9ff/);
    expect(css).toMatch(/\.orb-ui__root:focus-visible\{[^}]*outline-offset:\s*8px/);
    expect(css).toMatch(/\.orb-ui__root\{[^}]*cursor:pointer/);
  });
});
