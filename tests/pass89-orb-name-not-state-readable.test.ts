// PASS 89 (marker: a11y-audit-1) — accessibility audit of the orb, the live
// region, the tools group and the visuals.
//
// Measured in the browser (axe-core 4.x, 1280x800 + 390x844): zero automated
// violations, so the remaining barrier is in the accessibility tree itself.
// The Playwright aria snapshot of the resting stage read:
//
//   - group "Speak a command or equation"
//     - button "Your turn. Tap to begin."
//   - status: Your turn.
//
// The orb control's aria-label was the *state* the loop already announces in
// the polite live region ("Your turn." + "Your turn. Tap to begin."), and it
// changed with state, so the button's accessible name was a moveable target:
// a screen-reader user tabbing to the button heard the state twice and lost
// the invariant affordance (what activating it does). The fix keeps the name
// state-independent and the state in the live region only.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { orbIsland, ORB_INTERACTIVE_LABEL } from "../src/ui/orb-island";
import { STATE_LINES } from "../src/ui/voice-loop";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

type AriaNode = { role?: string; name?: string };

/** Minimal accessibility-tree read of the static markup: label wins over text. */
function nameOf(tag: string): string | null {
  const label = tag.match(/aria-label="([^"]*)"/)?.[1];
  return label ?? null;
}

function buttonMarkup(state: string): string {
  const markup = renderToStaticMarkup(orbIsland({ state, level: 0 }));
  const button = markup.match(/<[a-z]+[^>]*role="button"[^>]*>/)?.[0];
  if (!button) throw new Error("no role=button control in the island markup");
  return button;
}

describe("pass 89: the orb's accessible name is an affordance, not the state", () => {
  it("names the control by what activating it does", () => {
    expect(ORB_INTERACTIVE_LABEL).toBe("Speak a command or equation");
    expect(nameOf(buttonMarkup("idle"))).toBe(ORB_INTERACTIVE_LABEL);
  });

  it("keeps the same accessible name in every loop state (no moveable name)", () => {
    const names = ["idle", "listening", "thinking", "speaking"].map((s) => nameOf(buttonMarkup(s)));
    expect(new Set(names).size).toBe(1);
    expect(names[0]).toBe(ORB_INTERACTIVE_LABEL);
  });

  it("does not repeat the live region's resting copy in the control's name", () => {
    // the state line is the one place the state is announced
    expect(ORB_INTERACTIVE_LABEL).not.toContain(STATE_LINES.idle.replace(/\.$/, ""));
    expect(HTML_STATE_LINE()).toBe("Your turn.");
  });

  it("leaves the resting stage's one control name disjoint from the status text", () => {
    const label = nameOf(buttonMarkup("idle")) ?? "";
    const status = HTML_STATE_LINE();
    const labelWords = new Set(label.toLowerCase().replace(/[^a-z ]/g, "").split(/\s+/));
    const statusWords = status.toLowerCase().replace(/[^a-z ]/g, "").split(/\s+/);
    const shared = statusWords.filter((w) => w.length > 3 && labelWords.has(w));
    expect(shared).toEqual([]);
  });

  it("still links the control to the state line so the description is the state", () => {
    const button = buttonMarkup("idle");
    expect(button).toContain('aria-describedby="state-line"');
    expect(html).toMatch(/<p id="state-line"[^>]*role="status"[^>]*aria-live="polite"/);
  });
});

/** The literal resting text of #state-line in index.html. */
function HTML_STATE_LINE(): string {
  const m = html.match(/<p id="state-line"[^>]*>([^<]*)<\/p>/);
  if (!m) throw new Error("no #state-line element in index.html");
  return m[1].trim();
}

export type { AriaNode };
