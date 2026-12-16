// Pass 508 — every ARIA / label id reference in index.html must resolve.
//
// The Voice model fieldset (pass 309) is described by
// aria-describedby="voice-model-status" and made a keyboard stop in pass 507
// so focusing it announces the "Not connected" notice. Every existing test of
// that wiring — review-309, review-319, review-327, review-507 — asserts the
// attribute as a *string*. None of them asserts that the id it points at
// actually exists in the document. A rename of #voice-model-status would leave
// all of those tests green while the fieldset silently lost its description,
// which is exactly the accessibility regression pass 507 was written to fix.
//
// This pass pins the invariant directly: every aria-describedby,
// aria-labelledby, aria-controls, aria-owns, aria-activedescendant and
// label `for` token in index.html must name an element that is present.
// No markup changes, no new ids, no client source touched.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";

/** Every id declared in the document. */
function declaredIds(): Set<string> {
  return new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]));
}

/** Every (attribute, referenced id) pair the document points at. */
function references(): { attr: string; id: string }[] {
  const attrs = [
    "aria-describedby",
    "aria-labelledby",
    "aria-controls",
    "aria-owns",
    "aria-activedescendant",
    "for",
  ];
  const pattern = new RegExp(`\\b(${attrs.join("|")})="([^"]+)"`, "g");
  const found: { attr: string; id: string }[] = [];
  for (const match of html.matchAll(pattern)) {
    for (const token of match[2].split(/\s+/)) {
      if (token) found.push({ attr: match[1], id: token });
    }
  }
  return found;
}

describe("pass 508: every id reference in index.html resolves", () => {
  it("has references to check, so the guard is not vacuous", () => {
    expect(references().length).toBeGreaterThan(50);
    expect(declaredIds().size).toBeGreaterThan(50);
  });

  it("resolves every aria-* and label-for reference to a declared id", () => {
    const ids = declaredIds();
    const dangling = references().filter((ref) => !ids.has(ref.id));
    expect(dangling.map((ref) => `${ref.attr}="${ref.id}"`)).toEqual([]);
  });

  it("keeps the Voice model fieldset's description target present", () => {
    const ids = declaredIds();
    // The fieldset and both of its disabled fields point at the status.
    const fieldset = html.slice(
      html.indexOf('class="voice-model-field"'),
      html.indexOf("</fieldset>", html.indexOf('class="voice-model-field"')),
    );
    expect(fieldset).toContain('aria-describedby="voice-model-status"');
    expect(ids.has("voice-model-status")).toBe(true);
    // The target is the unconnected notice, not some other element.
    const at = html.indexOf('id="voice-model-status"');
    const text = html
      .slice(html.indexOf(">", at) + 1, html.indexOf("</p>", at))
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    expect(text).toContain("Not connected");
  });

  it("declares no duplicate ids, so a reference is never ambiguous", () => {
    const all = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    const seen = new Map<string, number>();
    for (const id of all) seen.set(id, (seen.get(id) ?? 0) + 1);
    const duplicates = [...seen.entries()].filter(([, count]) => count > 1);
    expect(duplicates.map(([id]) => id)).toEqual([]);
  });
});
