import { describe, expect, it } from "vitest";
import source from "../src/ui/lesson-bank.ts?raw";
import {
  answerMatches,
  lessonBank,
  matchTopic,
  pickLesson,
  type Lesson,
  type LessonQuestion,
} from "../src/ui/lesson-bank";

function verifyQuestion(question: LessonQuestion): void {
  expect(question.prompt.trim().length).toBeGreaterThan(0);
  expect(question.answer.trim().length).toBeGreaterThan(0);
  expect(question.hint.trim().length).toBeGreaterThan(0);
  expect(answerMatches(question.matcher, question.answer)).toBe(true);
  const wrong = question.matcher.kind === "number"
    ? `${question.matcher.value + 1000}${question.matcher.unit ? ` ${question.matcher.unit}` : ""}`
    : `incorrect ${question.matcher.value}`;
  expect(answerMatches(question.matcher, wrong)).toBe(false);
}

describe("lesson-bank", () => {
  it("has verified short spoken scripts, diagnostic, practice, and examples for every required topic", () => {
    expect(lessonBank).toHaveLength(17);
    for (const lesson of lessonBank) {
      expect(lesson.verified, lesson.id).toBe(true);
      expect(lesson.script.length).toBeGreaterThanOrEqual(3);
      expect(lesson.script.every((sentence) => sentence.split(/\s+/).length <= 20)).toBe(true);
      verifyQuestion(lesson.diagnostic);
      lesson.practice.forEach(verifyQuestion);
      expect(lesson.workedExample.trim()).not.toBe("");
    }
  });

  it("checks numeric answers with units and normalized text without accepting wrong answers", () => {
    expect(answerMatches({ kind: "number", value: 1.5, unit: "m/s", tolerance: 0.01 }, "1.501 m/s")).toBe(true);
    expect(answerMatches({ kind: "number", value: 1.5, unit: "m/s" }, "1.5 km/s")).toBe(false);
    expect(answerMatches({ kind: "text", value: "Chemical Formulas" }, "chemical   formulas")).toBe(true);
    expect(answerMatches({ kind: "text", value: "yes" }, "no")).toBe(false);
  });

  it("maps phrases to their named lessons and returns null for unknown or blank topics", () => {
    expect(matchTopic("help me with fractions")?.id).toBe("fractions");
    expect(matchTopic("balance methane combustion")?.id).toBe("balancing-equations");
    expect(matchTopic("how do circuits work")?.id).toBe("circuits");
    expect(pickLesson("quadratic" )?.id).toBe("algebra");
    expect(matchTopic("teach me something" )).toBeNull();
    expect(pickLesson("   ")).toBeNull();
  });

  it("contains no selected or default lesson and retains the source marker", () => {
    expect(source).toContain("lesson-bank");
    expect(lessonBank.every((lesson) => lesson.id !== "default")).toBe(true);
    expect(lessonBank.length).toBeGreaterThan(0); // inert catalog; callers still must name a topic
    expect(pickLesson("")).toBeNull();
  });

  it("includes the checked reaction, mole, motion, force, energy, wave, and circuit facts", () => {
    const chemistry = lessonBank.find((lesson: Lesson) => lesson.id === "chemical-reactions")!;
    const balancing = lessonBank.find((lesson: Lesson) => lesson.id === "balancing-equations")!;
    const algebra = lessonBank.find((lesson: Lesson) => lesson.id === "algebra")!;
    expect(chemistry.workedExample).toContain("2H₂ + O₂ → 2H₂O");
    expect(balancing.workedExample).toContain("CH₄ + 2O₂ → CO₂ + 2H₂O");
    expect(algebra.workedExample).toContain("roots are -3 and -1");
    expect(algebra.workedExample).toContain("vertex is (-2, -1)");
    expect(lessonBank.find((lesson: Lesson) => lesson.id === "kinematics")?.workedExample).toContain("21 metres");
    expect(lessonBank.find((lesson: Lesson) => lesson.id === "forces")?.workedExample).toContain("15 newtons");
    expect(lessonBank.find((lesson: Lesson) => lesson.id === "energy")?.workedExample).toContain("9 joules");
    expect(lessonBank.find((lesson: Lesson) => lesson.id === "waves")?.workedExample).toContain("12 metres per second");
    expect(lessonBank.find((lesson: Lesson) => lesson.id === "circuits")?.workedExample).toContain("5 ohms");
  });

  it("states the checked molecular geometry facts", () => {
    const chemistry = lessonBank.find((lesson: Lesson) => lesson.id === "chemical-reactions")!;
    expect(chemistry.script.join(" ")).toContain("H₂O");
    expect(source).toContain("104.5");
    expect(source).toContain("107");
  });
});
