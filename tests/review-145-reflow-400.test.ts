// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
 * Pass 145: A12 was NOTRUN -- "400 % browser zoom with no horizontal scrolling was
 * not measured". It is now measured in headless Chromium against the built document
 * at a 320 x 256 CSS-pixel layout viewport (a 1280 x 1024 window at 400 % zoom, the
 * WCAG 1.4.10 reflow condition). Measured, per view: document scrollWidth ===
 * innerWidth (320) with no overflowing element, and no element whose overflow is
 * hidden clipping content, in six states -- idle, deep cursor, help dialog, value
 * field, graph panel, jump menu. Focus was walked through all 79 focusable
 * controls at 320 x 256: none landed off-screen and none was covered by another
 * element (WCAG 2.2 2.4.11), and the help dialog scrolls internally with its Close
 * button and last shortcut row reachable.
 *
 * npm test has no browser, so this file pins the stylesheet invariants that keep
 * that measurement true: nothing may demand more width than the 400 % viewport
 * offers, and the one-column rules that produce the reflow must stay in place.
 * A real layout regression still needs the browser walk; this is the cheap net in
 * front of it.
 */

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** 320 CSS px is the layout width of a 1280 px window at 400 % zoom. */
const ZOOM_VIEWPORT_PX = 320;
const REM_PX = 16;
/** Deliberately generous: a `ch` is narrower than this in every shipped face. */
const CH_PX = 16;

type Rule = { selectors: string[]; body: string };

function rules(source: string): Rule[] {
  const out: Rule[] = [];
  const pattern = /([^{}@]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    out.push({
      selectors: match[1]
        .split(",")
        .map((part) => part.trim().replace(/\s+/g, " "))
        .filter(Boolean),
      body: match[2],
    });
  }
  return out;
}

const allRules = rules(css);

/** Every `property: value` declaration in the sheet, with its selector for messages. */
const declarations = allRules.flatMap((rule) =>
  rule.body
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const at = part.indexOf(":");
      return {
        selectors: rule.selectors,
        property: part.slice(0, at).trim().toLowerCase(),
        value: part.slice(at + 1).trim(),
      };
    })
    .filter((decl) => decl.property.length > 0),
);

/** Resolves a length to CSS px, or null when the unit is not a static length. */
function toPx(value: string): number | null {
  const match = /^([\d.]+)(px|rem|em|ch)$/.exec(value.trim());
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return null;
  switch (match[2]) {
    case "px":
      return amount;
    case "rem":
    case "em":
      return amount * REM_PX;
    default:
      return amount * CH_PX;
  }
}

/** The body of the `@media (max-width: 30rem)` block, via brace matching. */
function narrowBlock(source: string): string {
  const header = source.indexOf("@media (max-width: 30rem)");
  expect(header, "the 30rem one-column breakpoint must exist").toBeGreaterThanOrEqual(0);
  const open = source.indexOf("{", header);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, i);
    }
  }
  throw new Error("unterminated @media (max-width: 30rem) block");
}

describe("A12 reflow at 400 % zoom (one column, no sideways scroll)", () => {
  it("never asks for more width than the 400 % viewport offers", () => {
    const offenders: string[] = [];
    for (const decl of declarations) {
      const wide =
        decl.property === "min-width" ||
        decl.property === "width" ||
        decl.property === "flex-basis" ||
        decl.property === "inline-size" ||
        decl.property === "min-inline-size";
      if (!wide) continue;
      const px = toPx(decl.value);
      if (px === null) continue;
      if (px > ZOOM_VIEWPORT_PX) {
        offenders.push(`${decl.selectors.join(", ")} { ${decl.property}: ${decl.value} }`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("keeps the horizontal rows stacking vertically in the narrow breakpoint", () => {
    const narrow = rules(narrowBlock(css));
    for (const selector of [".field-row", ".playback", ".button-row"]) {
      const rule = narrow.find((candidate) => candidate.selectors.includes(selector));
      expect(rule, `${selector} must be restyled at the 30rem breakpoint`).toBeDefined();
      expect(rule?.body, `${selector} must stack, not stay a row`).toMatch(
        /flex-direction:\s*column/,
      );
    }
  });

  it("keeps the narrow value field at its normal height (pass 123)", () => {
    // At this breakpoint `.field-row` is a column, so a `flex: 1 1 10rem` basis
    // would resolve on the block axis and stretch the one-line input to 160 px.
    // The selector appears twice in the breakpoint: once in the grouped
    // `width: 100%` rule and once in this reset. Read every matching body.
    const narrow = narrowBlock(css);
    const bodies = rules(narrow)
      .filter((candidate) => candidate.selectors.includes('.field-row input[type="text"]'))
      .map((candidate) => candidate.body)
      .join(";");
    expect(bodies).toMatch(/flex:\s*0 0 auto/);
  });
});
