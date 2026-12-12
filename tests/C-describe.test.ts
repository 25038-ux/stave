import { describe, expect, it } from "vitest";
import { buildQuadratic } from "../src/core/tree";
import { focusNode, createCursor } from "../src/core/cursor";
import { validateDocument } from "../src/core/validate";
import { compileNode } from "../src/core/speech";
import {
  nodeLabel,
  pathLabel,
  describeCursor,
  validationSummary,
  helpRows,
} from "../src/ui/describe";

describe("C node descriptions", () => {
  it("names a node by kind and value without inventing content", () => {
    const tree = buildQuadratic();
    expect(nodeLabel(tree.nodes.lhsTerm)).toBe("term x");
    expect(nodeLabel(tree.nodes.frac)).toBe("fraction");
    expect(nodeLabel(tree.nodes.eq)).toBe("operator =");
  });

  it("builds a readable root-to-node path", () => {
    const tree = buildQuadratic();
    expect(pathLabel(tree, focusNode(tree, "sup2"))).toBe("row, term x, exponent 2");
  });

  it("uses the selected register for the current-node speech line", () => {
    const tree = buildQuadratic();
    const cursor = focusNode(tree, "frac");
    const terse = describeCursor(tree, cursor, "terse");
    const verbose = describeCursor(tree, cursor, "verbose");
    expect(terse).toContain(compileNode({ kind: "Frac" }, "terse").text);
    expect(verbose).toContain(compileNode({ kind: "Frac" }, "verbose").text);
    expect(terse).not.toBe(verbose);
    expect(describeCursor(tree, createCursor(tree), "standard")).toContain("row");
  });

  it("summarises validation without blocking authoring", () => {
    const report = validateDocument(buildQuadratic());
    expect(validationSummary(report)).toBe("No structural errors. No warnings.");
    const warned = {
      ...report,
      issues: [
        {
          code: "charge-balance",
          severity: "warning" as const,
          nodeId: "charge",
          message: "unbalanced",
          accessibleMessage: "The equation charge is unbalanced. You can keep editing.",
        },
      ],
    };
    expect(validationSummary(warned)).toContain("1 warning");
    expect(validationSummary(warned)).toContain("keep editing");
  });

  it("shows help for every shortcut it documents", () => {
    const rows = helpRows();
    const keys = rows.map((row) => row.keys).join(" ");
    for (const expected of ["Left", "Right", "Up", "Down", "Enter", "Escape", "Tab", "S", "P", "?"]) {
      expect(keys).toContain(expected);
    }
    expect(rows.every((row) => row.action.length > 0)).toBe(true);
  });
});
