/* manim-clip-match: pure clip selection for the cached Manim clips.
   Marker: manim-clip-matching.
   Honest keyword mapping to the real manifest (public/manim/clips.json):
   - clip id /x-squared|xsquared/  -> text about x squared / square roots / quadratics
   - clip id /slope|rise-over-run/ -> text about slope / gradient / a line
   - clip id /unit-circle/         -> text about the unit circle / trig / angle (no such
                                      clip is shipped today, so that text selects nothing)
   - the clip topic fallback only fires when nothing else matched AND the text is
     actually about that topic, so a stray word like "algebra" alone never lies.
   There is no fraction clip in the manifest, so the old dead /fraction/ branch is gone. */

import type { ClipManifest, ManimClip } from "./manim-clips";

export const MANIM_CLIP_MATCHING_MARKER = "manim-clip-matching";

const X_SQUARED_TEXT = /\bx\s*(?:squared|²|\^2|2\b)|square root|\broots?\b|\bquadratic\b/i;
const SLOPE_TEXT = /slope|rise\s+over\s+run|gradient|\bline\b/i;
const UNIT_CIRCLE_TEXT = /unit\s+circle|\btrig(?:onometry)?\b|\bangle\b/i;

/** Does this clip honestly illustrate the given reply text? */
export function clipMatchesText(clip: ManimClip, text: string): boolean {
  const id = clip.id.toLowerCase();
  if (/x-squared|xsquared/.test(id)) return X_SQUARED_TEXT.test(text);
  if (/slope|rise-over-run/.test(id)) return SLOPE_TEXT.test(text);
  if (/unit-circle/.test(id)) return UNIT_CIRCLE_TEXT.test(text);
  return false;
}

/** Specific topic fallback: the topic word must appear in a sentence that is about it. */
function topicFallbackMatch(clip: ManimClip, text: string): boolean {
  const lower = text.toLowerCase();
  const topic = (clip.topic || "").toLowerCase();
  if (!topic || !lower.includes(topic)) return false;
  if (topic === "algebra") {
    // 'algebra' is just the word: the reply must also be doing algebra, i.e.
    // an equation / solution / a squared unknown, not a passing mention or the
    // bare topic word on its own.
    return /equation|\bsolve\b|\bsolutions?\b|\bx\s*(?:squared|²|\^2)/i.test(text);
  }
  return true;
}

/** Pick the one cached clip that fits the reply, or null. Never invents a clip. */
export function manimClipForText(clips: ClipManifest | ManimClip[] | null | undefined, text: string): ManimClip | null {
  const list = Array.isArray(clips) ? clips : clips?.clips ?? [];
  const reply = typeof text === "string" ? text : "";
  if (!list.length || !reply.trim()) return null;
  for (const clip of list) if (clipMatchesText(clip, reply)) return clip;
  for (const clip of list) if (topicFallbackMatch(clip, reply)) return clip;
  return null;
}
