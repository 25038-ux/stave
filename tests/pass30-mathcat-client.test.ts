/**
 * Pass 30: same-origin MathCAT client (marker: mathcat-client).
 *
 * The client posts MathML to `/v1/mathcat` through model-setup.ts, caches the
 * answer in an LRU, and falls back to the local `speakMath` when the server is
 * unreachable or the input is not MathML. Exactly one fetch() call per unique
 * input; a 502 or a timeout never throws at the caller.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { mathcatSpeak } from "../src/ui/model-setup";
import {
  MATHCAT_MARKER,
  clearMathcatCache,
  mathcatSpeakCached,
  speakMathCached,
} from "../src/ui/mathcat";
import { speakMath } from "../src/ui/speech-format";

const X_SQUARED_MML = "<math><msup><mi>x</mi><mn>2</mn></msup></math>";
const HALF_MML = "<math><mfrac><mn>1</mn><mn>2</mn></mfrac></math>";

type Reply = { status: number; body: unknown };

function jsonResponse({ status, body }: Reply): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => (/provider/i.test(name) ? "mathcat" : null) },
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

const ok = (text: string) => jsonResponse({ status: 200, body: { text, output: "text", provider: "mathcat" } });

afterEach(() => {
  clearMathcatCache();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("mathcat-client: mathcatSpeak transport", () => {
  it("posts MathML as JSON to /v1/mathcat and returns text/output/provider", async () => {
    const fetchMock = vi.fn(async () => ok("x squared"));
    vi.stubGlobal("fetch", fetchMock);

    const result = await mathcatSpeak(X_SQUARED_MML, { language: "en", output: "text" });

    expect(result).toEqual({ text: "x squared", output: "text", provider: "mathcat" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/v1/mathcat");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ mathml: X_SQUARED_MML, language: "en", output: "text" });
  });

  it("rejects input that is not MathML without spending a fetch", async () => {
    const fetchMock = vi.fn(async () => ok("unused"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(mathcatSpeak("x^2", {})).rejects.toThrow(/mathcat/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an empty or attribute-free math element", async () => {
    await expect(mathcatSpeak("", {})).rejects.toThrow();
    await expect(mathcatSpeak("<math></math>", {})).rejects.toThrow();
  });
});

describe("mathcat-client: cached speech with local fallback", () => {
  it("returns server speech for MathML and caches it (one fetch for repeats)", async () => {
    const fetchMock = vi.fn(async () => ok("x squared"));
    vi.stubGlobal("fetch", fetchMock);

    const first = await mathcatSpeakCached(X_SQUARED_MML);
    const second = await mathcatSpeakCached(X_SQUARED_MML);

    expect(first?.text).toBe("x squared");
    expect(second?.text).toBe("x squared");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("falls back to local speakMath on a 502", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ status: 502, body: { error: "mathcat_unavailable" } })));

    const spoken = await speakMathCached(X_SQUARED_MML);

    expect(spoken).toContain("x squared");
  });

  it("falls back to local speakMath when the request times out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
          }),
      ),
    );

    const spoken = await speakMathCached(HALF_MML, { timeoutMs: 10 });

    expect(spoken).toMatch(/half|fraction|over 2/i);
  });

  it("prefers MathCAT speech for notation: x^2 -> x squared, a fraction -> one half", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body)) as { mathml: string };
        return ok(body.mathml.includes("mfrac") ? "one half" : "x squared");
      }),
    );

    expect(await speakMathCached(X_SQUARED_MML)).toBe("x squared");
    expect(await speakMathCached(HALF_MML)).toBe("one half");
  });

  it("passes plain text through the local speakMath without a fetch", async () => {
    const fetchMock = vi.fn(async () => ok("unused"));
    vi.stubGlobal("fetch", fetchMock);

    const spoken = await speakMathCached("x^2 + 1");

    expect(spoken).toContain("x squared");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(spoken).toBe(speakMath("x^2 + 1"));
  });

  it("caches server answers only — a failed call still re-tries the server next time", async () => {
    const failing = vi.fn(async () => jsonResponse({ status: 502, body: { error: "mathcat_unavailable" } }));
    vi.stubGlobal("fetch", failing);
    await mathcatSpeakCached(X_SQUARED_MML);
    expect(failing).toHaveBeenCalledTimes(1);

    const working = vi.fn(async () => ok("x squared"));
    vi.stubGlobal("fetch", working);
    const cached = await mathcatSpeakCached(X_SQUARED_MML);

    expect(cached?.text).toBe("x squared");
    expect(working).toHaveBeenCalledTimes(1);
  });

  it("exposes the mathcat-client marker", () => {
    expect(MATHCAT_MARKER).toBe("mathcat-client");
  });
});
