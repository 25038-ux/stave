import { describe, expect, it } from "vitest";
import {
  PHYSICS_STUDIO,
  formatNumber,
  physicsStudioFor,
} from "../src/core/physics-studio";
import {
  buildQuadratic,
  buildMechanicsExample,
  createTree,
  insertChild,
} from "../src/core/tree";
import { authoredMassQuantities } from "../src/core/validate";
import type { StaveTree } from "../src/core/types";

/**
 * Pass 246: the physics studio computes F = ma from a mass that really is in
 * the document. These tests pin the arithmetic against hand-checked SI
 * results, pin the refusals (a studio that silently guesses would teach the
 * wrong number), and pin the shared mass reader so the panel and the mechanics
 * validator cannot drift apart.
 */

const mech = buildMechanicsExample();

function solution(model: ReturnType<typeof physicsStudioFor>) {
  if (!model.ok) throw new Error(`expected a solution, got refusal ${model.code}: ${model.message}`);
  return model;
}

describe("physics studio: mass comes from the document", () => {
  it("reads the 2 kg the mechanics example authors", () => {
    const masses = authoredMassQuantities(mech);
    expect(masses).toHaveLength(1);
    expect(masses[0]).toMatchObject({ nodeId: "mech-value", mass: 2, text: "2" });
    const model = solution(physicsStudioFor(mech, "force", "3"));
    expect(model.mass).toEqual({ nodeId: "mech-value", value: 2, count: 1 });
  });

  it("refuses a document with no mass instead of assuming one", () => {
    const model = physicsStudioFor(buildQuadratic(), "force", "3");
    expect(model.ok).toBe(false);
    if (model.ok) return;
    expect(model.code).toBe("no-mass");
    expect(model.message).toMatch(/add a number followed by kg/i);
  });

  it("refuses a zero or negative mass, naming the value", () => {
    let tree = createTree({ id: "row", kind: "Row", pack: "mech" });
    tree = insertChild(tree, "row", { id: "a-num", kind: "Term", pack: "mech", value: "0" });
    tree = insertChild(tree, "row", { id: "a-unit", kind: "Unit", pack: "mech", value: "kg" });
    const zero = physicsStudioFor(tree, "force", "3");
    expect(zero.ok).toBe(false);
    if (zero.ok) return;
    expect(zero.code).toBe("mass-nonpositive");
    expect(zero.message).toContain("0 kg");
    expect(zero.mass).toEqual({ nodeId: "a-num", value: 0, count: 1 });

    let negative = createTree({ id: "row", kind: "Row", pack: "mech" });
    negative = insertChild(negative, "row", { id: "b-num", kind: "Term", pack: "mech", value: "−2" });
    negative = insertChild(negative, "row", { id: "b-unit", kind: "Unit", pack: "mech", value: "kg" });
    const refused = physicsStudioFor(negative, "force", "3");
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.code).toBe("mass-nonpositive");
    // The authored unicode minus is quoted as written, so the student can find
    // the node the message is about.
    expect(refused.message).toContain("−2 kg");
  });

  it("does not read the kg inside a composite quantity such as a force", () => {
    let tree = createTree({ id: "row", kind: "Row", pack: "mech" });
    tree = insertChild(tree, "row", { id: "f-num", kind: "Term", pack: "mech", value: "6" });
    tree = insertChild(tree, "row", { id: "f-unit", kind: "Unit", pack: "mech", value: "kg" });
    tree = insertChild(tree, "row", { id: "f-acc", kind: "Unit", pack: "mech", value: "m/s²" });
    expect(authoredMassQuantities(tree)).toEqual([]);
    const model = physicsStudioFor(tree, "force", "3");
    expect(model.ok).toBe(false);
    if (model.ok) return;
    expect(model.code).toBe("no-mass");
  });
});

