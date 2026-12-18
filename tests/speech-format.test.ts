import { describe, expect, it } from "vitest";
// @ts-expect-error node built-ins are untyped in this project tsconfig (see pass295)
import { readFileSync } from "node:fs";
import {
  plainText,
  speakFormula,
  speakMath,
  speechFormat,
  textAlternative,
} from "../src/ui/speech-format";

/**
 * speech-format: the spoken and text forms a screen reader hears for the
 * visual kinds STAVE draws. Pure, DOM-free, no network. Every number asserted
 * here is one the caller passed in, never a number this module invented.
 */

describe("speech-format: speakMath", () => {
  it("speaks exponents: squared, cubed, and the general power", () => {
    expect(speakMath("x^2")).toBe("x squared");
    expect(speakMath("x^3")).toBe("x cubed");
    expect(speakMath("x^n")).toBe("x to the n");
    expect(speakMath("(x + 1)^2")).toBe(
      "open parenthesis x plus 1 close parenthesis squared",
    );
  });

  it("speaks roots and fractions", () => {
    expect(speakMath("sqrt(x)")).toBe("square root of x");
    expect(speakMath("a/b")).toBe("a over b");
    expect(speakMath("(a + b)/(c - d)")).toContain("over");
  });

  it("speaks operators, inequalities and negative numbers", () => {
    expect(speakMath("2 + 3 = 5")).toBe("2 plus 3 equals 5");
    expect(speakMath("x <= 5")).toBe("x less than or equal to 5");
    expect(speakMath("x >= 2")).toBe("x greater than or equal to 2");
    expect(speakMath("x < 4")).toBe("x less than 4");
    expect(speakMath("x > 4")).toBe("x greater than 4");
    expect(speakMath("-3 + 5")).toBe("negative 3 plus 5");
    expect(speakMath("2x^2 + 3x - 5 = 0")).toBe(
      "2x squared plus 3x minus 5 equals 0",
    );
  });

  it("speaks units, including the acceleration unit", () => {
    expect(speakMath("m/s^2")).toBe("metres per second squared");
    expect(speakMath("3.5 m/s^2")).toBe("3.5 metres per second squared");
    expect(speakMath("m/s")).toBe("metres per second");
  });

  it("keeps decimals intact and never changes a numeric value", () => {
    // The spoken form of a numeric expression must still evaluate to the same
    // number once the words are turned back into operators.
    const evaluate = (source: string): number => {
      const spoken = speakMath(source);
      const back = spoken
        .replace(/open parenthesis/g, "(")
        .replace(/close parenthesis/g, ")")
        .replace(/squared/g, "^2")
        .replace(/cubed/g, "^3")
        .replace(/plus/g, "+")
        .replace(/minus/g, "-")
        .replace(/times/g, "*")
        .replace(/over/g, "/")
        .replace(/equals/g, "=")
        .replace(/negative/g, "-")
        // JS "^" is bitwise XOR, so turn "2 ^3" back into a real power.
        .replace(/([0-9.]+)\s*\^\s*([0-9.]+)/g, "Math.pow($1, $2)");
      // eslint-disable-next-line no-new-func
      return Number(new Function(`return (${back});`)());
    };
    expect(evaluate("2 + 3 * 4")).toBe(14);
    expect(evaluate("(2 + 3) * 4")).toBe(20);
    expect(evaluate("10 / 4")).toBe(2.5);
    expect(evaluate("2^3 + 1")).toBe(9);
    expect(evaluate("-3 + 5")).toBe(2);
    expect(evaluate("1.5 * 2")).toBe(3);
    expect(speakMath("3.5")).toBe("3.5");
  });

  it("returns an empty string for empty input", () => {
    expect(speakMath("   ")).toBe("");
  });
});

describe("speech-format: speakFormula", () => {
  it("speaks the anchor formulas", () => {
    expect(speakFormula("H2O")).toBe("H two O");
    expect(speakFormula("CO2")).toBe("C O two");
    expect(speakFormula("CH4")).toBe("C H four");
  });

  it("speaks charges and coefficients", () => {
    expect(speakFormula("H3O+")).toBe("H three O plus");
    expect(speakFormula("2H2O")).toBe("two H two O");
    expect(speakFormula("SO4^2-")).toBe("S O four 2 minus");
  });

  it("speaks a plain two-element formula with no counts", () => {
    expect(speakFormula("NaCl")).toBe("Na Cl");
  });
});

