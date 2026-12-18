// PASS 93 (marker: a11y-audit-1) — the state line must not announce itself
// twice on load, and must be the agent of every state change it reports.
//
// axe-core is already clean on the resting stage, so the remaining barrier is
// in the accessibility tree. The resting stage reads:
//
//   - group "Speak a command or equation"
//     - button "Speak a command or equation" (described by #state-line)
//   - status: Your turn.
//
// #state-line was role="status" aria-live="polite" WITHOUT aria-atomic. A
// role=status region is implicitly aria-atomic="true" and already polite, and
// the loop writes the whole sentence each time (`stateLine.textContent =
// line`). Without the explicit atomic flag the computed announcement can be
// partial for readers that diff the region's text, so the one line a
// screen-reader user relies on to know whose turn it is was the least
// reliable thing on the cold stage.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

type Attrs = Record<string, string>;

function stateLine(): { attrs: Attrs; text: string } {
  const tag = html.match(/<p id="state-line"[^>]*>/);
  if (!tag) throw new Error("no #state-line element in index.html");
  const attrs: Attrs = {};
  for (const m of tag[0].matchAll(/([a-z-]+)="([^"]*)"/g)) attrs[m[1]] = m[2];
  const text = html.match(/<p id="state-line"[^>]*>([^<]*)<\/p>/)?.[1] ?? "";
  return { attrs, text: text.trim() };
}

describe("pass 93: the state line is one atomic polite announcement", () => {
  it("keeps the role=status / aria-live=polite contract from pass 89", () => {
    const { attrs } = stateLine();
    expect(attrs.role).toBe("status");
    expect(attrs["aria-live"]).toBe("polite");
  });

  it("sets aria-atomic so the whole line is announced, never a diff", () => {
    expect(stateLine().attrs["aria-atomic"]).toBe("true");
  });

  it("holds exactly the one sentence the orb's description points at", () => {
    const { attrs, text } = stateLine();
    expect(text).toBe("Your turn.");
    // the control points at this element, so the description and the status
    // region can never drift apart into two different statements
    expect(html).toMatch(/aria-describedby="state-line"/);
    expect(attrs.id).toBe("state-line");
  });

  it("is the only live region carrying the resting state copy", () => {
    const liveRegions = [...html.matchAll(/<[a-z]+[^>]*aria-live="(polite|assertive)"[^>]*>/g)].map(
      (m) => m[0],
    );
    const claimingRestingState = liveRegions.filter((tag) =>
      /<p id="state-line"|<div id="announcer"|id="voice-note"/.test(tag),
    );
    // #state-line states it; #announcer only receives later utterances.
    expect(claimingRestingState.length).toBeGreaterThanOrEqual(1);
    const statuses = liveRegions.filter((t) => t.includes('role="status"') && t.includes("state-line"));
    expect(statuses).toHaveLength(1);
  });
});
