import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import {
  buildMechanicsExample,
  buildQuadratic,
  validateTreeInvariants,
} from "../src/core/tree";
import { toLaTeX } from "../src/core/export";
import { validateDocument } from "../src/core/validate";
import { createAppState, reduce, reportFor } from "../src/ui/app";
import { validationSummary } from "../src/ui/describe";

/**
 * Pass 107 (feature discovery): the `mech` pack, its palette and the mass guard
 * (A15) shipped, but no document in that vocabulary existed, so the guard could
 * only be demonstrated by authoring "0 kg" by hand inside the algebra demo.
 * These tests pin the fixture behind the new "Load mechanics example" button and
 * the one behaviour it exists to make reachable: editing the mass to zero warns
 * without blocking the edit.
 */
describe("review 107: mechanics example document", () => {
  it("is a valid tree written only in the mechanics lexicon", () => {
    const tree = buildMechanicsExample();
    expect(validateTreeInvariants(tree).ok).toBe(true);
    expect(tree.root).toBe("mech");
    expect(tree.nodes[tree.root].pack).toBe("mech");
    for (const node of Object.values(tree.nodes)) {
      expect(node.pack).toBe("mech");
    }
    expect(tree.nodes[tree.root].meta?.label).toBe("mechanics-example");
  });

  it("reads as a mass with its value and unit, with no warning on arrival", () => {
    const tree = buildMechanicsExample();
    const values = Object.values(tree.nodes).map((node) => `${node.kind}:${node.value ?? ""}`);
    expect(values).toEqual(["Row:", "Term:m", "Op:=", "Term:2", "Unit:kg"]);
    // The first thing a visitor hears must not be a caution: 2 kg is valid.
    const report = validateDocument(tree);
    expect(report.issues).toEqual([]);
    expect(report.canSimulate).toBe(true);
  });

  it("exports the symbol, number and unit rather than raw markers", () => {
    const latex = toLaTeX(buildMechanicsExample());
    expect(latex).toContain("kg");
    expect(latex).toContain("2");
    expect(latex).not.toContain("->");
  });

  it("loading it switches lexicon, is announced, and is undoable", () => {
    const before = createAppState();
    const loaded = reduce(before, { type: "load-example", example: "mechanics" });
    expect(loaded.state.pack).toBe("mech");
    expect(loaded.state.tree.root).toBe("mech");
    expect(loaded.state.history).toHaveLength(1);
    expect(loaded.announcement?.text).toContain("Mechanics example loaded");
    expect(loaded.announcement?.text).toContain("Press W");
    expect(loaded.announcement?.nodeId).toBe("mech");

    const undone = reduce(loaded.state, { type: "undo" });
    expect(undone.state.pack).toBe("algebra");
    expect(undone.state.tree).toEqual(before.tree);
    expect(undone.state.tree.root).toBe(buildQuadratic().root);
  });

  it("warns, and still allows the edit, when the mass value becomes zero", () => {
    const loaded = reduce(createAppState(), { type: "load-example", example: "mechanics" });
    const edited = reduce(loaded.state, { type: "set-value", value: "0", nodeId: "mech-value" });

    // The edit landed: authoring is never blocked.
    expect(edited.state.tree.nodes["mech-value"].value).toBe("0");
    const report = reportFor(edited.state);
    expect(report.ok).toBe(true);
    expect(report.canSimulate).toBe(false);

    const issue = report.issues.find((entry) => entry.code === "mech-mass-nonpositive");
    expect(issue?.severity).toBe("warning");
    // The fixable number is the target, not the unit beside it.
    expect(issue?.nodeId).toBe("mech-value");
    expect(issue?.accessibleMessage).toMatch(/greater than zero/i);

    // And the editable state can be put back, so the warning is not a trap.
    const repaired = reduce(edited.state, { type: "set-value", value: "5", nodeId: "mech-value" });
    expect(reportFor(repaired.state).canSimulate).toBe(true);
    expect(validationSummary(reportFor(repaired.state))).toMatch(/no warnings/i);
  });
});

describe("review 107: the mechanics example is reachable from the page", () => {
  it("ships a button next to the chemistry example", () => {
    expect(html).toContain('id="mechanics-example-button"');
    expect(html).toContain("Load mechanics example");
    const chemistry = html.indexOf('id="chemistry-example-button"');
    const mechanics = html.indexOf('id="mechanics-example-button"');
    expect(chemistry).toBeGreaterThan(-1);
    expect(mechanics).toBeGreaterThan(chemistry);
  });
});
