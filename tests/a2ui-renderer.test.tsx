// Pass 31 (marker: a2ui-renderer) — the declarative tutor surface.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import {
  A2uiLesson,
  A2uiLessonSchema,
  A2UI_RENDERER,
  lessonSlice,
  parseLesson,
  replyLine,
  restStageText,
} from "../src/ui/a2ui-renderer";

const base = { id: "unit", title: "Fraction basics" } as const;

describe("a2ui-renderer schema (zod accept/reject)", () => {
  it("exposes the completion marker", () => {
    expect(A2UI_RENDERER).toBe("a2ui-renderer");
  });

  it("accepts a full lesson with every component kind", () => {
    const doc = {
      ...base,
      components: {
        intro: { kind: "explanation", text: "A fraction names equal parts." },
        ladder: { kind: "step", steps: ["Halve the whole", "Name each half"] },
        expr: { kind: "math", expression: "1/2 + 1/2 = 1", alternative: "one half plus one half is one" },
        check: {
          kind: "quiz",
          prompt: "What is 1/2 + 1/2?",
          options: [
            { id: "a", label: "1", correct: true },
            { id: "b", label: "1/4", correct: false },
          ],
          feedbackCorrect: "Yes — one whole.",
          feedbackIncorrect: "Not quite — count the halves.",
        },
        nudge: { kind: "hint", text: "Two halves make a whole." },
        pic: { kind: "visual", caption: "A pie cut in two", alternative: "a circle split into two equal halves" },
        now: { kind: "status", text: "Step 2 of 3" },
      },
      order: ["intro", "ladder", "expr", "check", "nudge", "pic", "now"],
    };
    const parsed = A2uiLessonSchema.safeParse(doc);
    expect(parsed.success).toBe(true);
    const lesson = parseLesson(doc);
    expect(lesson.order.length).toBe(7);
  });

  it("rejects a quiz with fewer than two options, no correct option, or duplicate ids", () => {
    const noOptions = A2uiLessonSchema.safeParse({
      ...base,
      components: { q: { kind: "quiz", prompt: "?", options: [] } },
      order: ["q"],
    });
    expect(noOptions.success).toBe(false);

    const noCorrect = A2uiLessonSchema.safeParse({
      ...base,
      components: {
        q: {
          kind: "quiz",
          prompt: "?",
          options: [
            { id: "a", label: "1", correct: false },
            { id: "b", label: "2", correct: false },
          ],
        },
      },
      order: ["q"],
    });
    expect(noCorrect.success).toBe(false);

    const duplicate = A2uiLessonSchema.safeParse({
      ...base,
      components: {
        q: {
          kind: "quiz",
          prompt: "?",
          options: [
            { id: "a", label: "1", correct: true },
            { id: "a", label: "2", correct: false },
          ],
        },
      },
      order: ["q"],
    });
    expect(duplicate.success).toBe(false);
  });

  it("rejects an unknown component kind and an empty order", () => {
    expect(
      A2uiLessonSchema.safeParse({
        ...base,
        components: { x: { kind: "video", text: "?" } },
        order: ["x"],
      }).success,
    ).toBe(false);
    expect(A2uiLessonSchema.safeParse({ ...base, components: {}, order: [] }).success).toBe(false);
  });

  it("rejects a math component with no spoken text alternative", () => {
    expect(
      A2uiLessonSchema.safeParse({
        ...base,
        components: { m: { kind: "math", expression: "x^2 = 9" } },
        order: ["m"],
      }).success,
    ).toBe(false);
  });

  it("rejects a visual with no text alternative and a doc missing the id", () => {
    expect(
      A2uiLessonSchema.safeParse({
        ...base,
        components: { v: { kind: "visual" } },
        order: ["v"],
      }).success,
    ).toBe(false);
    expect(
      A2uiLessonSchema.safeParse({ title: "t", components: {}, order: ["a"] }).success,
    ).toBe(false);
  });
});

