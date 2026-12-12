// Vitest runs on Node. The shared tsconfig lists only vitest globals in "types"
// and the manifest is owned elsewhere, so node:fs has no ambient declaration here.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NODE_KINDS } from "../src/core/types";
import { PACK_IDS, validatePack } from "../src/core/validate";

function readPack(name: string) {
  return JSON.parse(readFileSync(new URL(`../src/packs/${name}.json`, import.meta.url), "utf8"));
}

describe("A data-driven lexicon packs", () => {
  it("loads algebra, chem and mech as typed data", () => {
    expect(PACK_IDS).toEqual(["algebra", "chem", "mech"]);
    for (const id of PACK_IDS) {
      const result = validatePack(readPack(id));
      expect(result.ok, `${id}: ${JSON.stringify(result.issues)}`).toBe(true);
      expect(result.pack?.id).toBe(id);
      expect(result.pack?.symbols.length).toBeGreaterThan(0);
    }
  });

  it("covers all 16 node kinds in each pack's speech templates", () => {
    for (const id of PACK_IDS) {
      const result = validatePack(readPack(id));
      expect(Object.keys(result.pack?.speechTemplates ?? {}).sort()).toEqual([...NODE_KINDS].sort());
      expect(result.pack?.hapticClass).toBeTruthy();
      expect(result.pack?.sonifyRelevance).toBeTruthy();
    }
  });

  it("has the quadratic and chemistry demo symbols", () => {
    const algebra = validatePack(readPack("algebra")).pack!;
    const tokens = algebra.symbols.map((s) => s.token);
    for (const token of ["x", "2", "-", "+", "=", "/", "^", "(", "_"]) {
      expect(tokens).toContain(token);
    }
    const chem = validatePack(readPack("chem")).pack!;
    expect(chem.symbols.map((s) => s.token)).toEqual(expect.arrayContaining(["H", "O", "->"]));
    const mech = validatePack(readPack("mech")).pack!;
    expect(mech.symbols.map((s) => s.token)).toEqual(expect.arrayContaining(["m", "F", "a"]));
  });

  it("accepts a new data-only pack without engine changes", () => {
    const optics = {
      id: "optics",
      label: "Optics",
      symbols: [{ token: "lambda", speech: "wavelength", kind: "Greek", hapticClass: "term" }],
      speechTemplates: { Row: "row", Term: "term" },
      hapticClass: "term",
      sonifyRelevance: { trend: true, precision: false },
    };
    const result = validatePack(optics);
    expect(result.ok).toBe(true);
    expect(result.pack?.id).toBe("optics");
  });

  it("rejects malformed packs with typed issues", () => {
    const result = validatePack({ id: "algebra", symbols: [{}], speechTemplates: { Nope: "x" } });
    expect(result.ok).toBe(false);
    expect(result.issues.map((i) => i.code)).toEqual(
      expect.arrayContaining(["pack-symbol", "pack-speech-template", "pack-haptic-class", "pack-sonify"]),
    );
  });
});

describe("A pack symbol integrity", () => {
  it("keeps symbol tokens unique inside each pack", () => {
    for (const id of PACK_IDS) {
      const pack = validatePack(readPack(id)).pack!;
      const tokens = pack.symbols.map((s) => s.token);
      expect(new Set(tokens).size, `${id} duplicate token`).toBe(tokens.length);
    }
  });

  it("covers the demo tokens for the quadratic, reaction and force views", () => {
    const tokens = (id: string) => validatePack(readPack(id)).pack!.symbols.map((s) => s.token);
    expect(tokens("algebra")).toEqual(expect.arrayContaining(["5", "6", "0"]));
    expect(tokens("chem")).toEqual(expect.arrayContaining(["(aq)", "s", "+1", "-1"]));
    expect(tokens("mech")).toEqual(expect.arrayContaining(["kg", "N", "m/s^2", "9.81"]));
  });

  it("declares a haptic class and sonify relevance for every symbol", () => {
    for (const id of PACK_IDS) {
      const pack = validatePack(readPack(id)).pack!;
      for (const symbol of pack.symbols) {
        expect(symbol.hapticClass.length).toBeGreaterThan(0);
        expect(typeof pack.sonifyRelevance.trend).toBe("boolean");
        expect(typeof pack.sonifyRelevance.precision).toBe("boolean");
      }
    }
  });
});
