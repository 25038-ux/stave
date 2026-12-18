/**
 * Pass 389: STAVE model router (marker: model-router).
 *
 * Owner order, 16 Dec 2026: "stave should have good model routing and fast
 * fallbacks". STAVE is offline-first, so this module does not assume a server.
 * It is an unlimited provider registry with hedge racing, a circuit breaker and
 * a local teacher that always answers. A dead or slow provider is invisible:
 * the learner sees one human sentence, never a provider name or an error.
 *
 * Rules:
 * - `ask` starts the highest-priority healthy provider. If it has not produced
 *   a usable answer within the hedge window, the next provider starts too and
 *   the first usable answer wins; losers are aborted so two voices never speak
 *   and two answers never land.
 * - Nothing answers within `fallbackAfterMs` (default 1500 ms) -> the local
 *   teacher answers. It is synchronous knowledge, so a cold start, a dead
 *   network or an expired key cannot stall a lesson.
 * - Three consecutive failures bench a provider for 30 s; one success resets.
 * - `cancelAll` aborts every active provider, including hedge losers (the Stop
 *   path in the voice loop).
 * - No credential ever reaches this file. `httpProvider` refuses secret-shaped
 *   headers and plain-HTTP remote endpoints, so a provider can only be a
 *   same-origin proxy or an HTTPS host.
 * - Provider ids are diagnostics. Callers must never render `reply.provider`.
 */
export type ModelRole = "system" | "user" | "assistant";

export interface ModelMessage {
  role: ModelRole;
  text: string;
}

export interface ModelRequest {
  messages: readonly ModelMessage[];
  /** Upper bound for the answer, not the prompt. */
  maxTokens?: number;
}

export interface ModelReply {
  text: string;
  /** Diagnostics only: never spoken, never rendered. */
  provider: string;
  ms: number;
  local: boolean;
}

export interface ModelProvider {
  id: string;
  /** Lower starts first. Equal priorities keep registration order. */
  priority: number;
  /** When to start the next provider while this one is still working. */
  hedgeMs?: number;
  /** Per-provider ceiling; aborts this provider and moves on. */
  timeoutMs?: number;
  available?: () => boolean;
  complete: (request: ModelRequest, signal: AbortSignal) => Promise<string>;
}

export interface HttpProviderConfig {
  id: string;
  /** Same-origin path ("/v1/chat/completions") or an https URL. */
  endpoint: string;
  model?: string;
  priority?: number;
  hedgeMs?: number;
  timeoutMs?: number;
  /** Public routing hints only; secret-shaped names are rejected. */
  headers?: Record<string, string>;
}

export type ProviderEntry = ModelProvider | HttpProviderConfig;

export interface RouterConfig {
  providers?: readonly ProviderEntry[];
  /** The never-fails teacher. Must return a human sentence. */
  local: (request: ModelRequest) => string | Promise<string>;
  hedgeMs?: number;
  fallbackAfterMs?: number;
  timeoutMs?: number;
  benchMs?: number;
  failuresToBench?: number;
}

export interface ProviderHealth {
  id: string;
  priority: number;
  benched: boolean;
  samples: number;
  failures: number;
  lastMs: number | null;
}

export interface ModelRouter {
  register(provider: ProviderEntry): boolean;
  registerAll(providers: readonly ProviderEntry[]): number;
  providers(): readonly ProviderHealth[];
  ask(request: ModelRequest): Promise<ModelReply>;
  /** Stop path: aborts every active provider, including hedge losers. */
  cancelAll(): void;
  /** Test hook: clear health and benches. */
  reset(): void;
}

export const DEFAULT_HEDGE_MS = 700;
export const DEFAULT_FALLBACK_MS = 1500;
export const DEFAULT_TIMEOUT_MS = 6000;
export const DEFAULT_BENCH_MS = 30_000;
export const FAILURES_TO_BENCH = 3;

const MAX_PROVIDERS = 4096;
const SECRET_HEADER = /authorization|api[-_]?key|cookie|secret|token|password/i;
const LOCAL_FAILURE = "I'm sorry, I didn't catch that. Say it once more, or ask me another way.";
const LOCAL_TIMEOUT = "I'm still here. Let's go through it one short step at a time. Ask me to repeat the last line.";

export class RouterCancelledError extends Error {
  constructor() {
    super("model-router: cancelled");
    this.name = "RouterCancelledError";
  }
}

