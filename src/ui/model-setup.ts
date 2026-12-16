/**
 * Pass 389: the live model layer STAVE boots with (marker: model-setup).
 *
 * The browser never holds a key. The only network provider is the same-origin
 * proxy served by `server.py`, and it is registered only after `/health`
 * answers, so a static file copy of the app spends no failed requests. Any
 * additional provider comes from `window.STAVE_MODEL_PROVIDERS`, which is data,
 * not code: the registry accepts any number of entries.
 */
import { createModelRouter, httpProvider, readProviderConfig, type ModelProvider, type ModelRouter } from "./model-router";

declare global {
  interface Window {
    STAVE_MODEL_PROVIDERS?: unknown;
    STAVE_MODEL_ENDPOINT?: unknown;
  }
}

export const ROUTER_LOCAL_FALLBACK =
  "I can still walk this through step by step. Ask me to repeat the last line.";

// The learner's brain. `noesis-tutor` is the gateway alias led by the fast
// healthy providers (Groq, Gemini); Ember and NIM are the development backbone
// for the STAVE agents, not the tutor. Flash and voice models join the same
// alias later through the provider registry, with no client change.
const PROXY_MODEL = "noesis-tutor";
const PROXY_PATH = "/v1/chat/completions";
const PROBE_MS = 1500;

function canUseNetwork(): boolean {
  return typeof window !== "undefined" && /^https?:$/.test(window.location.protocol);
}

/**
 * Starts the health probe. Resolves true once the proxy answers, and keeps
 * re-probing so a server that comes back is used again without a reload.
 */
export function watchProxy(): { ready(): boolean; stop(): void } {
  let ready = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  const probe = () => {
    if (stopped || !canUseNetwork()) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), PROBE_MS);
    fetch("/health", { method: "GET", signal: controller.signal, cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { status?: string } | null) => {
        ready = body?.status === "ready";
      })
      .catch(() => {
        ready = false;
      })
      .finally(() => {
        clearTimeout(timeout);
        if (!stopped) timer = setTimeout(probe, ready ? 30_000 : 10_000);
      });
  };

  probe();
  return {
    ready: () => ready,
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
  };
}

export function createStaveRouter(local: () => string = () => ROUTER_LOCAL_FALLBACK): ModelRouter {
  const probe = watchProxy();
  const providers: ModelProvider[] = [];

  const endpoint =
    typeof window !== "undefined" && typeof window.STAVE_MODEL_ENDPOINT === "string" && window.STAVE_MODEL_ENDPOINT !== ""
      ? window.STAVE_MODEL_ENDPOINT
      : PROXY_PATH;
  const proxy = httpProvider({ id: "stave-proxy", endpoint, model: PROXY_MODEL, priority: 10 });
  if (proxy) {
    providers.push({ ...proxy, available: () => probe.ready() });
  }

  const router = createModelRouter({
    local,
    providers,
    hedgeMs: 900,
    // The gateway answers a small turn in under a second and has its own 12 s
    // deadline. Wait long enough for a real answer, then answer locally.
    fallbackAfterMs: 3500,
    timeoutMs: 9000,
  });

  if (typeof window !== "undefined") {
    router.registerAll(readProviderConfig(window.STAVE_MODEL_PROVIDERS));
  }
  return router;
}
