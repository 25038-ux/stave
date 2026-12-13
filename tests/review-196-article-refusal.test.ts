/**
 * Pass 196 (keyboard/focus audit). Reproduced in headless Chromium against the
 * built document: tab into the equation, Tab walk to the fraction denominator,
 * press the digit slot for an operator. Nothing is inserted (correct), but the
 * spoken refusal read "A operator cannot be placed beside the denominator
 * term 1 ...". The article was hard-coded while three kind labels begin with a
 * vowel sound (operator, exponent, arrow) and one label only looks vowel-initial
 * (unit). These tests pin the article choice and the sentence the author hears.
 */
import { describe, expect, it } from "vitest";
import { LABEL_WORDS, withArticle } from "../src/core/labels";
import type { Node } from "../src/core/types";

describe("review-196 indefinite article in spoken refusals", () => {
  it("uses 'an' only before a vowel sound", () => {
    expect(withArticle("operator")).toBe("an operator");
    expect(withArticle("exponent")).toBe("an exponent");
    expect(withArticle("arrow")).toBe("an arrow");
    expect(withArticle("unit")).toBe("a unit");
    expect(withArticle("fraction")).toBe("a fraction");
    expect(withArticle("term")).toBe("a term");
    expect(withArticle("Greek letter")).toBe("a Greek letter");
  });

  it("stays grammatical for every kind label", () => {
    const kinds = Object.keys(LABEL_WORDS) as Node["kind"][];
    expect(kinds.length).toBe(16);
    for (const kind of kinds) {
      const phrase = withArticle(LABEL_WORDS[kind]);
      expect(phrase).toMatch(/^(a|an) /);
      expect(phrase).not.toBe("a operator");
      expect(phrase).not.toBe("a exponent");
      expect(phrase).not.toBe("a arrow");
      expect(phrase).not.toBe("an unit");
      if (/^(operator|exponent|arrow|inline)/.test(phrase.slice(2))) {
        expect(phrase.startsWith("an ")).toBe(true);
      }
    }
  });
});
