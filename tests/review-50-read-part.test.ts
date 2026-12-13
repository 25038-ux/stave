/**
 * Pass 50 (feature discovery): `L` reads just the selected part, linearly.
 *
 * Reviewed hypotheses F023-1 and F022-1 both ask for a linear rendering of the
 * active math with explicit sub-expression boundaries. The app already reads
 * the whole document with those boundaries (`W` / alt-text export), so a second
 * whole-document LAMBDA-style format would duplicate it and would claim a
 * grammar the metadata-only packet does not define. What was genuinely missing
 * was a one-key reading of the *focused subtree*: an operand alone ("one")
 * lost the fact that it is a denominator, and replaying the whole equation to
 * recover the boundaries costs the reader the rest of the document.
 *
 * These tests pin the fragment wording to the canonical alt text, the operand
 * slot, depth, the stale-cursor and empty fallbacks, and the key mapping.
 * Audible delivery through a screen reader is NOTRUN.
 */
import { describe, expect, it } from "vitest";
import { buildQuadratic, buildBlank, createTree, insertChild, removeNode } from "../src/core/tree";
import { focusNode } from "../src/core/cursor";
import { shortcutForEvent } from "../src/ui/keys";
import { helpRows } from "../src/ui/describe";
import { PART_STALE, readFocusedPart } from "../src/ui/read-part";
import { toAltText, toSubtreeAltText } from "../src/core/export";

const demo = buildQuadratic();
const readingFor = (id: string) => readFocusedPart(demo, focusNode(demo, id));

describe("pass 50: L reads only the selected part", () => {
  it("reads a fraction as one linear fragment with both boundaries", () => {
    const reading = readFocusedPart(demo, focusNode(demo, "frac"));

    expect(reading.empty).toBe(false);
    expect(reading.nodeId).toBe("frac");
    // Path quad > lhs > x > frac: the fraction itself sits at depth 3.
    expect(reading.depth).toBe(3);
    // The export keeps a typed digit as a digit; this is its wording verbatim.
    expect(reading.text).toBe("fraction numerator 5 over denominator 1 end fraction");
    expect(reading.speech).toBe(`Selected part: ${reading.text}. Depth 3.`);
    // Both boundaries are present, so a nested operands' grouping is not implied.
    expect(reading.speech).toContain("numerator");
    expect(reading.speech).toContain("over denominator");
    expect(reading.speech).toContain("end fraction");
  });

  it("names the operand slot, so a lone denominator still sounds like one", () => {
    const den = readFocusedPart(demo, focusNode(demo, "den"));
    expect(den.text).toBe("1");
    expect(den.speech).toBe(
      "Selected part, the denominator of the fraction: 1. Depth 4.",
    );
    expect(den.depth).toBe(4);

    const num = readFocusedPart(demo, focusNode(demo, "num"));
    expect(num.speech).toBe(
      "Selected part, the numerator of the fraction: 5. Depth 4.",
    );
  });

  it("stops at the subtree boundary instead of reading its neighbours", () => {
    const num = readFocusedPart(demo, focusNode(demo, "num"));
    expect(num.text).not.toContain("denominator");
    expect(num.text).not.toContain("six");
    expect(num.speech).not.toContain("six");
    expect(num.speech).not.toContain("minus");
  });

  it("keeps both fraction boundaries for a fraction nested in a fraction", () => {
    let tree = createTree({ id: "n", kind: "Row", pack: "algebra" });
    tree = insertChild(tree, "n", { id: "outer", kind: "Frac", pack: "algebra" });
    tree = insertChild(tree, "outer", { id: "inner", kind: "Frac", pack: "algebra" });
    tree = insertChild(tree, "inner", { id: "one", kind: "Term", pack: "algebra", value: "1" });
    tree = insertChild(tree, "inner", { id: "x", kind: "Term", pack: "algebra", value: "x" });
    tree = insertChild(tree, "outer", { id: "two", kind: "Term", pack: "algebra", value: "2" });
    tree = insertChild(tree, "n", { id: "tail", kind: "Term", pack: "algebra", value: "99" });

    const inner = readFocusedPart(tree, focusNode(tree, "inner"));
    expect(inner.text).toBe("fraction numerator 1 over denominator x end fraction");
    expect(inner.text.match(/end fraction/g)).toHaveLength(1);
    expect(inner.speech).not.toContain("two");
    expect(inner.speech).not.toContain("99");

    const outer = readFocusedPart(tree, focusNode(tree, "outer"));
    expect(outer.text).toBe(
      "fraction numerator fraction numerator 1 over denominator x end fraction over denominator 2 end fraction",
    );
    expect(outer.text.match(/end fraction/g)).toHaveLength(2);
    expect(outer.speech).not.toContain("99");

    // The same boundary survives the whole-document alt text: before this pass
    // it read "numerator 1 x", which cannot be parsed as 1/x or 1x / 2.
    expect(toAltText(tree)).toContain(
      "fraction numerator 1 over denominator x end fraction",
    );
  });

  it("is the export wording, not a second description", () => {
    const rootText = toSubtreeAltText(demo, demo.root);
    const whole = toAltText(demo);
    expect(rootText).toBe(whole.charAt(0).toLowerCase() + whole.slice(1, -1));

    // Fragment contract: no invented capital or sentence stop.
    expect(rootText).toBe(rootText.toLowerCase());
    expect(rootText.endsWith(".")).toBe(false);

    // A script read on its own is deliberately context-free ("superscript 2"),
    // while the term that owns it says "to the power of 2"; pin that difference
    // so the fragment is not silently rewritten into a second grammar.
    expect(toSubtreeAltText(demo, "sup2")).toBe("superscript 2");
    expect(readingFor("sup2").speech).toBe(
      "Selected part: superscript 2. Depth 3.",
    );
  });

  it("uses the same pack options as W and the export", () => {
    const tree = createTree({ id: "one", kind: "Term", pack: "algebra", value: "5" });
    const packs = {
      id: "algebra" as const,
      symbols: [{ token: "5", speech: "five units" }],
    };
    expect(toSubtreeAltText(tree, "one", { packs })).toBe("five units");
    expect(readFocusedPart(tree, focusNode(tree, "one"), { packs }).text).toBe(
      "five units",
    );
  });

  it("says an empty selected part is empty instead of inventing content", () => {
    const blank = buildBlank("algebra");
    const reading = readFocusedPart(blank, focusNode(blank, blank.root));
    expect(reading.empty).toBe(true);
    expect(reading.text).toBe("");
    expect(reading.speech).toContain("is empty");
    expect(reading.speech).toContain("Depth 0.");
  });

  it("reports a stale cursor honestly and keeps the recorded depth", () => {
    const without = removeNode(demo, "frac");
    const stale = { nodeId: "frac", depth: 3, path: ["quad", "lhs", "x", "frac"] };
    const reading = readFocusedPart(without, stale);
    expect(reading.nodeId).toBeNull();
    expect(reading.text).toBe("");
    expect(reading.speech).toBe(PART_STALE);
    expect(reading.depth).toBe(3);
  });

  it("is bound to L and documented next to W", () => {
    expect(shortcutForEvent({ key: "l" })).toBe("read-part");
    expect(shortcutForEvent({ key: "L" })).toBe("read-part");
    // The existing whole-document key is unchanged.
    expect(shortcutForEvent({ key: "w" })).toBe("read-equation");

    const row = helpRows().find((entry) => entry.keys === "L");
    expect(row).toBeDefined();
    expect(row?.action).toContain("selected part");
    expect(row?.action).toContain("denominator");
  });
});
