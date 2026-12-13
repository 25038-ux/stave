/**
 * Pass 178 (mechanics / numeric channel). The exact-coordinate table drew the
 * demo parabola's rows for a mechanics document (`m = 2 kg`) and said so in the
 * caption, but the row buttons disagreed with each other: measured in Chromium,
 * "Trace on graph" on the left root led with the provenance notice while
 * "Speak row" on that same row announced "Left root: x equals 2, y equals 0"
 * with no mention of the demo — and wrote nothing to `#status`, so a reader with
 * no voices got no answer at all (the pass-163 defect).
 *
 * These tests pin the one composition point both sites now share, and that the
 * spoken row goes through the visible read-out rather than a bare `announce`.
 */
import { describe, expect, it } from "vitest";
import mainSource from "../src/main.ts?raw";
import { GRAPH_FALLBACK_NOTICE, rowSpeech } from "../src/ui/view";

/** Body of one top-level `function name(` in src/main.ts, braces balanced. */
function functionBody(name: string): string {
  const start = mainSource.indexOf(`function ${name}(`);
  expect(start, `missing function ${name}`).toBeGreaterThan(-1);
  const open = mainSource.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < mainSource.length; i += 1) {
    if (mainSource[i] === "{") depth += 1;
    else if (mainSource[i] === "}") {
      depth -= 1;
      if (depth === 0) return mainSource.slice(open, i + 1);
    }
  }
  throw new Error(`unbalanced body for ${name}`);
}

describe("rowSpeech", () => {
  it("leaves a row alone when the table really is the document's", () => {
    const speech = "Left root: x equals 2, y equals 0.";
    expect(rowSpeech("", speech)).toBe(speech);
  });

  it("prepends the provenance notice, once, when the table is the demo's", () => {
    const speech = "Left root: x equals 2, y equals 0.";
    const once = rowSpeech(GRAPH_FALLBACK_NOTICE, speech);
    expect(once.startsWith(GRAPH_FALLBACK_NOTICE)).toBe(true);
    // One space, not two, and the row's own wording survives intact.
    expect(once).toBe(`${GRAPH_FALLBACK_NOTICE} ${speech}`);
    expect(once.slice(GRAPH_FALLBACK_NOTICE.length + 1)).toBe(speech);
    expect(once.split(GRAPH_FALLBACK_NOTICE).length - 1).toBe(1);
  });

  it("says whose curve it is, not just that there is one", () => {
    expect(GRAPH_FALLBACK_NOTICE).toContain("demo");
    expect(GRAPH_FALLBACK_NOTICE).toContain("not your equation");
  });
});

describe("coordinate table row buttons", () => {
  const rows = functionBody("renderCoordinateRows");

  it("speaks a row through the same notice the trace button uses", () => {
    expect(rows).toContain("rowSpeech(graphFallbackNotice(), row.speech)");
  });

  it("writes the sentence where an eye can read it", () => {
    // Pass 163: a read-out that only reaches the synthesiser answers nothing on
    // a machine with no voices.
    expect(rows).toContain("announceVisible(rowSpeech(graphFallbackNotice(), row.speech))");
    expect(rows).not.toContain("announce(row.speech");
  });

  it("keeps the trace and speak paths composed by one helper", () => {
    const trace = functionBody("traceNamedRow");
    expect(trace).toContain("rowSpeech(");
    expect(trace).toContain("graphFallbackNotice()");
    // A hand-built `notice ? ... : ""` lead inside this renderer is exactly how
    // the two buttons drifted apart, so the row path may not grow one back.
    // (`speakCurrentPoint` keeps its own `${lead}` prefix; that site always
    // prefixed the notice and never disagreed with anyone, so it is left alone
    // rather than churned for symmetry.)
    expect(rows).not.toContain("const lead =");
    expect(trace).not.toContain("const lead =");
  });
});
