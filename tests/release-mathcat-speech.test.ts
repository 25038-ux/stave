/**
 * Pass 38 (marker: release-verify): MathCAT speech is used for math when the
 * route is available, at the same seam the tutor speaks through.
 *
 * Release verification measured that `speakMathPreferred` in main.ts — the
 * helper that asks the same-origin `/v1/mathcat` route for spoken math and
 * falls back to the local formatter — was wired to nothing (`void
 * speakMathPreferred;`). The visible status line, the spoken reply and the
 * lesson loop's own speech all used `speakMath(speakFormula(x))`, so MathCAT
 * speech never reached the learner even when the route answered.
 *
 * The seam is now `spokenLine` in src/ui/speech-format.ts: authored MathML is
 * read by MathCAT (through speakMathCached) and everything else, plus any
 * MathML the route cannot read, is read by the local formatter.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearMathcatCache } from "../src/ui/mathcat";
import { RELEASE_VERIFY_MARKER, spokenLineSync, spokenLine } from "../src/ui/speech-format";

const X_SQUARED_MML = "<math><msup><mi>x</mi><mn>2</mn></msup></math>";

function okJson(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    headers: { get: (name: string) => (/provider/i.test(name) ? "mathcat" : null) },
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

afterEach(() => {
  clearMathcatCache();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("release-verify: MathCAT speech on the tutor speech seam", () => {
  it("exports the release-verify marker", () => {
    expect(RELEASE_VERIFY_MARKER).toBe("release-verify");
  });

  it("uses MathCAT speech for MathML when the route answers", async () => {
    const fetchMock = vi.fn(async () => okJson({ text: "x squared is equal to 9", provider: "mathcat" }));
    vi.stubGlobal("fetch", fetchMock);

    const spoken = await spokenLine(X_SQUARED_MML);

    expect(spoken).toBe("x squared is equal to 9");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = String((fetchMock.mock.calls[0] as unknown[])[0]);
    expect(url).toContain("/v1/mathcat");
  });

  it("falls back to the local formatter when the route is unavailable", async () => {
    const fetchMock = vi.fn(async () => ({ ok: false, status: 502, headers: { get: () => null } }) as unknown as Response);
    vi.stubGlobal("fetch", fetchMock);

    const spoken = await spokenLine(X_SQUARED_MML);

    expect(spoken).toContain("squared");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reads non-MathML notation locally without touching the route", async () => {
    const fetchMock = vi.fn(async () => okJson({ text: "unused" }));
    vi.stubGlobal("fetch", fetchMock);

    const spoken = await spokenLine("x^2");

    expect(spoken).toContain("x squared");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("synchronous path still speaks notation so the mirror line is never empty", () => {
    expect(spokenLineSync("x^2")).toContain("x squared");
    expect(spokenLineSync("H2O")).toBe("H two O");
  });
});
