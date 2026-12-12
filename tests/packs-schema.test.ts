import { describe, expect, it } from "vitest";
import type { PackId } from "../src/core/types";

describe("lexicon pack boundary", () => {
  it("keeps packs as data identifiers", () => {
    const packs: PackId[] = ["algebra", "chem", "mech"];
    expect(packs).toEqual(["algebra", "chem", "mech"]);
  });
});
