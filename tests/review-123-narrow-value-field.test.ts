// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/**
 * Pass 123: the single-line value field drew as a 160 px-tall box at 320 px.
 *
 * Measured in headless Chromium against the built `dist/`, sweeping viewport
 * widths (no unit test can compute flex layout here):
 *
 *   width | #value-input height | computed flex | .field-row direction
 *   320   | 160 px (before)     | 1 1 160px     | column
 *   360   | 160 px (before)     | 1 1 160px     | column
 *   480   | 160 px (before)     | 1 1 160px     | column
 *   481   |  42 px              | 1 1 160px     | row
 *   700   |  42 px              | 1 1 160px     | row
 *   1280  |  42 px              | 1 1 160px     | row
 *
 * Cause: the desktop rule `flex: 1 1 10rem` sizes the input on the main axis.
 * The `(max-width: 30rem)` block flips `.field-row` to `flex-direction: column`,
 * so that 10rem basis became a HEIGHT (computed `flex: 1 1 160px`). One-line
 * fields are typed into, not composed in, so the tall empty box read as a
 * textarea, pushed Commit/Insert and the whole palette further down (value form
 * 453 px tall at 320 px) and broke the field/figure grouping of the panel.
 *
 * After: the narrow block resets the field to `flex: 0 0 auto` (width is
 * already 100% there), so the height returns to the 2.6rem control minimum:
 * 42 px at 320/360/480 px, and the value form drops 453 -> 335 px at 320 px.
 * The desktop basis is untouched, so 481 px and wider still lay out as a row.
 */

/** The body of the narrow-viewport media query, by brace matching. */
function narrowBlock(): string {
  const start = css.indexOf("@media (max-width: 30rem)");
  expect(start, "the 30rem single-column breakpoint must exist").toBeGreaterThanOrEqual(0);
  let depth = 0;
  let i = css.indexOf("{", start);
  const from = i + 1;
  for (; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  return css.slice(from, i);
}

/**
 * Every declaration body in `source` whose selector list *starts* with this
 * selector. A selector can legitimately appear more than once in the narrow
 * block (the shared `width: 100%` rule, then the `flex` reset), so callers get
 * all of them and pick the one they mean.
 */
function rules(selector: string, source: string): string[] {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const start = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*[,{]`, "g");
  const bodies: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = start.exec(source)) !== null) {
    const open = source.indexOf("{", match.index);
    const close = source.indexOf("}", open);
    bodies.push(source.slice(open + 1, close));
  }
  return bodies;
}

/** The first matching declaration body, or "" so a deletion fails loudly. */
function rule(selector: string, source: string): string {
  return rules(selector, source)[0] ?? "";
}

/** The declaration body that actually sets a property for this selector. */
function ruleSetting(selector: string, property: string, source: string): string {
  return rules(selector, source).find((body) => new RegExp(`${property}\\s*:`).test(body)) ?? "";
}

describe("review-123: the value field stays one line tall when the row stacks", () => {
  it("still turns the field row into a column at the narrow breakpoint", () => {
    // The bug only exists while this is a column; if the stacking is ever
    // removed the override below becomes dead code and this flags it.
    const row = rule(".field-row", narrowBlock());
    expect(row).toMatch(/flex-direction:\s*column/);
  });

  it("does not carry a block-axis flex basis on the stacked text field", () => {
    const field = ruleSetting('.field-row input[type="text"]', "flex", narrowBlock());
    expect(field, "the stacked text field lost its narrow flex override").not.toBe("");
    const flex = field.match(/flex:\s*([^;]+);/)?.[1].trim();
    expect(flex, "the narrow override must set flex").toBeTruthy();
    // `1 1 10rem` (or any non-zero basis length) resolves as a HEIGHT once the
    // row is a column, which is the 160px defect. Auto basis keeps content size.
    expect(flex).toMatch(/^0\s+0\s+auto$/);
    expect(flex).not.toMatch(/rem|px|%/);
  });

  it("keeps the desktop flex basis so the wide layout is unchanged", () => {
    // Read the base rule outside the media query: the first occurrence wins
    // because the narrow override lives further down the file.
    const base = rule('.field-row input[type="text"]', css.split("@media (max-width: 30rem)")[0]);
    expect(base).toMatch(/flex:\s*1\s+1\s+10rem/);
  });

  it("keeps the field full width and the value form in the equation panel", () => {
    const narrow = narrowBlock();
    // Width comes from the shared 100% rule, not from the flex basis we removed.
    const widthRule = ruleSetting('.field-row input[type="text"]', "width", narrow);
    expect(widthRule).toMatch(/width:\s*100%/);
    // And no narrow rule reintroduces a block-axis basis.
    for (const body of rules('.field-row input[type="text"]', narrow)) {
      const flex = body.match(/flex:\s*([^;]+);/);
      if (flex) expect(flex[1].trim()).toBe("0 0 auto");
    }
    const form = html.slice(
      html.indexOf('id="value-form"'),
      html.indexOf("</form>", html.indexOf('id="value-form"')),
    );
    expect(form).toContain('id="value-input"');
    // Still a single-line text input: this fix must not turn it into a textarea.
    expect(form).toMatch(/id="value-input"[\s\S]*?type="text"/);
    expect(form).not.toContain("<textarea");
  });
});
