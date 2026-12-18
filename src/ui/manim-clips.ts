/* manim-clips: cached Manim math clips played in the visual layer. */
// Pass 36 (marker: manim-clips): short cached animated math clips sit near the
// orb. Captions are toggled into the polite live region; reduced-motion gets
// a still poster plus the full text alternative; clear/next/got-it stop them.

export type ClipCaption = { atMs: number; text: string };
export type ManimClip = {
  id: string; title: string; topic: string; durationMs: number; frameMs: number;
  frames: string[]; poster: string; captions: ClipCaption[]; alt: string;
};
export type ClipManifest = { version: number; generator?: string; clips: ManimClip[] };

export type ElementLike = {
  className?: string; dataset: Record<string, string | undefined>; textContent?: string; innerHTML?: string;
  style?: Record<string, string | number | undefined>;
  setAttribute?: (name: string, value: string) => void; getAttribute?: (name: string) => string | null;
  append?: (child: ElementLike) => void; appendChild?: (child: ElementLike) => void;
  remove?: () => void; children?: ElementLike[]; parentNode?: { children?: ElementLike[] };
};
type DocumentLike = { querySelector: (s: string) => ElementLike | null; createElement: (tag: string) => ElementLike };

/** Manifest schema check: stable, deterministic, used by the tests and at runtime. */
export function validateManifest(input: unknown): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const m = input as Partial<ClipManifest> | null;
  if (!m || typeof m !== "object") return { ok: false, errors: ["manifest is not an object"] };
  if (typeof m.version !== "number") errors.push("version must be a number");
  if (!Array.isArray(m.clips) || m.clips.length === 0) errors.push("clips must be a non-empty array");
  for (const c of (m.clips ?? []) as unknown[]) {
    const clip = c as Partial<ManimClip>;
    const id = typeof clip.id === "string" ? clip.id : "(missing)";
    if (typeof clip.id !== "string" || !clip.id) errors.push(`${id}: id required`);
    if (typeof clip.title !== "string" || !clip.title) errors.push(`${id}: title required`);
    if (typeof clip.alt !== "string" || clip.alt.length < 20) errors.push(`${id}: alt text required`);
    if (typeof clip.durationMs !== "number" || clip.durationMs <= 0) errors.push(`${id}: durationMs must be positive`);
    if (!Array.isArray(clip.frames) || clip.frames.length === 0 || clip.frames.some((f) => typeof f !== "string"))
      errors.push(`${id}: frames must be a non-empty string array`);
    if (typeof clip.poster !== "string" || !clip.poster) errors.push(`${id}: poster required`);
    if (!Array.isArray(clip.captions) || clip.captions.length === 0) errors.push(`${id}: captions required`);
    for (const cap of (clip.captions ?? []) as Partial<ClipCaption>[]) {
      if (typeof cap.text !== "string" || !cap.text || typeof cap.atMs !== "number" || cap.atMs < 0)
        errors.push(`${id}: each caption needs numeric atMs and text`);
      else if (typeof clip.durationMs === "number" && cap.atMs > clip.durationMs)
        errors.push(`${id}: caption atMs beyond durationMs`);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function reducedMotionPreferred(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Which caption is on screen at a given playhead position, or null before the first. */
export function captionAt(clip: ManimClip, elapsedMs: number): ClipCaption | null {
  let current: ClipCaption | null = null;
  for (const cap of clip.captions) if (cap.atMs <= elapsedMs && (!current || cap.atMs >= current.atMs)) current = cap;
  return current;
}

export type ClipPlayer = {
  show(clip: ManimClip): void;
  captionsEnabled(): boolean;
  toggleCaptions(): boolean;
  tick(elapsedMs: number): void;
  frame(): { index: number; src: string } | null;
  finish(): void;
  clear(): void; next(): void; gotIt(): void;
  current(): ManimClip | null;
  liveText(): string;
  element(): ElementLike | null;
  /** True while a clip is playing (show() was called and nothing cleared it). */
  playing(): boolean;
  /** Total clip time, or 0 when nothing is playing. */
  durationMs(): number;
};
type Options = { reducedMotion?: () => boolean; now?: () => number };

export function createClipPlayer(
  getDocument: () => DocumentLike | null = () => (typeof document === "undefined" ? null : (document as unknown as DocumentLike)),
  opts: Options = {},
): ClipPlayer {
  let clip: ManimClip | null = null;
  let el: ElementLike | null = null;
  let captions = true;
  let index = 0;
  let announced: string | null = null;
  const reduced = (): boolean => (opts.reducedMotion ?? reducedMotionPreferred)();
  const now = (): number => (opts.now ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now())))();

  let captionRegion: ElementLike | null = null;
  /**
   * Clip captions go to their own region (#manim-caption) so they never
   * overwrite the orb's role="status" state line (#state-line) or the single
   * speech live region (#announcer) while the answer is being read aloud.
   * Fall back to a generic live region only when the shipped markup is absent.
   */
  function live(): ElementLike | null {
    const doc = getDocument();
    if (!doc) return null;
    return doc.querySelector("[data-manim-caption-region]")
      ?? doc.querySelector("[data-live-region]")
      ?? doc.querySelector("[aria-live=polite]");
  }
  function say(text: string): void {
    if (announced === text) return;
    announced = text;
    const region = live();
    if (region) {
      captionRegion = region;
      region.textContent = text;
      region.setAttribute?.("data-manim-caption", "true");
    }
  }
  function teardown(): void {
    if (captionRegion) {
      captionRegion.textContent = "";
      captionRegion.setAttribute?.("data-manim-caption", "");
      captionRegion = null;
    }
    if (el) { if (el.remove) el.remove(); else if (el.parentNode?.children) el.parentNode.children = el.parentNode.children.filter((c) => c !== el); }
    el = null; clip = null; index = 0; announced = null;
  }

  const api: ClipPlayer = {
    show(next) {
      teardown();
      clip = next; captions = true;
      const doc = getDocument();
      const stage = doc?.querySelector("[data-manim-clips],[data-visual-stage],#visual-stage") ?? null;
      if (doc && stage) {
        const figure = doc.createElement("figure");
        figure.className = "manim-clip"; figure.dataset.clipId = next.id; figure.dataset.reducedMotion = String(reduced());
        figure.setAttribute?.("role", "img"); figure.setAttribute?.("aria-label", next.alt);
        figure.dataset.alternative = next.alt;
        const img = doc.createElement("img");
        img.setAttribute?.("src", reduced() ? next.poster : next.frames[0]);
        img.setAttribute?.("alt", next.alt);
        (img as ElementLike).dataset.src = reduced() ? next.poster : next.frames[0];
        figure.append ? figure.append(img) : figure.appendChild?.(img);
        stage.append ? stage.append(figure) : stage.appendChild?.(figure);
        el = figure;
      }
      // Full text alternative is always available to the live region when motion is reduced.
      if (reduced()) say(next.alt);
    },
    captionsEnabled: () => captions,
    toggleCaptions() {
      captions = !captions;
      if (!captions && clip) say(clip.alt);
      return captions;
    },
    tick(elapsedMs) {
      if (!clip) return;
      if (reduced()) { api.frame(); say(clip.alt); return; }
      const n = clip.frames.length;
      index = Math.min(n - 1, Math.max(0, Math.floor(elapsedMs / Math.max(1, clip.frameMs))));
      if (el) { el.dataset.frame = String(index); const img = el.children?.[0]; if (img) img.setAttribute?.("src", clip.frames[index]); }
      const cap = captionAt(clip, elapsedMs);
      if (captions && cap) say(cap.text);
      if (elapsedMs >= clip.durationMs) return;
    },
    frame() {
      if (!clip) return null;
      const src = reduced() ? clip.poster : clip.frames[index] ?? clip.frames[0];
      if (el) el.dataset.frame = String(reduced() ? 0 : index);
      return { index: reduced() ? 0 : index, src };
    },
    finish() {
      if (!clip) return;
      // After the clip finishes or times out, the caption stays as the full text alternative.
      say(clip.alt);
    },
    clear() { teardown(); },
    next() { teardown(); },
    gotIt() { teardown(); },
    current: () => clip,
    liveText: () => live()?.textContent ?? "",
    element: () => el,
    playing: () => clip !== null,
    durationMs: () => (clip ? clip.durationMs : 0),
  };
  void now;
  return api;
}

export const manimClips = createClipPlayer();
export const MANIM_CLIPS_MARKER = "manim-clips";
