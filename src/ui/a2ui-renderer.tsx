/**
 * Pass 31 (marker: a2ui-renderer) — the declarative tutor lesson surface.
 *
 * A lesson is data, not markup: a zod-validated `A2uiLesson` of typed
 * components (explanation, step, math, quiz, hint, visual, status). The React
 * renderer turns that data into accessible semantic HTML — headings, ordered
 * lists, a radiogroup of native keyboard-operable quiz options, and a visible
 * text alternative for every math expression and visual, because the eye and
 * the ear must always agree.
 *
 * `presentLessonReply` is the bridge to the existing presenter/live region: it
 * writes each NEW reply to the visible status line AND the polite live region
 * so it is spoken and written exactly once.
 *
 * Offline and self-contained: no network, no provider names in visible text.
 * The @a2ui/* packages stay available for the streaming surface, but this
 * renderer owns the accessible static contract (native radios, aria-live
 * polite) that a binderless A2uiSurface does not provide on its own.
 */
import React from "react";
import { z } from "zod";

/** Proof-of-completion marker for the accessible lesson surface. */
export const A2UI_RENDERER = "a2ui-renderer";

const id = z.string().min(1);

export const A2uiExplanationSchema = z.object({ kind: z.literal("explanation"), text: z.string().min(1) });
export const A2uiStepSchema = z.object({ kind: z.literal("step"), steps: z.array(z.string().min(1)).min(1) });
export const A2uiMathSchema = z.object({
  kind: z.literal("math"),
  expression: z.string().min(1),
  alternative: z.string().min(1),
});
export const A2uiQuizOptionSchema = z.object({
  id: id,
  label: z.string().min(1),
  correct: z.boolean(),
});
export const A2uiQuizSchema = z.object({
  kind: z.literal("quiz"),
  prompt: z.string().min(1),
  options: z.array(A2uiQuizOptionSchema).min(2),
  feedbackCorrect: z.string().min(1).optional(),
  feedbackIncorrect: z.string().min(1).optional(),
});
export const A2uiHintSchema = z.object({ kind: z.literal("hint"), text: z.string().min(1) });
export const A2uiVisualSchema = z.object({
  kind: z.literal("visual"),
  caption: z.string().min(1).optional(),
  alternative: z.string().min(1),
});
export const A2uiStatusSchema = z.object({ kind: z.literal("status"), text: z.string().min(1) });

export const A2uiComponentSchema = z.discriminatedUnion("kind", [
  A2uiExplanationSchema,
  A2uiStepSchema,
  A2uiMathSchema,
  A2uiQuizSchema,
  A2uiHintSchema,
  A2uiVisualSchema,
  A2uiStatusSchema,
]);

function refineLesson<T extends z.ZodTypeAny>(doc: T) {
  return doc
    .superRefine((value: unknown, ctx) => {
      const v = value as { order?: string[]; components?: Record<string, z.infer<typeof A2uiComponentSchema>> };
      const order = v.order ?? [];
      if (new Set(order).size !== order.length) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["order"], message: "duplicate ids in order" });
      }
      for (const key of order) {
        const comp = v.components?.[key];
        if (!comp) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["order", key], message: "missing component" });
          continue;
        }
        if (comp.kind === "quiz") {
          if (new Set(comp.options.map((o) => o.id)).size !== comp.options.length) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["components", key, "options"], message: "duplicate option id" });
          }
          if (!comp.options.some((o) => o.correct)) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["components", key, "options"], message: "no correct option" });
          }
        }
      }
      const declared = Object.keys(v.components ?? {});
      for (const key of declared) {
        if (!order.includes(key)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["order"], message: `component not in order: ${key}` });
        }
      }
    });
}

const baseLesson = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  components: z.record(z.string(), A2uiComponentSchema),
  order: z.array(z.string().min(1)).min(1),
});

export const A2uiLessonSchema = refineLesson(baseLesson);

export type A2uiComponent = z.infer<typeof A2uiComponentSchema>;
export type A2uiLesson = z.infer<typeof A2uiLessonSchema>;
export type A2uiQuiz = z.infer<typeof A2uiQuizSchema>;

