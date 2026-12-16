import { describe, expect, test } from "vitest";
import { chooseVisual, quadraticFromText, visualLabelFor } from "../src/ui/visual-choice";

describe("visual choice from an explanation sentence", () => {
  test("reads a quadratic out of a display string", () => {
    expect(quadraticFromText("x² - 5x + 6 = 0")).toEqual({ a: 1, b: -5, c: 6 });
    expect(quadraticFromText("2x² + 3x − 5 = 0")).toEqual({ a: 2, b: 3, c: -5 });
    expect(quadraticFromText("no equation here")).toBeNull();
  });

  test("picks a plot with roots and vertex for a quadratic explanation", () => {
    const choice = chooseVisual("The roots are 2 and 3 and the vertex is at 2.5, -0.25 for x² - 5x + 6 = 0");
    expect(choice.kind).toBe("plot");
    if (choice.kind === "plot") expect(choice.data).toEqual({ a: 1, b: -5, c: 6 });
  });

  test("picks water bent 104.5 and hydronium pyramidal about 107", () => {
    const water = chooseVisual("Water, H2O, is bent with a bond angle of 104.5 degrees.");
    expect(water).toEqual({ kind: "molecule", data: "H2O" });
    const hydronium = chooseVisual("H3O+ is pyramidal, about 107 degrees.");
    expect(hydronium).toEqual({ kind: "molecule", data: "H3O+" });
  });

  test("prefers the reaction over the molecule it names", () => {
    const choice = chooseVisual("2H2 + O2 makes 2H2O: four hydrogens and two oxygens on each side.");
    expect(choice.kind).toBe("reaction");
  });

  test("picks a force diagram and keeps the numbers it heard", () => {
    const choice = chooseVisual("A 2 kg mass accelerates at 3 m/s squared, so the force is 6 newtons.");
    expect(choice.kind).toBe("force");
    if (choice.kind === "force") expect(choice.data).toEqual({ mass: 2, acceleration: 3 });
  });

  test("returns none for a sentence with no visual to draw", () => {
    expect(chooseVisual("Good morning, let us begin.").kind).toBe("none");
    expect(visualLabelFor({ kind: "none" })).toBe("");
  });

  test("labels each chosen visual for the caption", () => {
    expect(visualLabelFor({ kind: "plot", data: { a: 1, b: 0, c: 0 } })).toContain("roots and vertex");
    expect(visualLabelFor({ kind: "molecule", data: "H2O" })).toContain("H2O");
    expect(visualLabelFor({ kind: "reaction", data: {} })).toContain("2H2");
    expect(visualLabelFor({ kind: "force", data: {} })).toContain("Force");
  });
});
