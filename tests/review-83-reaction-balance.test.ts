import { describe, expect, it } from "vitest";
import type { NodeKind, StaveTree } from "../src/core/types";
import { buildBlank, createTree, insertChild } from "../src/core/tree";
import { createAppState, reduce } from "../src/ui/app";
import { validateDocument } from "../src/core/validate";
import { toAltText, toMathML } from "../src/core/export";
import { validationSummary } from "../src/ui/describe";

function reaction(parts: Array<[NodeKind, string]>): StaveTree {
  let tree = createTree({ id: "doc", kind: "Row", pack: "chem" });
  let index = 0;
  for (const [kind, value] of parts) {
    index += 1;
    tree = insertChild(tree, "doc", {
      id: `${kind.toLowerCase()}-${index}`,
      kind,
      pack: "chem",
      value,
    });
  }
  return tree;
}

function codes(tree: StaveTree): string[] {
  return validateDocument(tree).issues.map((issue) => issue.code);
}

describe("reaction atom balance (pass 83, F041-1 minimal)", () => {
  it("stays silent for a balanced equation", () => {
    const tree = reaction([
      ["Term", "2H2"],
      ["Op", "+"],
      ["Term", "O2"],
      ["Arrow", "->"],
      ["Term", "2H2O"],
    ]);
    expect(codes(tree)).not.toContain("chem-reaction-unbalanced");
  });

  it("warns with per-element counts when atoms differ", () => {
    const tree = reaction([
      ["Term", "H2"],
      ["Op", "+"],
      ["Term", "O2"],
      ["Arrow", "->"],
      ["Term", "H2O"],
    ]);
    const report = validateDocument(tree);
    const issue = report.issues.find((candidate) => candidate.code === "chem-reaction-unbalanced");
    expect(issue).toBeDefined();
    expect(issue!.severity).toBe("warning");
    expect(issue!.message).toContain("O left 2, right 1");
    expect(issue!.accessibleMessage).toContain("not balanced");
    // A warning never blocks authoring or export.
    expect(report.ok).toBe(true);
    expect(report.canSimulate).toBe(true);
    expect(toMathML(tree)).toContain("&#x2192;");
    // The visible status line names the problem, so the warning is discoverable.
    expect(validationSummary(report)).toContain("1 warning");
    expect(validationSummary(report)).toContain("not balanced");
  });

  it("reads the same reaction built the way the palette and cursor build it", () => {
    // Palette inserts a Sub with value "2" and a scaffold Term child; the
    // visible text is what counts, so the warning must still fire.
    let tree = createTree({ id: "doc", kind: "Row", pack: "chem" });
    tree = insertChild(tree, "doc", { id: "h", kind: "Term", pack: "chem", value: "H" });
    tree = insertChild(tree, "h", { id: "h2", kind: "Sub", pack: "chem", value: "2" });
    tree = insertChild(tree, "h2", { id: "h2-scaffold", kind: "Term", pack: "chem", value: "1" });
    tree = insertChild(tree, "doc", { id: "plus", kind: "Op", pack: "chem", value: "+" });
    tree = insertChild(tree, "doc", { id: "o", kind: "Term", pack: "chem", value: "O" });
    tree = insertChild(tree, "o", { id: "o2", kind: "Sub", pack: "chem", value: "2" });
    tree = insertChild(tree, "o2", { id: "o2-scaffold", kind: "Term", pack: "chem", value: "1" });
    tree = insertChild(tree, "doc", { id: "arrow", kind: "Arrow", pack: "chem", value: "->" });
    tree = insertChild(tree, "doc", { id: "w", kind: "Term", pack: "chem", value: "H" });
    tree = insertChild(tree, "w", { id: "w2", kind: "Sub", pack: "chem", value: "2" });
    tree = insertChild(tree, "w2", { id: "w2-scaffold", kind: "Term", pack: "chem", value: "1" });
    tree = insertChild(tree, "doc", { id: "wo", kind: "Term", pack: "chem", value: "O" });
    const issue = validateDocument(tree).issues.find(
      (candidate) => candidate.code === "chem-reaction-unbalanced",
    );
    expect(issue).toBeDefined();
    expect(issue!.meta).toMatchObject({ elements: ["O"] });
  });

  it("does not warn when the chemistry row is not a readable reaction", () => {
    const noArrow = reaction([
      ["Term", "H2"],
      ["Op", "+"],
      ["Term", "O2"],
    ]);
    expect(codes(noArrow)).not.toContain("chem-reaction-unbalanced");

    const equals = reaction([
      ["Term", "H2"],
      ["Op", "="],
      ["Term", "H2O"],
    ]);
    expect(codes(equals)).not.toContain("chem-reaction-unbalanced");

    const superscript = reaction([
      ["Term", "SO4"],
      ["Op", "+"],
      ["Term", "H2"],
      ["Arrow", "->"],
      ["Term", "HSO4"],
      ["Sub", "1"],
    ]);
    expect(codes(superscript)).not.toContain("chem-reaction-unbalanced");

    const unknownSymbol = reaction([
      ["Term", "Xx2"],
      ["Arrow", "->"],
      ["Term", "Xx2"],
    ]);
    expect(codes(unknownSymbol)).not.toContain("chem-reaction-unbalanced");
  });

  it("ignores state labels and charges around a species", () => {
    const tree = reaction([
      ["Term", "2H2"],
      ["Op", "+"],
      ["Term", "O2"],
      ["State", "(g)"],
      ["Arrow", "->"],
      ["Term", "2H2O"],
      ["State", "(l)"],
    ]);
    expect(validateDocument(tree).issues).toEqual([]);
    expect(toAltText(tree)).toContain("yields");
  });
});
