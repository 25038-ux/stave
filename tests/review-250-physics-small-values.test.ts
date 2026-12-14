// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatNumber, physicsStudioFor } from "../src/core/physics-studio";
import { buildMechanicsExample } from "../src/core/tree";
import type { PhysicsStudio } from "../src/core/physics-studio";

/**
 * Pass 250: a real, small force was printed as "0 N" while the diagram drew a
 * right-pointing arrow. These tests pin the corrected formatting against known
 * SI results, including the tiny-value path, and pin the wiring that marks the
 * field invalid and commits it with Enter.
 */

const mech = buildMechanicsExample();

function solution(model: PhysicsStudio) {
  if (!model.ok) throw new Error(`expected a solution, got refusal ${model.code}: ${model.message}`);
  return model;
}

describe("physics studio: small non-zero results keep their magnitude", () => {
  it("2 kg at 0.0001 m/s² is 0.0002 N, not 0 N", () => {
    const model = solution(physicsStudioFor(mech, "force", "0.0001"));
    expect(model.force).toBeCloseTo(0.0002, 12);
    expect(model.acceleration).toBeCloseTo(0.0001, 12);
    expect(model.result).toEqual({ label: "Force", value: model.force, text: "0.0002", unit: "N" });
    expect(model.work).toBe("F = m a = 2 kg × 0.0001 m/s² = 0.0002 N");
    expect(model.diagram).toEqual({ direction: "right", fraction: 0.12 });
    expect(model.description).toContain("0.0002 newtons points right");
    expect(model.description).not.toContain("0 newtons");
    expect(model.summary).toContain("Force 0.0002 newtons");
  });

  it("accepts exponent input rather than silently truncating it", () => {
    // parseQuantity is shared with the mechanics validator, so the studio gets
    // the same reading. 2 kg × 1e-4 m/s² is the same 0.0002 N by another route.
    const model = solution(physicsStudioFor(mech, "force", "1e-4"));
    expect(model.result.text).toBe("0.0002");
    expect(model.work).toContain("× 0.0001 m/s²");
  });

  it("a small negative force still points left and keeps both signs in the work", () => {
    const model = solution(physicsStudioFor(mech, "acceleration", "-0.0002"));
    expect(model.force).toBeCloseTo(-0.0002, 12);
    expect(model.acceleration).toBeCloseTo(-0.0001, 12);
    expect(model.result.text).toBe("-0.0001");
    expect(model.diagram.direction).toBe("left");
    expect(model.work).toBe("a = F ÷ m = -0.0002 N ÷ 2 kg = -0.0001 m/s²");
    expect(model.description).toContain("0.0002 newtons points left");
    expect(model.description).not.toContain("0 newtons");
  });

  it("keeps a true zero as zero and without an arrow", () => {
    const model = solution(physicsStudioFor(mech, "force", "0"));
    expect(model.result.text).toBe("0");
    expect(model.diagram).toEqual({ direction: "none", fraction: 0 });
    expect(model.description).toContain("net force is 0 newtons");
  });
});

describe("physics studio: number formatting boundaries", () => {
  it("preserves ordinary classroom formatting", () => {
    expect(formatNumber(6)).toBe("6");
    expect(formatNumber(3.5)).toBe("3.5");
    expect(formatNumber(19.62)).toBe("19.62");
    expect(formatNumber(1 / 3)).toBe("0.333");
    expect(formatNumber(2 / 3)).toBe("0.667");
    expect(formatNumber(-0)).toBe("0");
  });

  it("uses enough decimals below 0.001 to avoid a false zero", () => {
    expect(formatNumber(0.001)).toBe("0.001");
    expect(formatNumber(0.0009999)).toBe("0.001");
    expect(formatNumber(0.0002)).toBe("0.0002");
    expect(formatNumber(0.00015)).toBe("0.00015");
    expect(formatNumber(0.0001)).toBe("0.0001");
    expect(formatNumber(-0.0001)).toBe("-0.0001");
    expect(formatNumber(1e-7)).toBe("0.0000001");
  });

  it("falls back to scientific notation instead of rounding a real value to zero", () => {
    expect(formatNumber(1e-13)).toBe("1 × 10⁻¹³");
    expect(formatNumber(2.5e-13)).toBe("2.5 × 10⁻¹³");
    expect(formatNumber(-1e-13)).toBe("-1 × 10⁻¹³");
  });

  it("still names unreadable numbers rather than printing NaN", () => {
    expect(formatNumber(Number.NaN)).toBe("—");
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe("—");
  });
});

describe("physics studio: invalid feedback is attached to the field", () => {
  const mainSource = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  const htmlSource = readFileSync(new URL("../index.html", import.meta.url), "utf8");

  it("marks only student-input refusals aria-invalid, never a document-mass warning", () => {
    expect(mainSource).toContain('model.code === "no-input"');
    expect(mainSource).toContain('model.code === "input-unreadable"');
    expect(mainSource).toContain('model.code === "input-out-of-range"');
    expect(mainSource).toContain('physInput.setAttribute("aria-invalid", "true")');
    expect(mainSource).toContain('physInput.removeAttribute("aria-invalid")');
    expect(mainSource).not.toContain('model.code === "no-mass" ||\n        model.code === "mass-nonpositive"');
  });

  it("commits the field on Enter and documents that route", () => {
    expect(mainSource).toContain('physInput.addEventListener("keydown"');
    expect(mainSource).toContain('if (event.key !== "Enter") return;');
    expect(htmlSource).toContain("Press Enter to hear the result.");
    expect(htmlSource).toContain('aria-describedby="phys-input-note phys-message"');
  });
});