export function isRouterCancelled(error: unknown): boolean {
  return error instanceof RouterCancelledError;
}

function usableText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text === "" ? null : text;
}

function normaliseRequest(request: ModelRequest): ModelRequest {
  if (!request || !Array.isArray(request.messages) || request.messages.length === 0) {
    throw new TypeError("model-router: a request needs at least one message");
  }
  const messages = request.messages.map((message) => {
    if (!message || typeof message.text !== "string") {
      throw new TypeError("model-router: every message needs text");
    }
    return { role: message.role, text: message.text };
  });
  return { messages, maxTokens: request.maxTokens };
}

function sameOriginPath(endpoint: string): boolean {
  return endpoint.startsWith("/") && !endpoint.startsWith("//");
}

function httpsEndpoint(endpoint: string): boolean {
  if (!endpoint.startsWith("https://")) return false;
  try {
    const host = new URL(endpoint).hostname;
    return host !== "" && host !== "localhost" && host !== "127.0.0.1";
  } catch {
    return false;
  }
}

/** Same-origin path or HTTPS. Plain HTTP only for loopback, never a public host. */
export function isSafeEndpoint(endpoint: string): boolean {
  if (typeof endpoint !== "string" || endpoint === "") return false;
  if (sameOriginPath(endpoint)) return true;
  if (endpoint.startsWith("http://")) {
    try {
      const host = new URL(endpoint).hostname;
      return host === "localhost" || host === "127.0.0.1" || host === "::1";
    } catch {
      return false;
    }
  }
  return httpsEndpoint(endpoint);
}

/** Soft fallback text used when the provider is temporarily unavailable. */
export const UNAVAILABLE = "I'm with you in a moment. Your lesson is safe, so please say that again.";

/**
 * Turns a plain config entry into a provider. This is the unlimited seam: any
 * number of entries can be supplied from configuration, and none of them edits
 * routing logic. Invalid or credential-bearing entries are rejected, not
 * silently weakened.
 */
export function httpProvider(config: HttpProviderConfig): ModelProvider | null {
  if (!config || typeof config.id !== "string" || config.id.trim() === "") return null;
  if (!isSafeEndpoint(config.endpoint)) return null;
  for (const name of Object.keys(config.headers ?? {})) {
    if (SECRET_HEADER.test(name)) return null;
  }
  const endpoint = config.endpoint;
  const model = typeof config.model === "string" ? config.model : undefined;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  for (const [name, value] of Object.entries(config.headers ?? {})) {
    if (typeof value === "string" && value !== "") headers[name] = value;
  }
  return {
    id: config.id,
    priority: Number.isFinite(config.priority) ? Number(config.priority) : 100,
    hedgeMs: config.hedgeMs,
    timeoutMs: config.timeoutMs,
    available: () => true,
    async complete(request, signal) {
      const body: Record<string, unknown> = {
        messages: request.messages.map((message) => ({ role: message.role, content: message.text })),
        stream: false,
      };
      if (model) body.model = model;
      if (typeof request.maxTokens === "number" && request.maxTokens > 0) {
        body.max_tokens = Math.min(request.maxTokens, 2048);
      }
      const init: RequestInit = { method: "POST", headers, body: JSON.stringify(body), signal };
      let response: Response;
      // A gateway 503 is transient. Retry once, bounded by the provider's
      // timeout/abort signal, then throw so router health and fallback work.
      for (let attempt = 0; ; attempt += 1) {
        try {
          response = await fetch(endpoint, init);
        } catch (error) {
          // Preserve cancellation so the router can hedge or stop. Other
          // network/CORS failures count as provider failures and trigger fallback.
          throw error;
        }
        if (response.status !== 503 || attempt >= 1) break;
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, 100);
          const abort = () => {
            clearTimeout(timer);
            reject(signal.reason ?? new Error("model-router: aborted"));
          };
          signal.addEventListener("abort", abort, { once: true });
          if (signal.aborted) abort();
        });
      }
      if (!response.ok) throw new Error("model-router: http " + response.status);
      const payload = (await response.json()) as {
        text?: unknown;
        choices?: readonly { message?: { content?: unknown } }[];
      };
      const direct = usableText(payload?.text);
      if (direct) return direct;
      const choice = usableText(payload?.choices?.[0]?.message?.content);
      if (choice) return choice;
      throw new Error("model-router: empty answer");
    },
  };
}