/** Throws on an invalid document; callers that want a result use safeParse. */
export function parseLesson(value: unknown): A2uiLesson {
  return A2uiLessonSchema.parse(value);
}

/**
 * Smallest renderable lesson around a single component (producer convenience:
 * one component becomes a one-item lesson without hand-writing the envelope).
 */
export function lessonSlice(input: {
  id: string;
  title: string;
  component?: unknown;
  components?: Record<string, unknown>;
  order?: string[];
}): A2uiLesson {
  const components = input.components ?? { slice: input.component };
  const order = input.order ?? Object.keys(components);
  return A2uiLessonSchema.parse({ id: input.id, title: input.title, components, order });
}

/** Validate a single component (used by tests and by streaming producers). */
export function parseComponent(value: unknown): A2uiComponent {
  return A2uiComponentSchema.parse(value);
}

// ---------------------------------------------------------------------------
// Resting stage contract: the cold-start spoken line is unchanged.
// ---------------------------------------------------------------------------
export function restStageText(): string {
  return "Your turn.";
}

// ---------------------------------------------------------------------------
// The spoken line of a lesson: the first explanation/step/hint text, or the
// reply passed alongside the lesson. This is what the ear and the live region
// receive, in order, so speech and text always agree.
// ---------------------------------------------------------------------------
export function replyLine(lesson: A2uiLesson): string {
  for (const key of lesson.order) {
    const comp = lesson.components[key];
    if (!comp) continue;
    if (comp.kind === "explanation" || comp.kind === "hint" || comp.kind === "status") return comp.text;
    if (comp.kind === "step") return comp.steps.join(". ");
    if (comp.kind === "math") return comp.alternative;
    if (comp.kind === "visual") return comp.caption ?? comp.alternative;
    if (comp.kind === "quiz") return comp.prompt;
  }
  return restStageText();
}

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------
const visuallyHidden: React.CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
  border: 0,
};

function QuizView({ component, onAnswer }: { component: A2uiQuiz; onAnswer?: (optionId: string, correct: boolean) => void }) {
  const [selected, setSelected] = React.useState<string | null>(null);
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const groupId = `quiz-${uid}`;
  const selectedOption = component.options.find((o) => o.id === selected) ?? null;
  const feedback = selectedOption
    ? selectedOption.correct
      ? component.feedbackCorrect ?? "Correct."
      : component.feedbackIncorrect ?? "Not quite — try again."
    : "";

  return (
    <section className="a2ui-quiz" aria-labelledby={groupId}>
      <h4 id={groupId}>{component.prompt}</h4>
      <div role="radiogroup" aria-label={component.prompt}>
        {component.options.map((option) => {
          const checked = selected === option.id;
          return (
            <label key={option.id} className="a2ui-quiz-option">
              <input
                type="radio"
                name={groupId}
                value={option.id}
                checked={checked}
                aria-checked={checked}
                onChange={() => {
                  setSelected(option.id);
                  onAnswer?.(option.id, option.correct);
                }}
              />
              <span>{option.label}</span>
            </label>
          );
        })}
      </div>
      {feedback ? (
        <p
          className="a2ui-quiz-feedback"
          role="status"
          aria-live="polite"
          data-tone={selectedOption?.correct ? "correct" : "incorrect"}
        >
          {feedback}
        </p>
      ) : null}
    </section>
  );
}

