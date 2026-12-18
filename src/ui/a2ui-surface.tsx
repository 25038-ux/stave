/**
 * Pass 155 (marker: real-a2ui-surface) — render the tutor lesson with the
 * OFFICIAL `@a2ui/react` `A2uiSurface` driven by `@a2ui/web_core`'s
 * `MessageProcessor` + `basicCatalog` (v1.0 messages), instead of only the
 * hand-rolled `A2uiLessonView`.
 *
 * The official modules are loaded lazily (dynamic import) so the surface
 * paints immediately as `A2uiLessonView`; when the modules resolve the lesson
 * is re-rendered as an official A2UI surface inside a wrapper carrying
 * `data-a2ui-surface="official"`. Any failure to load or render falls back to
 * `A2uiLessonView` so a reply is never lost. The surface is never a second
 * live region: `#announcer` stays the single polite one.
 */
import React from "react";
import { A2uiLessonView, type A2uiComponent, type A2uiLesson } from "./a2ui-renderer";

/** Proof-of-completion marker: the official @a2ui/react surface renders. */
export const REAL_A2UI_SURFACE = "real-a2ui-surface";

type OfficialModules = {
  A2uiSurface: React.ComponentType<{ surface: unknown }>;
  MessageProcessor: new (catalogs: unknown[]) => {
    processMessages: (messages: unknown[]) => void;
    model: { surfacesMap: ReadonlyMap<string, unknown> };
  };
  basicCatalog: { id: string };
};

export function lessonTitle(lesson: A2uiLesson): string {
  return lesson.title;
}

export function lessonExplanation(lesson: A2uiLesson, reply?: string): string {
  const line = reply ?? "";
  if (line.trim()) return line.trim();
  const first = lesson.components[lesson.order[0] ?? ""] as A2uiComponent | undefined;
  return first && "text" in first && typeof first.text === "string" ? first.text : "";
}

export function lessonSteps(lesson: A2uiLesson): string[] {
  const out: string[] = [];
  for (const key of lesson.order) {
    const c = lesson.components[key] as A2uiComponent | undefined;
    if (c && c.kind === "step") out.push(...c.steps);
  }
  return out;
}

export function lessonMath(lesson: A2uiLesson): { expression: string; spoken: string } | null {
  for (const key of lesson.order) {
    const c = lesson.components[key] as A2uiComponent | undefined;
    if (c && c.kind === "math") {
      const spoken = (c as { alternative?: string; spoken?: string }).alternative ?? (c as { spoken?: string }).spoken ?? c.expression;
      return { expression: c.expression, spoken: String(spoken) };
    }
  }
  return null;
}

export function lessonQuiz(lesson: A2uiLesson): { question: string; options: string[]; hint?: string } | null {
  for (const key of lesson.order) {
    const c = lesson.components[key] as A2uiComponent | undefined;
    if (c && c.kind === "quiz") {
      return { question: c.prompt, options: c.options.map((o) => o.label) };
    }
  }
  return null;
}

export function lessonHint(lesson: A2uiLesson): string | null {
  for (const key of lesson.order) {
    const c = lesson.components[key] as A2uiComponent | undefined;
    if (c && c.kind === "hint") return c.text;
  }
  return null;
}

/** The A2UI v1.0 messages for one validated lesson. */
export function lessonMessages(lesson: A2uiLesson, reply?: string, surfaceId?: string) {
  const id = surfaceId ?? `lesson-${Date.now().toString(36)}`;
  const explanation = lessonExplanation(lesson, reply);
  const steps = lessonSteps(lesson);
  const math = lessonMath(lesson);
  const quiz = lessonQuiz(lesson);
  const hint = lessonHint(lesson);
  const components: unknown[] = [{ id: "root", component: "Column", children: [] as string[] }];
  const children = (components[0] as { children: string[] }).children;
  const add = (cid: string, text: string) => {
    components.push({ id: cid, component: "Text", text: { "@path": `/${cid}` } });
    children.push(cid);
  };
  add("title", lesson.title);
  if (explanation) add("explanation", explanation);
  steps.forEach((step, i) => add(`step${i}`, step));
  if (math) add("math", `${math.expression} — ${math.spoken}`);
  if (quiz) {
    add("quizQuestion", quiz.question);
    quiz.options.forEach((opt, i) => add(`option${i}`, opt));
  }
  if (hint) add("hint", hint);
  const value: Record<string, string> = {
    title: lesson.title,
    explanation,
  };
  steps.forEach((step, i) => {
    value[`step${i}`] = step;
  });
  if (math) value.math = `${math.expression} — ${math.spoken}`;
  if (quiz) {
    value.quizQuestion = quiz.question;
    quiz.options.forEach((option, i) => {
      value[`option${i}`] = option;
    });
  }
  if (hint) value.hint = hint;
  const messages = [
    { version: "1.0", createSurface: { surfaceId: id, catalogId: "@a2ui/basic" } },
    { version: "1.0", updateComponents: { surfaceId: id, components } },
    { version: "1.0", updateDataModel: { surfaceId: id, path: "/", value } },
  ];
  return { id, messages };
}

