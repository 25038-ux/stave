import { describe, expect, it } from "vitest";
import { createTree, insertChild } from "../src/core/tree";
import type { StaveTree } from "../src/core/types";
import { parseQuantity, validateDocument } from "../src/core/validate";

/**
 * Pass 58 regression: a mass or charge authored as a unit-bearing quantity
 * ("5 kg", "0.5 kg", "-1") must be read as a number. `Number("5 kg")` is NaN,
 * so the mechanics pack used to warn "Mass must be greater than zero" and set
 * canSimulate=false for a document whose mass was plainly greater than zero.
 */

function massDoc(value: string, id = "m"): StaveTree {
  let tree = createTree({ id: "doc", kind: "Row", pack: "mech" });
  tree = insertChild(tree, "doc", {
    id,
    kind: "Term",
    pack: "mech",
    value,
    meta: { quantity: "mass" },
  });
  return tree;
}

function chargeDoc(left: string, right: string): StaveTree {
  let tree = createTree({ id: "doc", kind: "Row", pack: "chem" });
  tree = insertChild(tree, "doc", { id: "l", kind: "Group", pack: "chem", meta: { side: "left" } });
  tree = insertChild(tree, "l", { id: "c1", kind: "Charge", pack: "chem", value: left });
  tree = insertChild(tree, "doc", { id: "r", kind: "Group", pack: "chem", meta: { side: "right" } });
  tree = insertChild(tree, "r", { id: "c2", kind: "Charge", pack: "chem", value: right });
  return tree;
}

describe("parseQuantity", () => {
  it("reads a bare number, including exponent and leading dot forms", () => {
    expect(parseQuantity("5")).toBe(5);
    expect(parseQuantity(" 0.5 ")).toBe(0.5);
    expect(parseQuantity(".5")).toBe(0.5);
    expect(parseQuantity("1e3")).toBe(1000);
    expect(parseQuantity("5.")).toBe(5);
    expect(parseQuantity("-2")).toBe(-2);
    expect(parseQuantity("+7")).toBe(7);
  });

  it("reads a number followed by a unit token", () => {
    expect(parseQuantity("5 kg")).toBe(5);
    expect(parseQuantity("9.8 m/s\u00b2")).toBe(9.8);
    expect(parseQuantity("2 N")).toBe(2);
    expect(parseQuantity("0.25kg")).toBe(0.25);
  });

  it("reads a typed or pasted unicode minus", () => {
    expect(parseQuantity("\u22121")).toBe(-1);
    expect(parseQuantity("\uff0d3")).toBe(-3);
  });

  it("refuses text that is not one quantity", () => {
    expect(parseQuantity("")).toBeNull();
    expect(parseQuantity("   ")).toBeNull();
    expect(parseQuantity("kg")).toBeNull();
    expect(parseQuantity("abc")).toBeNull();
    expect(parseQuantity("1/2")).toBeNull();
    expect(parseQuantity("1 + 2")).toBeNull();
    expect(parseQuantity("5 m2")).toBeNull();
    expect(parseQuantity("NaN")).toBeNull();
    expect(parseQuantity("Infinity")).toBeNull();
    expect(parseQuantity(undefined)).toBeNull();
  });
});

describe("mechanics mass validation", () => {
  it("no longer blocks simulation for a mass written with its unit", () => {
    const report = validateDocument(massDoc("5 kg"));
    expect(report.canSimulate).toBe(true);
    expect(report.issues.map((issue) => issue.code)).not.toContain("mech-mass-nonpositive");
  });

  it("still warns for zero, negative and unreadable masses, and keeps the node focusable", () => {
    for (const [value, label] of [
      ["0", "zero"],
      ["0 kg", "zero with unit"],
      ["-2", "negative"],
      ["kg", "unit only"],
      ["", "empty"],
    ] as const) {
      const report = validateDocument(massDoc(value));
      expect(report.ok, label).toBe(true);
      expect(report.canSimulate, label).toBe(false);
      const issue = report.issues.find((i) => i.code === "mech-mass-nonpositive");
      expect(issue, label).toBeDefined();
      expect(issue?.nodeId, label).toBe("m");
      expect(issue?.severity, label).toBe("warning");
      expect(issue?.accessibleMessage, label).toContain("greater than zero");
    }
  });
});

describe("chemistry charge validation", () => {
  it("balances a pair authored with a unicode minus", () => {
    const report = validateDocument(chargeDoc("\u22121", "+1"));
    expect(report.issues.map((issue) => issue.code)).not.toContain("chem-charge-unbalanced");
  });

  it("still reports an unbalanced pair", () => {
    const report = validateDocument(chargeDoc("-2", "+1"));
    expect(report.issues.map((issue) => issue.code)).toContain("chem-charge-unbalanced");
  });
});
