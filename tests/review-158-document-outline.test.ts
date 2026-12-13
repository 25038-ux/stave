/**
 * Pass 158 (feature discovery). Hypothesis F083-1 asked for structural
 * visibility; the app could already read one part (L), the whole equation (W)
 * and the panel list (J), but nothing answered "what parts exist, how deep, and
 * which one am I on?" without the reader already naming a value (K). This pins
 * the outline's contract: document order, depth, the current marker, the honest
 * truncation wording, and the dialog wiring.
 */
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import mainSource from "../src/main.ts?raw";
import { buildQuadratic } from "../src/core/tree";
import { traversalOrder } from "../src/core/cursor";
import { focusNode } from "../src/core/cursor";
import { getDepth } from "../src/core/tree";
import { shortcutForEvent } from "../src/ui/keys";
import { helpRows } from "../src/ui/describe";
import {
  OUTLINE_LIMIT,
  outlineRowName,
  outlineRowIndent,
  outlineRowText,
  outlineRows,
  outlineSummary,
  outlineTotal,
} from "../src/ui/outline";

const tree = buildQuadratic();
const key = (k: string) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false });

describe("review-158: outline rows list the document's own parts", () => {
  it("walks document order, the same order Tab and the alt text use", () => {
    const rows = outlineRows(tree, focusNode(tree, tree.root));
    expect(rows.map((row) => row.nodeId)).toEqual(traversalOrder(tree));
    expect(rows.map((row) => row.position)).toEqual(rows.map((_, index) => index + 1));
  });

  it("reports each part's depth so nesting is spoken, not implied by pixels", () => {
    const rows = outlineRows(tree, focusNode(tree, tree.root));
    for (const row of rows) expect(row.depth).toBe(getDepth(tree, row.nodeId));
    expect(Math.max(...rows.map((row) => row.depth))).toBeGreaterThan(2);
    expect(rows[0].depth).toBe(0);
  });

  it("marks exactly the part the cursor is on", () => {
    const deep = traversalOrder(tree).filter((id) => getDepth(tree, id) >= 2)[0];
    const rows = outlineRows(tree, focusNode(tree, deep));
    expect(rows.filter((row) => row.current).map((row) => row.nodeId)).toEqual([deep]);
  });

  it("labels each row with the spoken name of that part", () => {
    const rows = outlineRows(tree, focusNode(tree, tree.root));
    expect(rows.every((row) => row.label.length > 0)).toBe(true);
  });
});

describe("review-158: the outline is bounded and says so", () => {
  it("caps rendered rows but keeps the real total", () => {
    const total = outlineTotal(tree);
    const rows = outlineRows(tree, focusNode(tree, tree.root), 3);
    expect(total).toBeGreaterThan(3);
    expect(rows).toHaveLength(3);
    expect(outlineSummary(total, rows.length, null)).toContain("Showing the first 3");
  });

  it("omits the truncation clause when nothing was left out", () => {
    const total = outlineTotal(tree);
    const rows = outlineRows(tree, focusNode(tree, tree.root));
    expect(rows.length).toBeLessThanOrEqual(OUTLINE_LIMIT);
    expect(outlineSummary(rows.length, rows.length, null)).not.toContain("Showing the first");
  });

  it("names the total, the cursor's numbered part, and how to jump", () => {
    const cursor = focusNode(tree, traversalOrder(tree)[2]);
    const rows = outlineRows(tree, cursor);
    const current = rows.find((row) => row.current)!;
    const summary = outlineSummary(outlineTotal(tree), rows.length, current);
    expect(summary).toContain(`${outlineTotal(tree)} parts`);
    expect(summary).toContain(`part ${current.position}`);
    expect(summary).toContain("depth");
    expect(summary).toContain("Escape closes");
  });

  it("bounds the echoed part name instead of reciting a long value", () => {
    const base = outlineRows(tree, focusNode(tree, tree.root))[0];
    const short = outlineSummary(10, 10, { ...base, label: "term 5" });
    const long = outlineSummary(10, 10, { ...base, label: "x".repeat(400) });
    // The echo is capped, so a huge value costs the summary a fixed small amount
    // (40 characters plus the "… N characters" tail), not 400 characters.
    expect(long.length - short.length).toBeLessThan(60);
    expect(short.length).toBeLessThan(220);
  });

  it("says plainly when there is nothing to list", () => {
    expect(outlineSummary(0, 0, null)).toContain("no parts to list");
  });
});

describe("review-158: row names are punctuated for a screen reader", () => {
  it("starts with the words the row shows, then states depth and the current marker", () => {
    const rows = outlineRows(tree, focusNode(tree, traversalOrder(tree)[1]));
    const current = rows.find((row) => row.current)!;
    const name = outlineRowName(current);
    // Pass 201: the visible run comes first so the printed words are sayable.
    const words = outlineRowText({ ...current, current: false });
    expect(name.startsWith(`${current.position} ${words}`)).toBe(true);
    expect(name).toContain("current part");
    expect(name.endsWith(`— depth ${current.depth}`)).toBe(true);
    expect(outlineRowName({ ...current, current: false })).not.toContain("current part");
  });
});