/** Load the official modules once; null in environments without Dynamic import support. */
export async function loadOfficialA2ui(): Promise<OfficialModules | null> {
  try {
    const [reactMod, coreMod, catalogMod] = await Promise.all([
      import("@a2ui/react"),
      import("@a2ui/web_core"),
      import("@a2ui/web_core/catalogs/basic/v1"),
    ]);
    if (!reactMod.A2uiSurface || !coreMod.MessageProcessor || !catalogMod.basicCatalog) return null;
    return {
      A2uiSurface: reactMod.A2uiSurface as OfficialModules["A2uiSurface"],
      MessageProcessor: coreMod.MessageProcessor as unknown as OfficialModules["MessageProcessor"],
      basicCatalog: catalogMod.basicCatalog as OfficialModules["basicCatalog"],
    };
  } catch {
    return null;
  }
}

/** Build the MessageProcessor for one lesson and return its single surface. */
export function buildOfficialSurface(
  mods: OfficialModules,
  lesson: A2uiLesson,
  reply?: string,
  surfaceId?: string,
): unknown | null {
  try {
    const processor = new mods.MessageProcessor([mods.basicCatalog]);
    const { id, messages } = lessonMessages(lesson, reply, surfaceId);
    const withCatalog = messages.map((m) =>
      "createSurface" in m ? { ...m, createSurface: { ...m.createSurface, catalogId: mods.basicCatalog.id } } : m,
    );
    processor.processMessages(withCatalog);
    const surface = processor.model.surfacesMap.get(id);
    return surface ?? null;
  } catch {
    return null;
  }
}

class OfficialErrorBoundary extends React.Component<
  { onError?: () => void; children?: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  componentDidCatch(): void {
    this.props.onError?.();
  }
  render(): React.ReactNode {
    if (this.state.failed) return this.props.children ?? null;
    return this.props.children ?? null;
  }
}

/**
 * The official v1.0 basic catalog renders only a Column of Text rows: it
 * cannot express radios, a math block, a hint or a status pill. Use it for
 * explanation-only lessons; structured lessons render through the accessible
 * `A2uiLessonView` fallback so no section is reduced to a bare sentence.
 */
export function officialSurfaceEligible(lesson: A2uiLesson): boolean {
  if (lesson.order.length === 0) return true;
  return lesson.order.every((key: string) => lesson.components[key]?.kind === "explanation");
}

export function A2uiLessonSurface({
  lesson,
  reply,
  fallback = <A2uiLessonView lesson={lesson} reply={reply} live={false} />,
}: {
  lesson: A2uiLesson;
  reply?: string;
  fallback?: React.ReactNode;
}) {
  const official = officialSurfaceEligible(lesson);
  const [mods, setMods] = React.useState<OfficialModules | null>(null);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    if (!official) return;
    let alive = true;
    void loadOfficialA2ui().then((loaded) => {
      if (alive) setMods(loaded);
    });
    return () => {
      alive = false;
    };
  }, [official]);
  const surface = React.useMemo(
    () => (official && mods && !failed ? buildOfficialSurface(mods, lesson, reply) : null),
    [official, mods, failed, lesson, reply],
  );
  if (!official || !mods || failed || !surface) return <>{fallback}</>;
  const Surface = mods.A2uiSurface;
  return (
    <div data-a2ui-surface="official">
      <OfficialErrorBoundary onError={() => setFailed(true)}>
        <Surface surface={surface} />
      </OfficialErrorBoundary>
    </div>
  );
}
