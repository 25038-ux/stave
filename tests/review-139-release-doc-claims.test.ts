// Pass 139 (demo/release readiness). The release docs drifted from the code:
// docs/SUBMISSION.md still claimed "852 unit/integration tests (101 files)"
// and "852 tests pass" while the suite had grown to 133 files / 1071 tests.
// A submitter reading the checklist would have repeated a stale number in the
// video description or the submission form, which is exactly the kind of
// unsupported claim the submission file is meant to prevent.
//
// So the player-facing docs (README, SUBMISSION, DEMO) must not hard-code a
// suite size; they point at docs/STATUS.md, which is the timestamped evidence
// log and is allowed to carry the measured figure. These tests fail if a
// future pass re-introduces a drifting count, or if the log it points at stops
// recording one.
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function read(relativePath: string): string {
  return readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");
}

/** A bare count of tests or test files, e.g. "852 tests" or "101 files". */
const SUITE_SIZE_CLAIM = /\b\d{2,4}\s+(?:unit\/integration\s+)?tests?\b|\b\d{2,4}\s+test files?\b/i;

describe("release docs carry no drifting suite-size claim", () => {
  const playerFacing = ["README.md", "docs/SUBMISSION.md", "docs/DEMO.md"] as const;

  for (const doc of playerFacing) {
    it(`${doc} names no hard-coded test count`, () => {
      const match = read(doc).match(SUITE_SIZE_CLAIM);
      expect(match?.[0] ?? null).toBeNull();
    });
  }

  it("docs/STATUS.md still records the measured suite size the docs point at", () => {
    // Otherwise "see STATUS.md for the last measured run" would be empty.
    // The log wraps its prose at ~80 columns, so tolerate a line break
    // between the file count and the test count.
    expect(read("docs/STATUS.md")).toMatch(/\d+ files,\s+\d+\s+tests/);
  });
});