function ComponentView({ component, onAnswer }: { component: A2uiComponent; onAnswer?: (optionId: string, correct: boolean) => void }) {
  switch (component.kind) {
    case "explanation":
      return (
        <section className="a2ui-explanation">
          <h3>Explanation</h3>
          <p>{component.text}</p>
        </section>
      );
    case "step":
      return (
        <section className="a2ui-step">
          <h3>Steps</h3>
          <ol>
            {component.steps.map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
        </section>
      );
    case "math":
      return (
        <section className="a2ui-math">
          <p className="a2ui-math-expression" aria-label={component.alternative}>
            <span aria-hidden="true">{component.expression}</span>
            <span className="a2ui-math-alternative" style={visuallyHidden}>
              {component.alternative}
            </span>
          </p>
          <p className="a2ui-math-spoken">{component.alternative}</p>
        </section>
      );
    case "quiz":
      return <QuizView component={component} onAnswer={onAnswer} />;
    case "hint":
      return (
        <aside className="a2ui-hint" aria-live="off">
          <h3>Hint</h3>
          <p>{component.text}</p>
        </aside>
      );
    case "visual":
      return (
        <figure className="a2ui-visual">
          <div role="img" aria-label={component.alternative} className="a2ui-visual-frame" />
          {component.caption ? <figcaption>{component.caption}</figcaption> : null}
          <p className="a2ui-visual-alternative" style={visuallyHidden}>
            {component.alternative}
          </p>
        </figure>
      );
    case "status":
      return (
        <p className="a2ui-status" aria-live="off">
          {component.text}
        </p>
      );
    default:
      return null;
  }
}

export function A2uiLessonView({
  lesson,
  reply,
  onAnswer,
  live = true,
}: {
  lesson: A2uiLesson;
  reply?: string;
  onAnswer?: (optionId: string, correct: boolean) => void;
  /** False inside #lesson-surface, where #announcer is the one live region. */
  live?: boolean;
}) {
  const line = reply ?? replyLine(lesson);
  // The spoken line stays in the DOM for assistive tech, but when a section
  // already prints the same sentence (the explanation or a quiz prompt) it is
  // visually hidden so the learner reads it once, not twice.
  const duplicate = lesson.order.some((key: string) => {
    const comp = lesson.components[key];
    if (!comp) return false;
    if (comp.kind === "explanation") return comp.text.trim() === line.trim();
    if (comp.kind === "quiz") return comp.prompt.trim() === line.trim();
    return false;
  });
  return (
    <article className="a2ui-lesson" aria-labelledby="a2ui-lesson-title">
      <header className="a2ui-lesson-head">
        <span className="a2ui-lesson-chip" aria-hidden="true">Lesson</span>
        <h2 id="a2ui-lesson-title">{lesson.title}</h2>
      </header>
      <div
        className={duplicate ? "a2ui-spoken-line visually-hidden" : "a2ui-spoken-line"}
        aria-live={live ? "polite" : "off"}
        aria-atomic="true"
      >
        {line}
      </div>
      {lesson.order.map((key: string) => {
        const component = lesson.components[key];
        return component ? <ComponentView key={key} component={component} onAnswer={onAnswer} /> : null;
      })}
    </article>
  );
}

export const A2uiLesson = A2uiLessonView;

// ---------------------------------------------------------------------------
// Presenter bridge
// ---------------------------------------------------------------------------
export type PresenterTargets = {
  /** The existing polite live region element (screen-reader announcement). */
  announcer?: { textContent: string | null; setAttribute?: (k: string, v: string) => void } | null;
  /** The existing visible status line (what the eye reads). */
  visible?: { textContent: string | null } | null;
  /** Optional extra presenter hook (haptic, logging, onSpeech adapter, ...). */
  present?: (text: string) => void;
};

/** The last reply already emitted, so each NEW reply is spoken once. */
let lastReply: string | null = null;

/** Reset the de-duplication state (tests, cold start). */
export function resetLessonPresenter(): void {
  lastReply = null;
}

/**
 * Emit a new reply to the existing presenter + live region so it is spoken
 * AND written. A repeat of the same line is a no-op (never spoken twice).
 */
export function presentLessonReply(reply: string, targets: PresenterTargets = {}): boolean {
  const text = reply.trim();
  if (!text || text === lastReply) return false;
  lastReply = text;
  try {
    if (targets.visible) targets.visible.textContent = text;
    if (targets.announcer) {
      // Respect the Presenter's single-channel mode: in instrument mode the
      // announcer is aria-live="off" and browser speech is already speaking.
      // Forcing it polite here created a second screen-reader voice.
      targets.announcer.textContent = text;
    }
    targets.present?.(text);
  } catch {
    /* a presenter adapter is optional; never break the lesson turn */
  }
  return true;
}

/** Convenience: emit the spoken line of a validated lesson. */
export function presentLesson(lesson: A2uiLesson, targets: PresenterTargets = {}): boolean {
  return presentLessonReply(replyLine(lesson), targets);
}