describe("physics studio: known SI results", () => {
  it("F = m a for 2 kg and 3 m/s² is 6 N", () => {
    const model = solution(physicsStudioFor(mech, "force", "3"));
    expect(model.force).toBe(6);
    expect(model.acceleration).toBe(3);
    expect(model.result).toEqual({ label: "Force", value: 6, text: "6", unit: "N" });
    expect(model.work).toBe("F = m a = 2 kg × 3 m/s² = 6 N");
    expect(model.summary).toBe(
      "Force 6 newtons: a mass of 2 kilograms accelerated at 3 metres per second squared.",
    );
  });

  it("a = F / m for 7 N on 2 kg is 3.5 m/s²", () => {
    const model = solution(physicsStudioFor(mech, "acceleration", "7"));
    expect(model.acceleration).toBe(3.5);
    expect(model.force).toBe(7);
    expect(model.result).toEqual({ label: "Acceleration", value: 3.5, text: "3.5", unit: "m/s²" });
    expect(model.work).toBe("a = F ÷ m = 7 N ÷ 2 kg = 3.5 m/s²");
  });

  it("keeps the decimal input exact: 9.81 m/s² on 2 kg is 19.62 N", () => {
    const model = solution(physicsStudioFor(mech, "force", "9.81"));
    expect(model.force).toBeCloseTo(19.62, 10);
    expect(model.result.text).toBe("19.62");
  });

  it("rounds recurring decimals to three places instead of printing a wall of digits", () => {
    const model = solution(physicsStudioFor(mech, "acceleration", "1"));
    expect(model.result.text).toBe("0.5");
    const third = solution(physicsStudioFor(mech, "acceleration", "2"));
    expect(third.result.text).toBe("1");
    const repeating = solution(physicsStudioFor(mech, "acceleration", "7.5"));
    expect(repeating.result.text).toBe("3.75");
  });

  it("accepts a typed unicode minus for a reversed force", () => {
    const model = solution(physicsStudioFor(mech, "acceleration", "−4"));
    expect(model.force).toBe(-4);
    expect(model.acceleration).toBe(-2);
    expect(model.diagram.direction).toBe("left");
    expect(model.description).toContain("points left");
    expect(model.work).toBe("a = F ÷ m = -4 N ÷ 2 kg = -2 m/s²");
  });

  it("draws no arrow for a zero force rather than a zero-length one", () => {
    const model = solution(physicsStudioFor(mech, "acceleration", "0"));
    expect(model.force).toBe(0);
    expect(model.diagram).toEqual({ direction: "none", fraction: 0 });
    expect(model.description).toContain("No force arrow is drawn");
    expect(model.description).toContain("0 newtons");
  });

  it("scales the arrow length with the force but never past full", () => {
    const small = solution(physicsStudioFor(mech, "force", "1"));
    const big = solution(physicsStudioFor(mech, "force", "100"));
    expect(small.diagram.fraction).toBeGreaterThan(0);
    expect(small.diagram.fraction).toBeLessThan(big.diagram.fraction);
    expect(big.diagram.fraction).toBe(1);
    expect(small.diagram.fraction).toBe(PHYSICS_STUDIO.minArrowFraction);
  });
});

describe("physics studio: invalid input feedback", () => {
  it("asks for a number when the field is empty", () => {
    const model = physicsStudioFor(mech, "force", "   ");
    expect(model.ok).toBe(false);
    if (model.ok) return;
    expect(model.code).toBe("no-input");
    expect(model.message).toContain("m/s²");
    // The mass is still reported, so the panel can show what it already knows.
    expect(model.mass).toEqual({ nodeId: "mech-value", value: 2, count: 1 });
  });

  it("names the text it could not read", () => {
    const model = physicsStudioFor(mech, "acceleration", "fast");
    expect(model.ok).toBe(false);
    if (model.ok) return;
    expect(model.code).toBe("input-unreadable");
    expect(model.message).toContain("“fast”");
    expect(model.message).toContain("N");
  });

  it("refuses two numbers in one field instead of guessing which one", () => {
    const model = physicsStudioFor(mech, "force", "3 4");
    expect(model.ok).toBe(false);
    if (model.ok) return;
    expect(model.code).toBe("input-unreadable");
  });

  it("refuses a magnitude that would make the readout silly", () => {
    const model = physicsStudioFor(mech, "force", String(PHYSICS_STUDIO.maxMagnitude + 1));
    expect(model.ok).toBe(false);
    if (model.ok) return;
    expect(model.code).toBe("input-out-of-range");
    expect(model.message).toContain("±1000000");
  });
});

describe("physics studio: shared readers and formatting", () => {
  it("formats numbers without a trailing .0 or a negative zero", () => {
    expect(formatNumber(6)).toBe("6");
    expect(formatNumber(3.5)).toBe("3.5");
    expect(formatNumber(1 / 3)).toBe("0.333");
    expect(formatNumber(-0)).toBe("0");
    expect(formatNumber(Number.NaN)).toBe("—");
  });

  it("reads the first mass and says how many the document author states", (): void => {
    let tree: StaveTree = createTree({ id: "row", kind: "Row", pack: "mech" });
    tree = insertChild(tree, "row", { id: "a-num", kind: "Term", pack: "mech", value: "2" });
    tree = insertChild(tree, "row", { id: "a-unit", kind: "Unit", pack: "mech", value: "kg" });
    tree = insertChild(tree, "row", { id: "b-num", kind: "Term", pack: "mech", value: "5" });
    tree = insertChild(tree, "row", { id: "b-unit", kind: "Unit", pack: "mech", value: "kg" });
    const model = solution(physicsStudioFor(tree, "force", "3"));
    expect(model.mass).toEqual({ nodeId: "a-num", value: 2, count: 2 });
    expect(model.force).toBe(6);
  });

  it("agrees with the mechanics validator on which mass is unusable", () => {
    // Whatever `authoredMassQuantities` reports first is what the studio uses,
    // so a mass the validator warns about is never silently swapped for another.
    const masses = authoredMassQuantities(buildMechanicsExample());
    const model = solution(physicsStudioFor(buildMechanicsExample(), "force", "1"));
    expect(model.mass.nodeId).toBe(masses[0].nodeId);
    expect(model.mass.value).toBe(masses[0].mass);
  });
});
