// Pass 180: the cursor ring must not outlive focus on the editable equation.
//
// Reproduced in Chromium against the previous build: the selected node kept
// `inset 0 0 0 2px #718524` (3.37:1 on its #e4edbd tint) after the help dialog
// took focus and after a background click, while `#expression` no longer matched
// `:focus-visible`. A ring that survives focus loss advertises focus the surface
// does not have, and it competes with the real focus ring (2px `--accent`, offset
// 2px) the keyboard user is looking for. The tint alone still marks the cursor,
// and the read-only instructor mirror keeps its ring: it follows the cursor and
// is never focusable.
//
// Vitest stubs CSS imports to an empty string even with `?raw`, so the
// stylesheet is read from disk. The shared tsconfig lists only vitest globals
// in "types", so node:fs is untyped here.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

type Rule = { selectors: string[]; body: string; media: boolean };

/** Flat list of style rules, including ones nested in @media blocks. */
function collectRules(
  source: string,
  start = 0,
  end = source.length,
  media = false,
): Rule[] {
  const rules: Rule[] = [];
  let i = start;
  while (i < end) {
    const open = source.indexOf("{", i);
    if (open < 0 || open >= end) break;
    // Leading block comments belong to the rule, not to its selector list.
    const header = source.slice(i, open).replace(/\/\*[\s\S]*?\*\//g, "").trim();
    let depth = 0;
    let close = -1;
    for (let j = open; j < source.length; j += 1) {
      if (source[j] === "{") depth += 1;
      else if (source[j] === "}") {
        depth -= 1;
        if (depth === 0) {
          close = j;
          break;
        }
      }
    }
    if (close < 0) throw new Error("unbalanced stylesheet");
    const body = source.slice(open + 1, close);
    if (header.startsWith("@")) {
      rules.push(...collectRules(source, open + 1, close, true));
    } else if (header) {
      rules.push({ selectors: header.split(",").map((s) => s.trim()), body, media });
    }
    i = close + 1;
  }
  return rules;
}

const rules = collectRules(css);

function bodyFor(selector: string): string {
  // Forced-colors overrides live in @media and are pinned by the pass-68 test.
  const matches = rules.filter(
    (rule) => !rule.media && rule.selectors.includes(selector),
  );
  expect(matches.length, `expected exactly one rule for ${selector}`).toBe(1);
  return matches[0].body;
}

describe("pass 180 — the cursor ring is scoped to focus on the editable surface", () => {
  it("keeps the ring declarations used while the surface is focused", () => {
    expect(bodyFor('.math-surface .m-node[data-selected="true"]')).toContain(
      "box-shadow: inset 0 0 0 2px var(--accent)",
    );
    expect(
      bodyFor('html:not([data-mirror="1"]) .math-surface .m-node[data-selected="true"]'),
    ).toContain("box-shadow: inset 0 0 0 2px #718524");
  });

  it("suppresses the ring when focus is outside the editable surface", () => {
    expect(
      bodyFor(
        '#expression:not(:focus-within) .math-surface:not(.math-readonly) .m-node[data-selected="true"]',
      ),
    ).toContain("box-shadow: none");
    expect(
      bodyFor(
        'html:not([data-mirror="1"]) #expression:not(:focus-within) .math-surface .m-node[data-selected="true"]',
      ),
    ).toContain("box-shadow: none");
  });

  it("leaves the read-only instructor mirror and the focus ring itself alone", () => {
    // The dark-theme override exempts read-only surfaces, so a mirror node that
    // follows the cursor keeps its ring while the student's editor does not.
    const darkOverride = bodyFor(
      '#expression:not(:focus-within) .math-surface:not(.math-readonly) .m-node[data-selected="true"]',
    );
    expect(darkOverride).toContain("box-shadow: none");
    const darkSelector =
      '#expression:not(:focus-within) .math-surface:not(.math-readonly) .m-node[data-selected="true"]';
    expect(
      rules.some((rule) => !rule.media && rule.selectors.includes(darkSelector)),
    ).toBe(true);
    const mirrorSuppressors = rules.filter(
      (rule) =>
        !rule.media &&
        rule.selectors.some((selector) => selector.startsWith(".math-readonly")) &&
        rule.body.includes("box-shadow: none"),
    );
    expect(mirrorSuppressors).toHaveLength(0);
  });

  it("still marks the cursor by tint when focus is elsewhere", () => {
    const paper = bodyFor(
      'html:not([data-mirror="1"]) .math-surface .m-node[data-selected="true"]',
    );
    expect(paper).toContain("background: #e4edbd");
    expect(paper).not.toContain("background: none");
  });
});
