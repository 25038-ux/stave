import { describe, expect, it } from "vitest";
import { coordinateRows, QUADRATIC_DEMO } from "../src/ui/graph";
import {
  coordinateTable,
  exactAt3,
  formatExact,
  showValue,
  speakValue,
} from "../src/ui/view";
import { showValue as showFromSummary, speakValue as speakFromSummary } from "../src/ui/summary";

describe("Pass 142: the coordinate table never shows false precision", () => {
  it("keeps the published demo rows byte-identical to the exact form", () => {
    const rows = coordinateTable(QUADRATIC_DEMO.coefficients);
    expect(rows.map((row) => row.x)).toEqual(["2", "2.5", "3", "0"]);
    expect(rows.map((row) => row.y)).toEqual(["0", "-0.25", "0", "6"]);
    for (const row of rows) {
      expect(row.x).toBe(formatExact(coordinateRows(QUADRATIC_DEMO.coefficients)[rows.indexOf(row)]?.x as number));
      expect(row.speech).toBe(`${row.label}: x equals ${row.x}, y equals ${row.y}`);
    }
  });

  it("marks an irrational root with ≈ and says 'about', not fifteen digits", () => {
    // x² − 7x + 7 = 0 has the irrational roots (7 ± √21) / 2: the state the demo
    // reaches after editing the constant to 7. Both roots are irrational, so the
    // table must not print either of them to fifteen digits.
    const coefficients = { a: 1, b: -7, c: 7 };
    const raw = coordinateRows(coefficients);
    const rows = coordinateTable(coefficients);
    expect(raw[0]?.x).toBeCloseTo(1.20871215252208, 12);
    expect(rows.map((row) => row.x)).toEqual(["≈1.209", "3.5", "≈5.791", "0"]);
    expect(rows.map((row) => row.y)).toEqual(["0", "-5.25", "0", "7"]);
    const left = rows[0]!;
    expect(left.speech).toBe("Left root: x equals about 1.209, y equals 0");
    // The exact value is still reachable through the numeric row for the graph.
    expect(raw[0]?.x).not.toBe(1.209);
    expect(raw[0]?.x.toString()).toHaveLength(16);
  });

  it("keeps every cell inside the three-decimal budget", () => {
    for (const coefficients of [
      { a: 1, b: -7, c: 6 },
      { a: 2, b: 3, c: -1 },
      { a: -1, b: 1, c: 1 },
      { a: 1, b: 0, c: 0 },
    ]) {
      for (const row of coordinateTable(coefficients)) {
        for (const cell of [row.x, row.y]) {
          expect(cell).toMatch(/^(≈)?-?\d+(\.\d{1,3})?$/);
        }
      }
    }
  });

  it("agrees with the summary wording for the same number", () => {
    for (const value of [2, 2.5, -0.25, 1 / 3, Math.sqrt(5) / 2, -0.0004, -0]) {
      expect(showFromSummary(value)).toBe(showValue(value));
      expect(speakFromSummary(value)).toBe(speakValue(value));
    }
    expect(showValue(Math.sqrt(5) / 2)).toBe("≈1.118");
    expect(speakValue(Math.sqrt(5) / 2)).toBe("about 1.118");
    expect(exactAt3(0.125)).toBe(true);
    expect(exactAt3(1 / 3)).toBe(false);
  });
});