/** Reads an untrusted config array (window, JSON file) into safe entries. */
export function readProviderConfig(source: unknown): HttpProviderConfig[] {
  if (!Array.isArray(source)) return [];
  const out: HttpProviderConfig[] = [];
  for (const raw of source) {
    if (!raw || typeof raw !== "object") continue;
    const entry = raw as Partial<HttpProviderConfig>;
    if (typeof entry.id !== "string" || typeof entry.endpoint !== "string") continue;
    out.push({
      id: entry.id,
      endpoint: entry.endpoint,
      model: typeof entry.model === "string" ? entry.model : undefined,
      priority: Number.isFinite(entry.priority) ? Number(entry.priority) : undefined,
      hedgeMs: Number.isFinite(entry.hedgeMs) ? Number(entry.hedgeMs) : undefined,
      timeoutMs: Number.isFinite(entry.timeoutMs) ? Number(entry.timeoutMs) : undefined,
      headers:
        entry.headers && typeof entry.headers === "object"
          ? Object.fromEntries(
              Object.entries(entry.headers).filter((pair): pair is [string, string] => typeof pair[1] === "string"),
            )
          : undefined,
    });
    if (out.length >= MAX_PROVIDERS) break;
  }
  return out;
}

export function isHttpConfig(entry: ProviderEntry): entry is HttpProviderConfig {
  return typeof (entry as HttpProviderConfig).endpoint === "string" && typeof (entry as ModelProvider).complete !== "function";
}