describe("a2ui-renderer React output (renderToStaticMarkup per component)", () => {
  const render = (components: Record<string, unknown>, order: string[]) =>
    renderToStaticMarkup(
      React.createElement(A2uiLesson, { lesson: { ...base, components, order } as never }),
    );

  it("explanation renders a heading and paragraph, step renders an ordered list", () => {
    const html = render(
      {
        intro: { kind: "explanation", text: "A fraction names equal parts." },
        ladder: { kind: "step", steps: ["Halve the whole", "Name each half"] },
      },
      ["intro", "ladder"],
    );
    expect(html).toContain("<h3");
    expect(html).toContain("A fraction names equal parts.");
    expect(html).toContain("<ol");
    expect(html).toContain("<li");
    expect(html).toContain("Halve the whole");
  });

  it("math renders the expression with a visible spoken alternative", () => {
    const html = render(
      {
        expr: {
          kind: "math",
          expression: "1/2 + 1/2 = 1",
          alternative: "one half plus one half is one",
        },
      },
      ["expr"],
    );
    expect(html).toContain("1/2 + 1/2 = 1");
    expect(html).toContain("one half plus one half is one");
    expect(html).toMatch(/aria-label="one half plus one half is one"/);
  });

  it("visual renders a figure with an image role and text alternative", () => {
    const html = render(
      {
        pic: { kind: "visual", caption: "A pie cut in two", alternative: "a circle split in two" },
      },
      ["pic"],
    );
    expect(html).toContain("role=\"img\"");
    expect(html).toContain("aria-label=\"a circle split in two\"");
  });

  it("hint and status render live-safe text without competing live regions", () => {
    const html = render(
      {
        nudge: { kind: "hint", text: "Two halves make a whole." },
        now: { kind: "status", text: "Step 2 of 3" },
      },
      ["nudge", "now"],
    );
    expect(html).toContain("Two halves make a whole.");
    expect(html).toContain("Step 2 of 3");
    expect(html).toContain("aria-live=\"off\"");
  });

  it("quiz renders a native-radio radiogroup of keyboard-operable options", () => {
    const html = render(
      {
        check: {
          kind: "quiz",
          prompt: "What is 1/2 + 1/2?",
          options: [
            { id: "a", label: "1", correct: true },
            { id: "b", label: "1/4", correct: false },
          ],
        },
      },
      ["check"],
    );
    expect(html).toMatch(/role="radiogroup"/);
    expect(html).toContain("What is 1/2 + 1/2?");
    expect(html.match(/type="radio"/g)?.length).toBe(2);
    // native radios are keyboard-operable: no tabindex hacks needed
    expect(html).toContain("aria-checked");
  });

  it("renders the aria-live polite spoken-line region for the current reply", () => {
    const html = renderToStaticMarkup(
      React.createElement(A2uiLesson, {
        lesson: {
          ...base,
          components: { intro: { kind: "explanation", text: "A fraction names equal parts." } },
          order: ["intro"],
        } as never,
        reply: "A fraction names equal parts.",
      }),
    );
    expect(html).toMatch(/aria-live="polite"/);
    expect(html).toContain("A fraction names equal parts.");
  });
});

describe("a2ui-renderer presenter bridge", () => {
  class FakeEl {
    textContent = "";
    attrs: Record<string, string> = {};
    setAttribute(k: string, v: string) {
      this.attrs[k] = v;
    }
  }

  it("emits each new reply once to the live region and the visible presenter", () => {
    const announcer = new FakeEl();
    const visible = new FakeEl();
    const presented: string[] = [];
    const first = lessonSlice({
      id: "u",
      title: "Fractions",
      components: { intro: { kind: "explanation", text: "A fraction names equal parts." } },
      order: ["intro"],
    });
    expect(replyLine(first)).toBe("A fraction names equal parts.");

    const store = { last: "" as string | null };
    const emit = (reply: string) => {
      if (store.last === reply) return;
      store.last = reply;
      presentLessonReply(reply, { announcer, visible, present: (t) => presented.push(t) });
    };
    emit("A fraction names equal parts.");
    emit("A fraction names equal parts.");
    emit("Two halves make a whole.");
    expect(announcer.textContent).toBe("Two halves make a whole.");
    expect(visible.textContent).toBe("Two halves make a whole.");
    expect(presented).toEqual(["A fraction names equal parts.", "Two halves make a whole."]);
  });
});

describe("a2ui-renderer resting stage contract", () => {
  it("keeps the cold-start spoken line unchanged", () => {
    expect(restStageText()).toBe("Your turn.");
  });
});

import { presentLessonReply } from "../src/ui/a2ui-renderer";