describe("review-201: every outline row passes WCAG 2.2 SC 2.5.3 (Label in Name)", () => {
  // Mirrors the axe-core check: lowercase, drop parentheticals, split on
  // everything that is not a letter or number, then require the visible run to
  // appear as a contiguous slice of the accessible name. Speech-input users can
  // only say what they see, so a name that reorders or hides those words fails.
  const tokens = (text: string): string[] =>
    text
      .toLowerCase()
      .replace(/\([^()]*\)/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  // True when every visible word appears in the name as one unbroken run.
  const containsRun = (name: string[], visible: string[]): boolean => {
    if (visible.length === 0 || visible.length > name.length) return false;
    return name.some(
      (_, start) =>
        name.slice(start, start + visible.length).join(" ") === visible.join(" "),
    );
  };

  it("keeps the visible number and row text contiguous inside the name", () => {
    const rows = outlineRows(tree, focusNode(tree, traversalOrder(tree)[1]));
    expect(rows.length).toBeGreaterThan(3);
    for (const row of rows) {
      // The DOM text stream of a row button is the number, then the span, with
      // no separator inserted by the renderer beyond what the span begins with.
      const visible = tokens(`${row.position}${outlineRowIndent(row.depth)}${outlineRowText(row)}`);
      const name = tokens(outlineRowName(row));
      expect(visible.length).toBeGreaterThan(0);
      expect(name.length).toBeGreaterThanOrEqual(visible.length);
      expect({ row: row.position, ok: containsRun(name, visible) }).toEqual({
        row: row.position,
        ok: true,
      });
    }
  });

  it("survives the 40-character echo bound on a long part value", () => {
    const long = {
      nodeId: "long",
      position: 3,
      depth: 2,
      label: `number ${"1234567890".repeat(6)}`,
      current: false,
    };
    const visible = tokens(`3${outlineRowIndent(long.depth)}${outlineRowText(long)}`);
    const name = tokens(outlineRowName(long));
    expect(visible.length).toBeGreaterThan(4);
    expect(containsRun(name, visible)).toBe(true);
  });
});

describe("review-158: O opens the outline", () => {
  it("binds bare o and O without stealing modified keys", () => {
    expect(shortcutForEvent(key("o"))).toBe("outline-document");
    expect(shortcutForEvent(key("O"))).toBe("outline-document");
    expect(shortcutForEvent({ ...key("o"), ctrlKey: true })).not.toBe("outline-document");
    expect(shortcutForEvent({ ...key("O"), metaKey: true })).not.toBe("outline-document");
    expect(shortcutForEvent({ ...key("o"), altKey: true })).not.toBe("outline-document");
  });

  it("documents the key in help", () => {
    const row = helpRows().find((entry) => entry.keys === "O");
    expect(row).toBeTruthy();
    expect(row!.action).toContain("Outline");
  });
});

describe("review-158: the dialog is a real modal list", () => {
  it("declares the opener, the dialog and an ordered list for the rows", () => {
    expect(html).toMatch(/<button id="outline-open"/);
    expect(html).toMatch(/<dialog id="outline-dialog" aria-labelledby="outline-heading"/);
    expect(html).toMatch(/<ol class="jump-list" id="outline-list"><\/ol>/);
    expect(html).toMatch(/id="outline-status" role="status"/);
  });

  it("wraps every generated row in an <li>, one button each", () => {
    const start = mainSource.indexOf("function renderOutline(");
    expect(start).toBeGreaterThan(0);
    const body = mainSource.slice(start, mainSource.indexOf("function showOutline("));
    expect(body).toContain('document.createElement("li")');
    expect(body).toContain("li.append(item)");
    expect(body).toContain('item.setAttribute("aria-label", outlineRowName(row))');
    expect(body).toContain('item.setAttribute("aria-current", "true")');
  });

  it("jumps the structural cursor and closes the modal", () => {
    const start = mainSource.indexOf("function jumpToOutlinePart(");
    expect(start).toBeGreaterThan(0);
    const body = mainSource.slice(start, start + 400);
    expect(body).toContain('apply({ type: "select", nodeId })');
    expect(body).toContain("expression.focus(");
    expect(body).toContain("closeOutline()");
  });

  it("owns the digits and Escape while open, so no key hits the equation behind it", () => {
    expect(mainSource).toMatch(/if \(outlineDialog\.open\) \{[\s\S]{0,400}shortcut === "escape" \|\| shortcut === "outline-document"/);
    expect(mainSource).toMatch(/outlineList\.addEventListener\("keydown"/);
  });

  it("returns focus to where O was pressed", () => {
    const start = mainSource.indexOf("function returnOutlineFocus(");
    expect(start).toBeGreaterThan(0);
    const body = mainSource.slice(start, start + 400);
    expect(body).toContain("outlineFocus.restore(expression)");
    expect(mainSource).toContain('outlineDialog.addEventListener("close"');
  });
});
