import { describe, expect, it, vi } from "vitest";
import {
  createModelRouter,
  httpProvider,
  isRouterCancelled,
  isSafeEndpoint,
  readProviderConfig,
  RouterCancelledError,
  type ModelProvider,
  type ModelRequest,
} from "../src/ui/model-router";

const REQUEST: ModelRequest = { messages: [{ role: "user", text: "why does the parabola open up?" }] };

function fake(
  id: string,
  behaviour: (signal: AbortSignal) => Promise<string>,
  extra: Partial<ModelProvider> = {},
): ModelProvider & { calls: number; signal: AbortSignal | null } {
  const provider = {
    id,
    priority: extra.priority ?? 10,
    hedgeMs: extra.hedgeMs,
    timeoutMs: extra.timeoutMs,
    available: extra.available,
    calls: 0,
    signal: null as AbortSignal | null,
    async complete(_request: ModelRequest, signal: AbortSignal) {
      provider.calls += 1;
      provider.signal = signal;
      return behaviour(signal);
    },
  };
  return provider;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("model-router: hedge and fallback", () => {
  it("uses the leader when it answers first and never calls the backup", async () => {
    const leader = fake("ember", async () => "It opens up because the coefficient is positive.");
    const backup = fake("nim", async () => "backup answer", { priority: 20 });
    const local = vi.fn(() => "local answer");
    const router = createModelRouter({ providers: [leader, backup], local, hedgeMs: 500 });

    const reply = await router.ask(REQUEST);

    expect(reply.text).toContain("coefficient is positive");
    expect(reply.provider).toBe("ember");
    expect(reply.local).toBe(false);
    expect(leader.calls).toBe(1);
    expect(backup.calls).toBe(0);
    expect(local).not.toHaveBeenCalled();
  });

  it("starts the backup immediately when the leader throws", async () => {
    const leader = fake("dead", async () => {
      throw new Error("http 429");
    });
    const backup = fake("nim", async () => "the backup answer", { priority: 20 });
    const router = createModelRouter({ providers: [leader, backup], local: () => "local", hedgeMs: 500 });

    const started = Date.now();
    const reply = await router.ask(REQUEST);

    expect(reply.provider).toBe("nim");
    expect(reply.text).toBe("the backup answer");
    expect(Date.now() - started).toBeLessThan(400);
  });

  it("hedges a hanging leader at the window and aborts the loser", async () => {
    const hung = deferred<string>();
    const leader = fake("slow", () => hung.promise);
    const backup = fake("nim", async () => "hedged answer", { priority: 20 });
    const router = createModelRouter({ providers: [leader, backup], local: () => "local", hedgeMs: 30, fallbackAfterMs: 400 });

    const started = Date.now();
    const reply = await router.ask(REQUEST);

    expect(reply.text).toBe("hedged answer");
    expect(reply.provider).toBe("nim");
    expect(Date.now() - started).toBeGreaterThanOrEqual(20);
    expect(Date.now() - started).toBeLessThan(300);
    expect(leader.signal?.aborted).toBe(true);
    // A losing racer is not a dead provider: it must not be punished.
    expect(router.providers().find((row) => row.id === "slow")?.failures).toBe(0);
  });

  it("answers locally when every provider fails, without naming one", async () => {
    const a = fake("alpha", async () => {
      throw new Error("boom");
    });
    const b = fake("beta", async () => "   ", { priority: 20 });
    const router = createModelRouter({
      providers: [a, b],
      local: () => "The coefficient of x squared is positive, so it opens up.",
      hedgeMs: 40,
      fallbackAfterMs: 300,
    });

    const reply = await router.ask(REQUEST);

    expect(reply.local).toBe(true);
    expect(reply.provider).toBe("local");
    expect(reply.text).toContain("opens up");
    for (const id of ["alpha", "beta"]) expect(reply.text).not.toContain(id);
  });

  it("answers locally by the fallback deadline when every provider hangs", async () => {
    const never = new Promise<string>(() => {});
    const a = fake("a", () => never);
    const b = fake("b", () => never, { priority: 20 });
    const router = createModelRouter({
      providers: [a, b],
      local: () => "I can still walk this through step by step.",
      hedgeMs: 20,
      fallbackAfterMs: 80,
    });

    const started = Date.now();
    const reply = await router.ask(REQUEST);

    expect(reply.local).toBe(true);
    expect(Date.now() - started).toBeGreaterThanOrEqual(70);
    expect(Date.now() - started).toBeLessThan(400);
    expect(a.signal?.aborted).toBe(true);
    expect(b.signal?.aborted).toBe(true);
  });

  it("still answers when the local teacher itself throws", async () => {
    const router = createModelRouter({
      local: () => {
        throw new Error("bug");
      },
    });
    const reply = await router.ask(REQUEST);
    expect(reply.local).toBe(true);
    expect(reply.text.length).toBeGreaterThan(10);
  });

  it("stop cancels every active provider, including hedge losers", async () => {
    const never = new Promise<string>(() => {});
    const a = fake("a", () => never);
    const b = fake("b", () => never, { priority: 20 });
    const router = createModelRouter({ providers: [a, b], local: () => "local", hedgeMs: 20, fallbackAfterMs: 5_000 });

    const pending = router.ask(REQUEST);
    await new Promise((resolve) => setTimeout(resolve, 60));
    router.cancelAll();

    await expect(pending).rejects.toBeInstanceOf(RouterCancelledError);
    expect(a.signal?.aborted).toBe(true);
    expect(b.signal?.aborted).toBe(true);
  });

  it("reports cancellation through the exported guard", async () => {
    const never = new Promise<string>(() => {});
    const router = createModelRouter({ providers: [fake("a", () => never)], local: () => "local", hedgeMs: 1_000 });
    const pending = router.ask(REQUEST).catch((error) => error);
    router.cancelAll();
    expect(isRouterCancelled(await pending)).toBe(true);
  });
});

describe("model-router: health", () => {
  it("benches a provider after three consecutive failures and resets on success", async () => {
    let fail = true;
    const flaky = fake("flaky", async () => {
      if (fail) throw new Error("http 500");
      return "recovered";
    });
    const router = createModelRouter({
      providers: [flaky],
      local: () => "local",
      hedgeMs: 20,
      fallbackAfterMs: 200,
      benchMs: 5_000,
      failuresToBench: 3,
    });

    for (let i = 0; i < 3; i += 1) await router.ask(REQUEST);
    expect(router.providers()[0].benched).toBe(true);
    expect(flaky.calls).toBe(3);

    const benchedReply = await router.ask(REQUEST);
    expect(benchedReply.local).toBe(true);
    expect(flaky.calls).toBe(3);

    router.reset();
    fail = false;
    const recovered = await router.ask(REQUEST);
    expect(recovered.provider).toBe("flaky");
    expect(recovered.text).toBe("recovered");
    expect(router.providers()[0].benched).toBe(false);
  });

  it("skips a provider whose available() says no", async () => {
    const off = fake("off", async () => "never", { available: () => false });
    const on = fake("on", async () => "on answer", { priority: 20 });
    const router = createModelRouter({ providers: [off, on], local: () => "local" });
    const reply = await router.ask(REQUEST);
    expect(reply.provider).toBe("on");
    expect(off.calls).toBe(0);
  });
});

describe("model-router: unlimited registry", () => {
  it("accepts an unlimited number of configured providers", () => {
    const config = Array.from({ length: 300 }, (_, index) => ({
      id: "p" + index,
      endpoint: "https://provider-" + index + ".example.com/v1/chat/completions",
      priority: 100 + index,
    }));
    const router = createModelRouter({ providers: readProviderConfig(config), local: () => "local" });
    expect(router.providers()).toHaveLength(300);
  });

  it("ignores malformed entries instead of failing the whole registry", () => {
    const router = createModelRouter({
      providers: readProviderConfig([
        { id: "ok", endpoint: "https://example.com/v1/chat/completions" },
        { id: "", endpoint: "https://example.com/v1" },
        { id: "no-endpoint" },
        null,
        "nope",
      ]),
      local: () => "local",
    });
    expect(router.providers().map((row) => row.id)).toEqual(["ok"]);
  });

  it("rejects remote plain HTTP, secret headers and missing handlers", () => {
    expect(isSafeEndpoint("https://api.example.com/v1")).toBe(true);
    expect(isSafeEndpoint("/v1/chat/completions")).toBe(true);
    expect(isSafeEndpoint("http://example.com/v1")).toBe(false);
    expect(isSafeEndpoint("//evil.example.com/v1")).toBe(false);
    expect(isSafeEndpoint("http://127.0.0.1:4080/v1")).toBe(true);

    expect(httpProvider({ id: "x", endpoint: "http://example.com/v1" })).toBeNull();
    expect(
      httpProvider({ id: "x", endpoint: "https://example.com/v1", headers: { Authorization: "Bearer nope" } }),
    ).toBeNull();
    expect(httpProvider({ id: "x", endpoint: "https://example.com/v1", headers: { "x-api-key": "nope" } })).toBeNull();

    const router = createModelRouter({ local: () => "local" });
    expect(router.register({ id: "bad" } as unknown as ModelProvider)).toBe(false);
    expect(router.register({ id: "a", priority: 1, complete: async () => "ok" })).toBe(true);
    expect(router.register({ id: "a", priority: 1, complete: async () => "ok" })).toBe(false);
  });

  it("treats a gateway 503 as transient: one bounded retry, then a thrown outage", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls += 1;
      return { ok: false, status: 503 } as Response;
    });
    const provider = httpProvider({ id: "proxy", endpoint: "/v1/chat/completions" });
    expect(provider).not.toBeNull();
    // Pass 545: a 503 used to resolve to a canned "briefly unavailable" sentence,
    // which the router recorded as a healthy success and spoke as the answer.
    // It is an outage: one retry, then throw so health/fallback logic runs.
    await expect(provider!.complete(REQUEST, new AbortController().signal)).rejects.toThrow(/http 503/);
    expect(calls).toBe(2);
    vi.unstubAllGlobals();
  });

  it("retries a gateway 503 with a gateway_refused body and succeeds on the second attempt", async () => {
    // Pass 633: the gateway answers 503 with a JSON body naming the refusal
    // ({"error":"gateway_refused"}). The body must not defeat the retry: the
    // request is retried once and the recovered answer is returned.
    let calls = 0;
    const bodies: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      calls += 1;
      bodies.push(String(init.body));
      if (calls === 1) {
        return {
          ok: false,
          status: 503,
          json: async () => ({ error: "gateway_refused" }),
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: "the roots are 2 and -2" } }] }),
      } as unknown as Response;
    });
    const provider = httpProvider({ id: "proxy", endpoint: "/v1/chat/completions" })!;
    await expect(provider.complete(REQUEST, new AbortController().signal)).resolves.toBe(
      "the roots are 2 and -2",
    );
    expect(calls).toBe(2);
    // The retry is the same request, not a mutated one.
    expect(bodies[1]).toBe(bodies[0]);
    vi.unstubAllGlobals();
  });

  it("gives up after one retry when the gateway keeps refusing with 503 gateway_refused", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls += 1;
      return {
        ok: false,
        status: 503,
        json: async () => ({ error: "gateway_refused" }),
      } as unknown as Response;
    });
    const provider = httpProvider({ id: "proxy", endpoint: "/v1/chat/completions" })!;
    await expect(provider.complete(REQUEST, new AbortController().signal)).rejects.toThrow(/http 503/);
    expect(calls).toBe(2);
    vi.unstubAllGlobals();
  });

  it("recovers on the retry when a transient 503 clears", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls += 1;
      if (calls === 1) return { ok: false, status: 503 } as Response;
      return { ok: true, json: async () => ({ choices: [{ message: { content: "the roots are 2 and -2" } }] }) } as unknown as Response;
    });
    const provider = httpProvider({ id: "proxy", endpoint: "/v1/chat/completions" })!;
    await expect(provider.complete(REQUEST, new AbortController().signal)).resolves.toBe("the roots are 2 and -2");
    expect(calls).toBe(2);
    vi.unstubAllGlobals();
  });

  it("retries a 503 at most once: a third attempt is never made", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls += 1;
      if (calls <= 2) return { ok: false, status: 503 } as Response;
      return { ok: true, json: async () => ({ text: "late answer" }) } as unknown as Response;
    });
    const provider = httpProvider({ id: "proxy", endpoint: "/v1/chat/completions" })!;
    await expect(provider.complete(REQUEST, new AbortController().signal)).rejects.toThrow();
    expect(calls).toBe(2);
    vi.unstubAllGlobals();
  });

  it("stops retrying when the learner cancels during the backoff", async () => {
    const controller = new AbortController();
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls += 1;
      return { ok: false, status: 503 } as Response;
    });
    const provider = httpProvider({ id: "proxy", endpoint: "/v1/chat/completions" })!;
    const pending = provider.complete(REQUEST, controller.signal);
    controller.abort();
    await expect(pending).rejects.toThrow();
    expect(calls).toBe(1);
    vi.unstubAllGlobals();
  });

  it("an all-503 gateway still answers the learner with the local teacher, not a canned sentence", async () => {
    vi.stubGlobal("fetch", async () => ({ ok: false, status: 503 } as Response));
    const provider = httpProvider({ id: "proxy", endpoint: "/v1/chat/completions" })!;
    const router = createModelRouter({ providers: [provider], local: () => "the roots are 2 and -2", fallbackAfterMs: 100 });
    const reply = await router.ask(REQUEST);
    expect(reply.text).toBe("the roots are 2 and -2");
    expect(reply.local).toBe(true);
    vi.unstubAllGlobals();
  });

  it("parses the OpenAI shape and sends messages as content", async () => {
    const calls: { url: string; body: Record<string, unknown>; signal?: AbortSignal }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)), signal: init.signal ?? undefined });
      return {
        ok: true,
        json: async () => ({ choices: [{ message: { content: "  a model answer  " } }] }),
      } as unknown as Response;
    });

    const provider = httpProvider({
      id: "proxy",
      endpoint: "/v1/chat/completions",
      model: "muse-ember-1.1-free",
      priority: 5,
    });
    expect(provider).not.toBeNull();
    const router = createModelRouter({ providers: [provider!], local: () => "local" });
    const reply = await router.ask({ ...REQUEST, maxTokens: 64 });

    expect(reply.text).toBe("a model answer");
    expect(reply.provider).toBe("proxy");
    expect(calls[0].url).toBe("/v1/chat/completions");
    expect(calls[0].body.model).toBe("muse-ember-1.1-free");
    expect(calls[0].body.max_tokens).toBe(64);
    expect(calls[0].body.messages).toEqual([{ role: "user", content: REQUEST.messages[0].text }]);
    vi.unstubAllGlobals();
  });
});

describe("model-router: client hygiene", () => {
  it("has no provider id in the sentences it produces", async () => {
    const router = createModelRouter({
      providers: [fake("opencode_ember", async () => "model sentence")],
      local: () => "local sentence",
    });
    const reply = await router.ask(REQUEST);
    expect(reply.text).not.toContain("opencode");
    expect(reply.text).not.toContain("ember");
  });
});