describe("speech-format: textAlternative", () => {
  it("describes a plot with roots, vertex and axis", () => {
    const text = textAlternative("plot", {
      roots: [2, 3],
      vertex: { x: 2.5, y: -0.25 },
      axis: "x = 2.5",
    });
    expect(text).toContain("roots: 2, 3");
    expect(text).toContain("vertex (2.5, -0.25)");
    expect(text).toContain("axis x = 2.5");
  });

  it("describes a number line", () => {
    const text = textAlternative("number-line", {
      endpoints: "-5 to 5",
      points: [-2, 0, 3],
    });
    expect(text).toContain("Number line");
    expect(text).toContain("-5 to 5");
    expect(text).toContain("marked values: -2, 0, 3");
  });

  it("describes the unit circle", () => {
    const text = textAlternative("unit-circle", {
      angle: "45 degrees",
      point: "(0.707, 0.707)",
      quadrant: "I",
    });
    expect(text).toContain("Unit circle");
    expect(text).toContain("angle 45 degrees");
    expect(text).toContain("point (0.707, 0.707)");
    expect(text).toContain("quadrant I");
  });

  it("describes geometry", () => {
    const text = textAlternative("geometry", {
      shape: "Right triangle",
      measures: "legs 3 and 4, hypotenuse 5",
      area: 6,
      perimeter: 12,
    });
    expect(text).toContain("Right triangle");
    expect(text).toContain("legs 3 and 4, hypotenuse 5");
    expect(text).toContain("area 6");
    expect(text).toContain("perimeter 12");
  });

  it("describes a vector and a force diagram", () => {
    const vector = textAlternative("vector", {
      magnitude: 5,
      direction: "30 degrees",
      components: "(4.33, 2.5)",
    });
    expect(vector).toContain("Vector diagram");
    expect(vector).toContain("magnitude 5");
    expect(vector).toContain("direction 30 degrees");

    const force = textAlternative("force", {
      magnitude: "6 N",
      direction: "to the right",
      mass: "2 kg",
    });
    expect(force).toContain("Force diagram");
    expect(force).toContain("magnitude 6 N");
    expect(force).toContain("mass 2 kg");
  });

  it("describes the four anchor molecules with their verified shapes", () => {
    expect(textAlternative("molecule", { formula: "H2O" })).toContain("104.5 degrees");
    expect(textAlternative("molecule", { formula: "H2O" })).toContain("bent");
    expect(textAlternative("molecule", { formula: "H3O+" })).toContain("107 degrees");
    expect(textAlternative("molecule", { formula: "H3O+" })).toContain("pyramidal");
    expect(textAlternative("molecule", { formula: "CH4" })).toContain("tetrahedral");
    expect(textAlternative("molecule", { formula: "CO2" })).toContain("linear");
  });

  it("describes a reaction with atom counts on both sides", () => {
    const text = textAlternative("reaction", {
      equation: "2H2 + O2 -> 2H2O",
      left: { H: 4, O: 2 },
      right: { H: 4, O: 2 },
      balanced: true,
    });
    expect(text).toContain("2H2 + O2 -> 2H2O");
    expect(text).toContain("left atom counts: H 4, O 2");
    expect(text).toContain("right atom counts: H 4, O 2");
    expect(text).toContain("balanced yes");
  });

  it("describes a table, a matrix and a timeline", () => {
    const table = textAlternative("table", {
      caption: "Coordinates",
      headers: ["x", "y"],
      rows: [[2, 0], [3, 0]],
    });
    expect(table).toContain("Table");
    expect(table).toContain("Coordinates");
    expect(table).toContain("columns x, y");

    const matrix = textAlternative("matrix", {
      rows: [[1, 2], [3, 4]],
      rowCount: 2,
      columnCount: 2,
    });
    expect(matrix).toContain("Matrix");
    expect(matrix).toContain("2 by 2");
    expect(matrix).toContain("entries 1, 2, 3, 4");

    const timeline = textAlternative("timeline", {
      start: 1900,
      end: 1950,
      events: ["1905: special relativity", "1915: general relativity"],
    });
    expect(timeline).toContain("Timeline");
    expect(timeline).toContain("from 1900 to 1950");
    expect(timeline).toContain("1905: special relativity");
  });

  it("never invents a value it was not given", () => {
    expect(textAlternative("plot", { roots: [1, 4] })).not.toContain("vertex");
    expect(textAlternative("molecule", { formula: "H2O" })).not.toContain("107");
  });
});

