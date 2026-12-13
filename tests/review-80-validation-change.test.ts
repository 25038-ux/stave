import { describe, expect, it } from "vitest";
import { buildBlank } from "../src/core/tree";
import { validateDocument } from "../src/core/validate";
import type { ValidationReport } from "../src/core/validate";
import { createAppState, reduce } from "../src/ui/app";
import { validationChange } from "../src/ui/validation-change";

function report(issues: ValidationReport["issues"]): ValidationReport {
  return {
    ok: issues.every((issue) => issue.severity !== "error"),
    canSimulate: true,
    issues,
  };
}

const warning: ValidationReport["issues"][number] = {
  code: "depth-beyond-bound",
  severity: "warning",
  nodeId: "deep",
  message: "Node is at depth 5, beyond the published bound of 4.",
  accessibleMessage: "This node is deeper than the published navigation bound of 4 levels.",
};

describe("review 80: validation changes are spoken with the edit", () => {
  it("says nothing when the report is unchanged, even if it already has issues", () => {
    const before = report([warning]);
    expect(validationChange(before, report([warning]))).toBeNull();
  });

  it("announces a new warning once, with its accessible text and the E route", () => {
    const change = validationChange(report([]), report([warning]));
    expect(change?.severity).toBe("warning");
    expect(change?.text).toContain("Validation changed: 1 new warning.");
    expect(change?.text).toContain(warning.accessibleMessage);
    expect(change?.text).toContain("Press E to review issues.");
  });

  it("counts the remaining issues instead of reading every warning", () => {
    const second = { ...warning, nodeId: "deeper", message: "Node is at depth 6." };
    const change = validationChange(report([]), report([warning, second]));
    expect(change?.text).toContain("2 new warnings.");
    expect(change?.text).toContain("1 more issue available.");
  });

  it("raises the haptic class for an added structural error", () => {
    const error = { ...warning, severity: "error" as const, accessibleMessage: "Structure error." };
    const change = validationChange(report([warning]), report([warning, error]));
    expect(change?.severity).toBe("error");
    expect(change?.text).toContain("1 new error.");
  });

  it("reports cleared issues after an undo", () => {
    const change = validationChange(report([warning]), report([]));
    expect(change?.text).toBe("Validation: 1 issue cleared.");
  });

  it("deepening a blank document speaks the warning the page already showed", () => {
    let state = createAppState({ tree: buildBlank("algebra") });
    expect(validateDocument(state.tree).issues).toHaveLength(0);

    for (let index = 0; index < 2; index += 1) {
      const step = reduce(state, { type: "insert", kind: "Group" });
      expect(step.announcement?.text).not.toContain("Validation changed");
      state = step.state;
    }

    const third = reduce(state, { type: "insert", kind: "Group" });
    expect(validateDocument(third.state.tree).issues.length).toBeGreaterThan(0);
    expect(third.announcement?.text).toContain("Validation changed:");
    expect(third.announcement?.text).toContain("Press E to review issues.");
    expect(third.state.speechLine).toBe(third.announcement?.text);

    const undo = reduce(third.state, { type: "undo" });
    expect(undo.announcement?.text).toContain("cleared");
  });

  it("does not repeat validation on a cursor move", () => {
    let state = createAppState({ tree: buildBlank("algebra") });
    for (let index = 0; index < 3; index += 1) {
      state = reduce(state, { type: "insert", kind: "Group" }).state;
    }
    const moved = reduce(state, { type: "move", command: "up" });
    expect(moved.announcement?.text).not.toContain("Validation changed");
  });
});
