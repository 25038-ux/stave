/**
 * Pass 46 (marker: wire-a2ui-lesson) — the live bridge between the tutor reply
 * path and the accessible A2UI lesson surface.
 *
 * `mountLessonSurface` owns the `#lesson-surface` container and renders each
 * tutor/teaching reply as validated semantic HTML (heading, math with a text
 * alternative, keyboard-operable quiz options, hint, status) via
 * `A2uiLessonView`. It also drives the presenter bridge (`presentLessonReply`)
 * so the visible status line and the ONE polite live region (`#announcer`)
 * stay the single announcement channel — the surface is not a live region, so
 * a reply is never spoken twice.
 *
 * Only the last reply is kept (no unbounded history), the orb/state line is
 * never covered, and the surface stays empty/hidden until a reply arrives.
 */
import React from "react";
import { createRoot } from "react-dom/client";
import {
  A2uiLessonView,
  lessonSlice,
  parseComponent,
  presentLessonReply,
  type A2uiComponent,
  type A2uiLesson,
} from "./a2ui-renderer";
import { A2uiLessonSurface } from "./a2ui-surface";

/** Proof-of-completion marker for the wired lesson surface. */
export const LESSON_SURFACE = "wire-a2ui-lesson";

export type LessonSurfaceTargets = {
  announcer?: { textContent: string | null; setAttribute?: (k: string, v: string) => void } | null;
  visible?: { textContent: string | null } | null;
};

export type LessonSurface = {
  /** Render one tutor reply. Pure idle lines are ignored. */
  show: (reply: string, options?: { title?: string | null; components?: unknown[]; silent?: boolean }) => boolean;
  /** Clear the surface (lesson reset / clear / got it). */
  clear: () => void;
  /** Whether the surface currently shows a lesson. */
  hasLesson: () => boolean;
};

export type MountOptions = LessonSurfaceTargets & {
  /** Optional React root factory (tests inject a stub). */
  createRoot?: (container: Element) => { render: (node: React.ReactNode) => void; unmount?: () => void };
};

const MAX_LESSON_TEXT = 2400;

/** Lines that are only a resting/idle prompt: they must not draw a lesson. */
export function isIdleReply(reply: string): boolean {
  const text = reply.trim();
  if (!text) return true;
  return /^(your turn\.?|ready when you are\.?|listening\.{0,3}|ready\.?)$/i.test(text);
}

export function capLessonText(value: string): string {
  const text = value.trim();
  return text.length > MAX_LESSON_TEXT ? `${text.slice(0, MAX_LESSON_TEXT - 1)}…` : text;
}

/**
 * Build a validated lesson for one reply: the reply sentence is the
 * explanation (the eye and the ear read the same line) and optional extra
 * components (quiz, hint, math, steps) are validated; an invalid extra is
 * dropped rather than breaking the turn.
 */
export function lessonForReply(reply: string, title?: string | null, extra: unknown[] = []): A2uiLesson | null {
  const text = capLessonText(reply);
  if (!text || isIdleReply(text)) return null;
  const heading = title?.trim() ? title.trim() : "Lesson";
  const parsed: A2uiComponent[] = [];
  extra.forEach((candidate) => {
    try {
      parsed.push(parseComponent(candidate));
    } catch {
      /* an invalid component is dropped; the reply line always renders */
    }
  });
  const components: Record<string, unknown> = {};
  const order: string[] = [];
  const add = (key: string, component: A2uiComponent) => {
    components[key] = component;
    order.push(key);
  };
  // A card may supply its own explanation (the bank's concise idea) or a quiz
  // whose prompt is the whole reply; otherwise the reply sentence is the
  // explanation so the eye and the ear always agree.
  const hasExplanation = parsed.some((c) => c.kind === "explanation");
  const coversReply = parsed.some((c) => c.kind === "quiz" && c.prompt.trim() === text.trim());
  if (!hasExplanation && !coversReply) add("explanation", { kind: "explanation", text });
  parsed.forEach((component, index) => add(`extra-${index}`, component));
  if (order.length === 0) return null;
  return lessonSlice({ id: "live-lesson", title: heading, components, order });
}

/** Mount the surface on a container element (the `#lesson-surface` div). */
export function mountLessonSurface(container: HTMLElement, options: MountOptions = {}): LessonSurface {
  let root: { render: (node: React.ReactNode) => void } | null = null;
  let active = false;
  const ensureRoot = () => {
    if (root) return root;
    try {
      root = options.createRoot ? options.createRoot(container) : (createRoot(container) as never);
    } catch {
      root = null;
    }
    return root;
  };
  // marker: lesson-surface-reveal — the container ships `hidden` in
  // index.html, so data-lesson="shown" alone left the surface invisible
  // (hidden === true, display none, 0x0 box). Reveal/hide it here in one place.
  const reveal = (): void => {
    container.hidden = false;
    container.removeAttribute("hidden");
    container.setAttribute("data-lesson", "shown");
  };
  const clear = (): void => {
    active = false;
    try {
      root?.render(null);
      container.replaceChildren();
    } catch {
      /* a failed render never breaks the lesson turn */
    }
    container.hidden = true;
    container.setAttribute("data-lesson", "empty");
  };
  const show = (
    reply: string,
    showOptions: { title?: string | null; components?: unknown[]; silent?: boolean } = {},
  ): boolean => {
    const text = capLessonText(reply);
    if (!text || isIdleReply(text)) return false;
    // The caller already announced/spoke this line (orb voice turn or
    // announceVisible); only run the presenter bridge when the surface is the
    // speaking entry point itself.
    if (!showOptions.silent) {
      presentLessonReply(text, { announcer: options.announcer, visible: options.visible });
    }
    const lesson = lessonForReply(text, showOptions.title, showOptions.components);
    if (!lesson) return false;
    const mount = ensureRoot();
    if (mount) {
      try {
        mount.render(
          <A2uiLessonSurface lesson={lesson} reply={capLessonText(text)} fallback={<A2uiLessonView lesson={lesson} reply={capLessonText(text)} live={false} />} />,
        );
        active = true;
        reveal();
        return true;
      } catch {
        /* fall through to the plain-text fallback below */
      }
    }
    const heading = document.createElement("h2");
    heading.textContent = lesson.title;
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    container.replaceChildren(heading, paragraph);
    active = true;
    reveal();
    return true;
  };
  clear();
  return { show, clear, hasLesson: () => active };
}
