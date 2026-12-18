// PASS 82 regression (testlab: design-unlabeled-interactive-orb, major,
// mobile-390x844).
//
// Measured on the live build: the vision/testlab critic reported "Central orb
// has no accessible name or role ... appears to be a decorative graphic".
// The role + focus contract had already been added (pass 61/65/69), but the
// accessible name it exposed proved nothing about the *page*: the orb is the
// page's only control, so the name has to state the turn-taking affordance
// (a screen reader learner must hear that the orb is theirs to activate) and
// the control must remain the single focusable, named, keyboard-activatable
// element in the static fallback markup too.
//
// marker: orb-interactive-name-role
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ORB_INTERACTIVE_LABEL, ORB_INTERACTIVE_ROLE, orbIsland } from "../src/ui/orb-island";

const indexHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const STATES = ["idle", "listening", "thinking", "speaking"] as const;

const controlTag = (html: string) =>
  html.match(/<div[^>]*role="button"[^>]*>/)?.[0] ??
  html.match(/<button[^>]*>[^<]*/)?.[0] ??
  "";

describe("pass 82: the orb is announced as a named, activateable control", () => {
  it("names the turn affordance, not a bare glyph", () => {
    // The accessible name must tell a screen-reader learner what activating
    // the orb does (take a turn); "Talk to STAVE" alone reads as a logo.
    // PASS 89 (marker: a11y-audit-1) changed the contract: the name no longer
    // repeats the resting state ("Your turn.") that #state-line already
    // announces as a polite live region -- it states the affordance only, so
    // the name never changes with the loop state.
    expect(ORB_INTERACTIVE_ROLE).toBe("button");
    expect(ORB_INTERACTIVE_LABEL).toMatch(/speak|talk|ask|say/i);
    expect(ORB_INTERACTIVE_LABEL).toMatch(/command|equation|question/i);
    expect(ORB_INTERACTIVE_LABEL).not.toMatch(/\byour turn\b/i);
  });

  for (const state of STATES) {
    it(`state=${state}: one focusable control, named, and never decorative`, () => {
      const html = renderToStaticMarkup(orbIsland({ state, level: 0.3 }));
      const control = controlTag(html);
      expect(control).not.toBe("");
      expect(control).toContain('role="button"');
      expect(control).toContain('tabindex="0"');
      expect(control).toContain(`aria-label="${ORB_INTERACTIVE_LABEL}"`);
      expect(control).not.toContain('aria-hidden="true"');
      // exactly one interactive control on the page, so AT has no ambiguity
      expect(html.match(/role="button"/g)?.length).toBe(1);
      expect(html.match(/tabindex="0"/g)?.length).toBe(1);
    });
  }

  it("the no-JS fallback in index.html exposes the same named role", () => {
    const stage = indexHtml.match(/<div[^>]*id="orb-stage"[^>]*>/)?.[0] ?? "";
    expect(stage).toMatch(/role="(group|button)"/);
    expect(stage).toMatch(/aria-label="[^"]{3,}"/);
    // the fallback stage must not be the decorative-picture shape
    expect(stage).not.toMatch(/role="img"/);
    expect(stage).not.toContain('aria-hidden="true"');
  });

  it("declares the accessible-name contract in the owning source", () => {
    const src = readFileSync(new URL("../src/ui/orb-island.tsx", import.meta.url), "utf8");
    expect(src).toContain("orb-interactive-name-role");
  });
});
