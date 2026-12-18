// PASS 13 (testlab: design-no-reduced-motion-safeguard)
// The brief requires reduced-motion safety. Before this pass the stylesheet
// only zeroed *durations* (transition-duration/animation-duration: 0ms) and
// never cancelled animations themselves, so an `infinite` keyframe animation
// (orb-ui paints `orb-radial-spinner 760ms linear infinite` and sets
// `t.style.animation = "orb..."` inline on the orb root) kept running under
// prefers-reduced-motion: reduce — and `html[data-reduced-motion="true"]`.
// The safeguard below is the explicit kill-switch:
//   @media (prefers-reduced-motion: reduce) { *, *::before, *::after {
//     animation: none !important; transition: none !important; } }
// plus the same rules for the in-app reduced-motion toggle.
// Vitest 4 stubs CSS imports and the shared tsconfig lists only vitest globals
// in "types", so node:fs is untyped here (same pattern as tests/C-surface).
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/** Collapse whitespace so the assertions do not depend on CSS formatting. */
const flat = css.replace(/\s+/g, " ");

/** Extract every @media (prefers-reduced-motion: reduce) block body. */
function reduceBlocks(source: string): string[] {
  const blocks: string[] = [];
  const re = /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    let depth = 1;
    let i = match.index + match[0].length;
    const start = i;
    while (i < source.length && depth > 0) {
      const ch = source[i];
      if (ch === "{") depth += 1;
      else if (ch === "}") depth -= 1;
      i += 1;
    }
    blocks.push(source.slice(start, depth === 0 ? i - 1 : i));
  }
  return blocks;
}

describe("pass 13: reduced-motion safeguard cancels motion, not just durations", () => {
  it("has prefers-reduced-motion: reduce media blocks at all", () => {
    expect(reduceBlocks(css).length).toBeGreaterThan(0);
  });

  it("declares a wildcard animation/transition kill-switch under prefers-reduced-motion: reduce", () => {
    const blocks = reduceBlocks(css).map((b) => b.replace(/\s+/g, " "));
    const kill = blocks.find(
      (b) => /animation:\s*none\s*!important/i.test(b) && /transition:\s*none\s*!important/i.test(b),
    );
    expect(kill, "no @media (prefers-reduced-motion: reduce) block sets animation:none!important + transition:none!important").toBeTruthy();
    // ...and it must apply to every element and its pseudo-elements, so no
    // element (in particular the orb-ui orb with its inline animation) can opt out.
    expect(kill).toMatch(/(^|[},])\s*\*\s*,/);
    expect(kill).toMatch(/\*::before/);
    expect(kill).toMatch(/\*::after/);
  });

  it("mirrors the kill-switch for the in-app reduced-motion toggle", () => {
    const re = /html\[data-reduced-motion="?true"?\]\s*[^{]*\{([^}]*)\}/g;
    const bodies: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(flat)) !== null) bodies.push(m[1]);
    const kill = bodies.find(
      (b) => /animation:\s*none\s*!important/i.test(b) && /transition:\s*none\s*!important/i.test(b),
    );
    expect(kill, "html[data-reduced-motion=\"true\"] must also cancel animations/transitions").toBeTruthy();
  });

  it("does not rely solely on zeroed durations (infinite animations still tick)", () => {
    // Regression guard: the safeguard must contain the word `none`, not only
    // `0ms` / `0.01ms`, because `animation-duration: 0ms` on an `infinite`
    // animation leaves the animation attached and re-evaluated every state change.
    expect(flat).toMatch(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/);
    expect(flat).toMatch(/animation:\s*none\s*!important/i);
  });
});
