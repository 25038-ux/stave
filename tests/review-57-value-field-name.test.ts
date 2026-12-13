/**
 * Pass 57: Label in Name for the selected-node value field (WCAG 2.5.3).
 *
 * Measured before this change in headless Chromium against the built `dist/`:
 * the visible `<label for="value-input">` said "Selected node value", but
 * `src/main.ts` replaced the field name with `aria-label="Value of exponent 2"`.
 * The accessibility tree therefore exposed
 *   textbox "Value of exponent 2"
 * with "Selected node value" as unassociated paragraph text beside it. None of
 * that name is visible on screen, so a speech-input user saying "click Selected
 * node value" cannot reach the field, and a screen-reader user hears a floating
 * label followed by a differently-named edit field.
 *
 * The fix keeps the visible words as the start of the accessible name: the
 * label owns the id `value-label` with a visually hidden `#value-node` span for
 * the current node, and the input points at it with `aria-labelledby`.
 *
 * These are static-source assertions. The measured browser name is recorded in
 * `docs/a11y.md` (review-57) and is not claimed as screen-reader evidence.
 */
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import mainSource from "../src/main.ts?raw";

/** Opening tag of the element carrying `id="<id>"`, whitespace collapsed. */
function openTag(id: string): string {
  const index = html.indexOf(`id="${id}"`);
  expect(index, `#${id} must exist in index.html`).toBeGreaterThan(-1);
  const start = html.lastIndexOf("<", index);
  const end = html.indexOf(">", index);
  return html.slice(start, end + 1).replace(/\s+/g, " ");
}

/** Full element text of the `<label id="value-label">…</label>` block. */
function valueLabelBlock(): string {
  const start = html.indexOf('<label for="value-input" id="value-label"');
  expect(start).toBeGreaterThan(-1);
  const end = html.indexOf("</label>", start);
  expect(end).toBeGreaterThan(start);
  return html.slice(start, end + "</label>".length).replace(/\s+/g, " ");
}

describe("review-57: the value field is named by its visible label", () => {
  it("names the field with aria-labelledby instead of a replacing aria-label", () => {
    const input = openTag("value-input");
    expect(input).toContain('aria-labelledby="value-label"');
    expect(input).not.toContain("aria-label=");
    // The hint stays attached; the name change must not drop the description.
    expect(input).toContain('aria-describedby="value-hint"');
  });

  it("keeps the visible label words as the start of the accessible name", () => {
    const label = openTag("value-label");
    expect(label).toContain('for="value-input"');
    // The label itself carries no `visually-hidden` class: the words are on screen.
    expect(label).not.toContain("visually-hidden");
    expect(valueLabelBlock()).toMatch(/id="value-label">\s*Selected node value/);
  });

  it("appends the node name inside the label, hidden visually only", () => {
    const block = valueLabelBlock();
    expect(block).toContain('id="value-node"');
    // The node phrase must sit inside the label, not in a sibling element.
    expect(block.indexOf('id="value-node"')).toBeLessThan(block.indexOf("</label>"));
    expect(block).toMatch(/id="value-node" class="visually-hidden"/);
  });

  it("writes the selected node into the label, not into an aria-label", () => {
    expect(mainSource).not.toMatch(/valueInput\.setAttribute\(\s*"aria-label"/);
    expect(mainSource).toMatch(/el\("value-node"\)\.textContent\s*=/);
    // The appended phrase reads on from the visible words ("… of exponent 2").
    expect(mainSource).toMatch(/` of \$\{nodeLabel\(selected\)\}`/);
  });

  it("falls back to the bare visible label when nothing is selected", () => {
    // An empty string is the fallback: no dangling "of" in the accessible name.
    expect(mainSource).toMatch(/selected \? ` of \$\{nodeLabel\(selected\)\}` : ""/);
  });
});