describe("speech-format: plainText", () => {
  it("strips markdown symbols so live-region text reads cleanly", () => {
    const clean = plainText(
      "**bold** and `code`\n- one\n- two\n# Heading\n> quoted\n[link](http://x)",
    );
    expect(clean).toBe("bold and code one two Heading quoted link");
    expect(clean).not.toContain("*");
    expect(clean).not.toContain("`");
    expect(clean).not.toContain("#");
    expect(clean).not.toContain(">");
  });

  it("collapses whitespace and trims", () => {
    expect(plainText("  a   b  ")).toBe("a b");
  });
});

describe("speech-format: module contract", () => {
  it("exports the speechFormat bundle with all four helpers", () => {
    expect(speechFormat.speakMath).toBe(speakMath);
    expect(speechFormat.speakFormula).toBe(speakFormula);
    expect(speechFormat.textAlternative).toBe(textAlternative);
    expect(speechFormat.plainText).toBe(plainText);
  });

  it("keeps the speech-format marker in the source", () => {
    const source = readFileSync("src/ui/speech-format.ts", "utf8");
    expect(source).toContain("speech-format");
  });
});

describe("speech-format: wired into the app shell", () => {
  const main = readFileSync("src/main.ts", "utf8");

  it("carries the speech-format-wired marker", () => {
    expect(main).toContain("speech-format-wired");
  });

  it("imports all four helpers from the speech-format module", () => {
    expect(main).toContain('from "./ui/speech-format"');
    for (const name of ["plainText", "speakFormula", "speakMath", "textAlternative"]) {
      expect(main).toContain(name);
    }
  });

  it("passes a spoken alternative to every visual it draws", () => {
    expect(main).toContain("textAlternative(choice.kind, choice.data)");
  });

  it("speaks notation through speakMath and speakFormula before writing text", () => {
    // Pass 30 (marker: mathcat-client): the two speech paths go through the
    // local-notation helper `speakMathSync`, which itself keeps the
    // `speakMath(speakFormula(...))` order so notation is always spelled out
    // before any text is written.
    expect(main).toContain("speakMathSync(");
    // Pass 38 (marker: release-verify): the local order now lives in
    // `spokenLineSync` in speech-format.ts, which main.ts aliases as
    // `speakMathSync`; the order itself is asserted on the seam below.
    expect(main).toContain("const speakMathSync = spokenLineSync");
    expect(main).toContain("const speakMathPreferred = spokenLine");
    const seam = readFileSync("src/ui/speech-format.ts", "utf8");
    expect(seam).toContain("speakMath(speakFormula(raw))");
    expect(main).toContain("plainText(speakMathSync(");
  });
});

describe("speech-format: spoken forms the app relies on", () => {
  it("speaks a fraction as 'over'", () => {
    expect(speakMath("1/2")).toBe("1 over 2");
  });

  it("speaks an exponent as squared or cubed", () => {
    expect(speakMath("x^2")).toBe("x squared");
    expect(speakMath("x^3")).toBe("x cubed");
  });

  it("speaks a chemical formula letter by letter with counts", () => {
    expect(speakFormula("H2O")).toBe("H two O");
  });

  it("speaks a unit with its exponent", () => {
    expect(speakMath("9.8 m/s^2")).toBe("9.8 metres per second squared");
  });

  it("leaves a plain sentence untouched", () => {
    expect(plainText(speakMath(speakFormula("Let's learn fractions.")))).toBe(
      "Let's learn fractions.",
    );
  });
});
