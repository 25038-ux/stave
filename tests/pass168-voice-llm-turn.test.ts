/**
 * PASS 168 (marker: voice-llm-turn) - deterministic contract for the spoken
 * tutor turn.
 *
 * Reported defect: every spoken sentence went to the offline teaching loop
 * (`lesson.handle`), whose topic bank only knows a handful of topics. Any
 * free-form question therefore answered "Name a topic in Math, Chemistry, or
 * Physics to begin." and never reached the LLM. The voice reply also only
 * updated the status line, leaving the visual stage and mirror stale.
 *
 * The orb's `voiceLoop.configure` call is the only place that owns a spoken
 * turn, so this test pins its two callbacks:
 * - `onIntent` sends free-form speech to the shared `tutorBrain` (the same
 *   instance as the typed tutor panel) and reserves `lesson.handle` for
 *   explicit lesson controls while a lesson is active;
 * - `onReply` updates status, visual stage, A2UI lesson surface and mirror
 *   without speaking a second time.
 */
// @ts-expect-error node built-in is available at test time but untyped in this project
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

function between(startMarker: string, endMarker: string): string {
  const start = main.indexOf(startMarker);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = main.indexOf(endMarker, start + startMarker.length);
  expect(end).toBeGreaterThan(start);
  return main.slice(start, end);
}

const onIntent = between("onIntent: async (text) => {", "onReply: (text) => {");
const onReply = between("onReply: (text) => {", "// Server voice:");

describe("pass168 voice-llm-turn: spoken questions reach the LLM, replies stay single-channel", () => {
  it("shares one tutorBrain instance between the typed panel and the voice loop", () => {
    expect(main).toContain("const tutorBrain = createTutorBrain({ router: modelRouter });");
    expect(main).toContain("const tutorContext = () => ({");
    expect(main).toMatch(/bindTutorPanel\(\{\s*brain: tutorBrain,\s*context: tutorContext,\s*speak:/);
  });

  it("routes free-form voice turns to tutorBrain.ask, not the lesson bank", () => {
    expect(onIntent).toContain('const answer = await tutorBrain.ask("question", text, tutorContext());');
    expect(onIntent).toContain("return answer.say;");
    expect(onIntent.match(/lesson\.handle\(/g)?.length ?? 0).toBe(1);
    expect(onIntent).toMatch(
      /if \(lesson\.phase !== "idle" && lessonCommand\) \{\s*const reply = await lesson\.handle\(text\);\s*return reply\.say;\s*\}\s*const answer = await tutorBrain\.ask\("question", text, tutorContext\(\)\);/,
    );
  });

  it("still lets explicit lesson controls steer an active lesson", () => {
    expect(onIntent).toMatch(
      /const lessonCommand = \/\^\(\?:\(\?:can i \(\?:have\|get\)\|give me\|ask me\|show me\)\\s\+\)\?\(\?:a\\s\+\)\?\(\?:hint\|quiz\|quiz me\|test me\|worked example\|example\|worked problem\|another example\|one more example\|next question\|next one\|next practice\|repeat\(\?: that\| it\| the question\| the lesson\)\?\|say \(\?:that\|it\) again\|slower\|slow down\|go slower\|more slowly\|got it\|i got it\|i understand\|clear\(\?: the\)\? lesson\|clear this\|clear it\|move on\)\$\/\.test\(lower\);/,
    );
    expect(onIntent).toContain("lesson.phase !== \"idle\" && lessonCommand");
    expect(onIntent).toContain("next question");
  });

  it("mirrors a spoken reply to status, visual stage, A2UI surface and mirror once", () => {
    expect(onReply).toContain("const spoken = plainText(speakMathSync(text));");
    expect(onReply).toContain("status.textContent = spoken;");
    expect(onReply).toContain("showVisualFor(spoken);");
    // Voice turns own the single live region and TTS, so the surface is silent
    // and the structured card emitted by the teaching loop is forwarded once.
    expect(onReply).toContain("silent: true");
    expect(main).toContain("voiceCard = line.card && line.card.length > 0 ? { line: spoken, components: line.card } : null;");
    expect(onReply).toContain("const card = voiceCard && voiceCard.line === spoken ? voiceCard.components : undefined;");
    expect(onReply).toContain("...(card ? { components: card } : {})");
    expect(onReply).toContain("voiceCard = null;");
    expect(onReply).toContain("state = { ...state, speechLine: spoken };");
    expect(onReply).toContain("publishMirror();");
    expect(onReply).not.toMatch(/announceVisible\(|voiceLoop\.speak\(|speechSynthesis/);
  });
});