export function createModelRouter(config: RouterConfig): ModelRouter {
  const hedgeMs = Math.max(50, config.hedgeMs ?? DEFAULT_HEDGE_MS);
  const fallbackAfterMs = Math.max(100, config.fallbackAfterMs ?? DEFAULT_FALLBACK_MS);
  const timeoutMs = Math.max(200, config.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const benchMs = Math.max(1000, config.benchMs ?? DEFAULT_BENCH_MS);
  const failuresToBench = Math.max(1, config.failuresToBench ?? FAILURES_TO_BENCH);

  const entries = new Map<string, ModelProvider>();
  const health = new Map<string, { samples: number; failures: number; lastMs: number | null; streak: number; benchUntil: number }>();
  let order = 0;
  const registration = new Map<string, number>();

  function healthOf(id: string) {
    let row = health.get(id);
    if (!row) {
      row = { samples: 0, failures: 0, lastMs: null, streak: 0, benchUntil: 0 };
      health.set(id, row);
    }
    return row;
  }

  function register(entry: ProviderEntry): boolean {
    if (!entry || entries.size >= MAX_PROVIDERS) return false;
    const provider = isHttpConfig(entry) ? httpProvider(entry) : (entry as ModelProvider);
    if (!provider || typeof provider.id !== "string" || provider.id.trim() === "") return false;
    if (typeof provider.complete !== "function") return false;
    if (entries.has(provider.id)) return false;
    entries.set(provider.id, provider);
    registration.set(provider.id, order++);
    return true;
  }

  function registerAll(list: readonly ProviderEntry[]): number {
    if (!Array.isArray(list)) return 0;
    let added = 0;
    for (const entry of list) if (register(entry)) added += 1;
    return added;
  }

  function providers(): readonly ProviderHealth[] {
    const now = Date.now();
    return [...entries.values()]
      .sort((a, b) => (registration.get(a.id) ?? 0) - (registration.get(b.id) ?? 0))
      .map((provider) => {
        const row = healthOf(provider.id);
        return {
          id: provider.id,
          priority: provider.priority,
          benched: row.benchUntil > now,
          samples: row.samples,
          failures: row.failures,
          lastMs: row.lastMs,
        };
      });
  }

  let active: { controller: AbortController } | null = null;

  function cancelAll(): void {
    active?.controller.abort();
    active = null;
  }

  function reset(): void {
    cancelAll();
    health.clear();
  }

  function recordSuccess(provider: ModelProvider, ms: number): void {
    const row = healthOf(provider.id);
    row.samples += 1;
    row.lastMs = ms;
    row.streak = 0;
    row.benchUntil = 0;
  }

  function recordFailure(provider: ModelProvider, ms: number): void {
    const row = healthOf(provider.id);
    row.samples += 1;
    row.failures += 1;
    row.lastMs = ms;
    row.streak += 1;
    if (row.streak >= failuresToBench) row.benchUntil = Date.now() + benchMs;
  }

  function available(provider: ModelProvider): boolean {
    if (healthOf(provider.id).benchUntil > Date.now()) return false;
    if (typeof provider.available !== "function") return true;
    try {
      return provider.available() !== false;
    } catch {
      return false;
    }
  }

  function localReply(request: ModelRequest, started: number, reason: string): ModelReply {
    return { text: reason, provider: "local", ms: Date.now() - started, local: true };
  }

  async function localText(request: ModelRequest, started: number): Promise<ModelReply> {
    try {
      const value = await config.local(request);
      const text = usableText(value);
      return { text: text ?? LOCAL_FAILURE, provider: "local", ms: Date.now() - started, local: true };
    } catch {
      return localReply(request, started, LOCAL_FAILURE);
    }
  }

  async function ask(raw: ModelRequest): Promise<ModelReply> {
    const request = normaliseRequest(raw);
    cancelAll();
    const started = Date.now();
    const turn = { controller: new AbortController() };
    active = turn;

    const candidates = [...entries.values()]
      .filter((provider) => provider.id !== "local" && available(provider))
      .sort((a, b) => a.priority - b.priority || (registration.get(a.id) ?? 0) - (registration.get(b.id) ?? 0));

    if (candidates.length === 0) {
      const reply = await localText(request, started);
      if (active === turn) active = null;
      return reply;
    }

    if (turn.controller.signal.aborted) throw new RouterCancelledError();

    return new Promise<ModelReply>((resolve, reject) => {
      let settled = false;
      let running = 0;
      let next = 0;
      const timers = new Set<ReturnType<typeof setTimeout>>();
      const runs = new Map<ModelProvider, { controller: AbortController; done: boolean; lost: boolean }>();

      const clearTimers = () => {
        for (const timer of timers) clearTimeout(timer);
        timers.clear();
      };

      const settle = (reply: ModelReply) => {
        if (settled) return;
        settled = true;
        clearTimers();
        for (const run of runs.values()) {
          if (!run.done) {
            run.lost = true;
            run.controller.abort();
          }
        }
        if (active === turn) active = null;
        resolve(reply);
      };

      const fail = () => {
        if (settled) return;
        settled = true;
        clearTimers();
        for (const run of runs.values()) {
          if (!run.done) {
            run.lost = true;
            run.controller.abort();
          }
        }
        if (active === turn) active = null;
        reject(new RouterCancelledError());
      };

      turn.controller.signal.addEventListener("abort", fail, { once: true });

      const fallback = setTimeout(() => {
        void localText(request, started).then(settle);
      }, fallbackAfterMs);
      timers.add(fallback);

      const startNext = (): void => {
        if (settled || next >= candidates.length) return;
        const provider = candidates[next++];
        const controller = new AbortController();
        const run = { controller, done: false, lost: false };
        runs.set(provider, run);
        running += 1;
        const begin = Date.now();
        const abortOnParent = () => controller.abort();
        turn.controller.signal.addEventListener("abort", abortOnParent, { once: true });
        const ceiling = setTimeout(() => controller.abort(), Math.max(200, provider.timeoutMs ?? timeoutMs));
        timers.add(ceiling);

        Promise.resolve()
          .then(() => provider.complete(request, controller.signal))
          .then((value) => {
            if (run.done || settled) return;
            run.done = true;
            running -= 1;
            clearTimeout(ceiling);
            timers.delete(ceiling);
            const text = usableText(value);
            if (!text) {
              if (!run.lost) recordFailure(provider, Date.now() - begin);
              if (running === 0) startNext();
              return;
            }
            recordSuccess(provider, Date.now() - begin);
            settle({ text, provider: provider.id, ms: Date.now() - started, local: false });
          })
          .catch(() => {
            if (run.done || settled) return;
            run.done = true;
            running -= 1;
            clearTimeout(ceiling);
            timers.delete(ceiling);
            if (!run.lost) recordFailure(provider, Date.now() - begin);
            if (running === 0) startNext();
          });
      };

      // Hedge: while one provider is still working, begin the next at the window.
      const hedge = setTimeout(() => {
        if (!settled && running > 0) startNext();
      }, Math.max(50, candidates[0].hedgeMs ?? hedgeMs));
      timers.add(hedge);

      startNext();
    });
  }

  registerAll(config.providers ?? []);
  return { register, registerAll, providers, ask, cancelAll, reset };
}

export { LOCAL_FAILURE, LOCAL_TIMEOUT };
