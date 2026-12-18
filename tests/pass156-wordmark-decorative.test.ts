// PASS 156 regression (testlab: design-unlabeled-decorative-wordmark, minor)
// Measured on mobile-390x844 against the live build: the `stave.` wordmark in
// index.html carried no aria-hidden and no role, so a screen reader announces
// "stave" as an unlabeled heading on every navigation even though the visible
// wordmark is purely decorative chrome (the app's name is already conveyed by
// the page title, the skip link and the orb's own accessible name).
//
// Contract pinned here:
//   1. the decorative `.brand h1` wordmark is hidden from the accessibility
//      tree (aria-hidden="true") so it is never read out of context;
//   2. the `.wordmark-dot` period stays hidden too (regression of pass 12 /
//      pass 41's dot contract);
//   3. hiding the wordmark must not hide anything focusable or the live state
//      line — the one announced element on the resting stage stays announced.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

/** The `class="brand"` wrapper block, up to its closing heading. */
function brandBlock(): string {
  const start = html.indexOf('<div class="brand">');
  if (start < 0) throw new Error('no <div class="brand"> in index.html');
  const end = html.indexOf("</div>", start);
  return html.slice(start, end);
}

describe("pass 156: the decorative stave. wordmark is hidden from AT", () => {
  it("marks the .brand wordmark aria-hidden so it is not announced out of context", () => {
    const block = brandBlock();
    const h1 = block.match(/<h1[^>]*>/)?.[0] ?? "";
    expect(h1, "an <h1> wordmark must exist in the brand block").not.toBe("");
    expect(h1).toContain('aria-hidden="true"');
  });

  it("keeps the wordmark dot hidden as well", () => {
    const block = brandBlock();
    const dot = block.match(/<span[^>]*class="wordmark-dot"[^>]*>/)?.[0] ?? "";
    expect(dot, "the .wordmark-dot span must exist").not.toBe("");
    expect(dot).toContain('aria-hidden="true"');
  });

  it("hides only the wordmark: nothing focusable inside the brand block", () => {
    const block = brandBlock();
    expect(block).not.toMatch(/<a\b|<button\b|tabindex=/);
  });

  it("leaves the live state line announced (not swept into aria-hidden)", () => {
    const stateLine = html.match(/<[a-z][^>]*\bid="state-line"[^>]*>/)?.[0] ?? "";
    expect(stateLine, "a #state-line element must exist").not.toBe("");
    expect(stateLine).toContain('role="status"');
    expect(stateLine).not.toContain('aria-hidden="true"');
  });
});
