/**
 * Pass 30 (marker: mathcat-client): cached MathCAT speech for the client.
 *
 * `mathcatSpeakCached` asks the same-origin `/v1/mathcat` proxy (through
 * `mathcatSpeak` in model-setup.ts — the only module allowed to do network IO
 * besides model-router.ts) and keeps the answer in a bounded LRU, so the same
 * equation is never sent twice. `speakMathCached` is the drop-in replacement
 * for the local `speakMath`: it prefers MathCAT when the input is MathML and
 * silently falls back to the local reader when the server is unreachable,
 * slow, or the input is plain notation.
 */
import { isMathML, mathcatSpeak } from "./model-setup";
import type { MathcatOptions, MathcatSpeech } from "./model-setup";
import { speakMath } from "./speech-format";

export const MATHCAT_MARKER = "mathcat-client";

/** Small bound: an equation the learner is working on repeats far more than 64 times. */
const CACHE_LIMIT = 64;

const cache = new Map<string, MathcatSpeech>();

function cacheKey(mathml: string, opts: MathcatOptions): string {
  return `${opts.language ?? "en"}|${opts.output ?? "text"}|${mathml.trim()}`;
}

function remember(key: string, value: MathcatSpeech): void {
  // Re-insert so the most recently used key sits at the tail of the LRU.
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next();
    if (oldest.done) break;
    cache.delete(oldest.value);
  }
}

/** Test seam: forget every cached answer (never touches the network). */
export function clearMathcatCache(): void {
  cache.clear();
}

/**
 * Local speech for MathML when the MathCAT server is unavailable: strip the
 * tags down to their notation ("x^2", "1/2") and hand it to the local reader,
 * so a 502 or a timeout still says "x squared" / "one half".
 */
const TAG_RE = new RegExp("<" + "/?[A-Za-z_][-\\w:.]*[^>]*>", "g");

function speakMathXMLocal(mathml: string): string {
  const stripped = mathml.replace(TAG_RE, " ").replace(/\s+/g, " ").trim();
  const notation = stripped
    .replace(/\b(\d+)\s+(\d+)\b/g, "$1/$2")
    .replace(/(^|[\s(])([A-Za-z0-9.]+)\s+(\d+)(?=$|[\s)])/g, "$1$2^$3");
  return speakMath(notation);
}

export function mathcatCacheSize(): number {
  return cache.size;
}

/**
 * MathCAT speech for a MathML string, memoised. Resolves `null` when the
 * server cannot answer or the input is not MathML, so callers can fall back.
 */
export async function mathcatSpeakCached(
  mathml: string,
  opts: MathcatOptions = {},
): Promise<MathcatSpeech | null> {
  if (!isMathML(mathml)) return null;
  const key = cacheKey(mathml, opts);
  const hit = cache.get(key);
  if (hit) {
    remember(key, hit);
    return hit;
  }
  try {
    const answer = await mathcatSpeak(mathml, opts);
    remember(key, answer);
    return answer;
  } catch {
    // Unreachable, timed out or malformed answer: only server answers are
    // cached, so the next call retries the server.
    return null;
  }
}

/**
 * Drop-in for `speakMath` that prefers server MathCAT speech. MathML input is
 * read by MathCAT ("x squared", "one half"); everything else — and any MathML
 * the server could not answer — is read by the local formatter.
 */
export async function speakMathCached(input: string, opts: MathcatOptions = {}): Promise<string> {
  if (isMathML(input)) {
    const answer = await mathcatSpeakCached(input, opts);
    if (answer?.text) return answer.text;
  }
  if (isMathML(input)) return speakMathXMLocal(input) || speakMath(input);
  return speakMath(input);
}
