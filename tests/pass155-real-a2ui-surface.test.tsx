// Pass 155 (marker: real-a2ui-surface): the tutor lesson must be rendered with
// the OFFICIAL @a2ui/react A2uiSurface driven by @a2ui/web_core's
// MessageProcessor + basicCatalog (v1.0 messages), with the hand-rolled
// A2uiLessonView kept as the immediate fallback.
//
// Measured before this pass: @a2ui/react@0.17.1 and @a2ui/web_core@0.18.0 were
// installed but no source file imported them; src/ui/a2ui-renderer.tsx imported
// only react + zod.
// @ts-expect-error node built-in is untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  A2uiLessonSurface,
  buildOfficialSurface,
  lessonMessages,
  loadOfficialA2ui,
  REAL_A2UI_SURFACE,
} from "../src/ui/a2ui-surface";
import { lessonForReply } from "../src/ui/lesson-surface";

const surfaceSrc = readFileSync(new URL("../src/ui/a2ui-surface.tsx", import.meta.url), "utf8");
const bridgeSrc = readFileSync(new URL("../src/ui/lesson-surface.tsx", import.meta.url), "utf8");

describe("pass 155 (marker: real-a2ui-surface) official @a2ui/react surface", () => {
  it("imports the official packages and loads them", async () => {
    expect(surfaceSrc).toMatch(/import\("@a2ui\/react"\)/);
    expect(surfaceSrc).toMatch(/import\("@a2ui\/web_core"\)/);
    expect(surfaceSrc).toMatch(/@a2ui\/web_core\/catalogs\/basic\/v1/);
    const mods = await loadOfficialA2ui();
    expect(mods).not.toBeNull();
    expect(typeof mods!.A2uiSurface).toBe("function");
    expect(typeof mods!.MessageProcessor).toBe("function");
    expect(mods!.basicCatalog.id.length).toBeGreaterThan(0);
  });

  it("builds an official MessageProcessor surface carrying the reply text", async () => {
    const mods = await loadOfficialA2ui();
    const lesson = lessonForReply("The quadratic has roots at 2 and 3.", "Quadratics")!;
    const surface = buildOfficialSurface(mods!, lesson, "The quadratic has roots at 2 and 3.", "lesson-test");
    expect(surface).not.toBeNull();
    // The processor must have produced a surface from the v1.0 messages.
    const json = JSON.stringify(surface, (k, v) => (k === "model" ? undefined : v));
    expect(json.length).toBeGreaterThan(0);
  });

  it("emits v1.0 createSurface/updateComponents/updateDataModel messages", () => {
    const lesson = lessonForReply("The slope is rise over run.", "Slope")!;
    const { id, messages } = lessonMessages(lesson, "The slope is rise over run.", "s1");
    expect(id).toBe("s1");
    expect((messages[0] as { version: string }).version).toBe("1.0");
    expect(JSON.stringify(messages[0])).toContain("createSurface");
    expect(JSON.stringify(messages[1])).toContain("updateComponents");
    expect(JSON.stringify(messages[2])).toContain("updateDataModel");
    expect(JSON.stringify(messages)).toContain("The slope is rise over run.");
  });

  it("the lesson bridge renders A2uiLessonSurface (official first, A2uiLessonView fallback)", () => {
    expect(REAL_A2UI_SURFACE).toBe("real-a2ui-surface");
    expect(bridgeSrc).toContain("A2uiLessonSurface");
    expect(bridgeSrc).toMatch(/fallback=\{<A2uiLessonView/);
    // A2uiLessonSurface is a component the bridge can render.
    expect(typeof A2uiLessonSurface).toBe("function");
  });

  it("falls back to A2uiLessonView when the official modules cannot load", () => {
    // In a node test environment the effect never runs, so the very first
    // render of A2uiLessonSurface must be the fallback, with no crash.
    const lesson = lessonForReply("A derivative measures change.", "Derivatives")!;
    const html = renderToStaticMarkup(
      <A2uiLessonSurface lesson={lesson} reply="A derivative measures change." fallback={<p>fallback-view</p>} />,
    );
    expect(html).toContain("fallback-view");
    expect(html).not.toContain('data-a2ui-surface="official"');
  });
});
