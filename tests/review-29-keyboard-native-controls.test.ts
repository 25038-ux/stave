/**
 * Review-29: keyboard shortcuts must survive focus on non-text form controls,
 * and the help table's Space promise on the graph scrub must be real.
 *
 * Measured baseline before this guard (headless Chromium, built `dist/`):
 * - focus `#scrub`, press Space -> the page scrolled and no audio played,
 *   although `helpRows()` documents "Space (in graph controls): Play or stop
 *   the sweep".
 * - focus `#scrub` or `#haptics-toggle`, press S / G / W -> nothing happened,
 *   because every `INPUT` was treated as a text field and the router returned
 *   null before the shortcut table. Yet letters typed into a checkbox or a
 *   slider do nothing natively, so the documented keys were dead with no
 *   feedback while the whole page still listened for them on buttons.
 * - the slider must keep native arrow/Home/End stepping, and a text field,
 *   textarea, native select and contenteditable must keep swallowing letters.
 */
import { describe, expect, it } from "vitest";
import {
  isFormControlTarget,
  isSliderTarget,
  isTextEntryTarget,
  shortcutForEvent,
} from "../src/ui/keys";
import { helpRows } from "../src/ui/describe";
// The shipped wiring is read as text, the same way integration.test.ts does it.
import mainSource from "../src/main.ts?raw";

function stub(tagName: string, attributes: Record<string, string> = {}) {
  return {
    tagName,
    isContentEditable: false,
    getAttribute: (name: string) => attributes[name] ?? null,
  } as unknown as EventTarget;
}

const slider = () => stub("INPUT", { type: "range" });
const checkbox = () => stub("INPUT", { type: "checkbox" });
const textInput = () => stub("INPUT", { type: "text" });

function key(k: string, target: EventTarget | null, extra: Record<string, unknown> = {}) {
  return { key: k, target, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...extra };
}

describe("review-29: text entry means text, not every form control", () => {
  it("treats only text-like inputs as text entry", () => {
    expect(isTextEntryTarget(textInput())).toBe(true);
    expect(isTextEntryTarget(stub("INPUT", { type: "search" }))).toBe(true);
    expect(isTextEntryTarget(stub("INPUT", { type: "NUMBER" }))).toBe(true);
    // A bare INPUT with no type attribute (and no getAttribute) is text.
    expect(isTextEntryTarget({ tagName: "INPUT" } as unknown as EventTarget)).toBe(true);
    expect(isTextEntryTarget(stub("TEXTAREA"))).toBe(true);
    expect(isTextEntryTarget(stub("SELECT"))).toBe(true);
    expect(isTextEntryTarget(stub("DIV", { role: "textbox" }))).toBe(true);

    expect(isTextEntryTarget(slider())).toBe(false);
    expect(isTextEntryTarget(checkbox())).toBe(false);
    expect(isTextEntryTarget(stub("INPUT", { type: "radio" }))).toBe(false);
    expect(isTextEntryTarget(stub("INPUT", { type: "button" }))).toBe(false);
    expect(isTextEntryTarget(stub("INPUT", { type: "color" }))).toBe(false);
    expect(isTextEntryTarget(stub("INPUT", { type: "file" }))).toBe(false);
  });

  it("keeps text fields free of named shortcuts, Escape still leaves", () => {
    for (const target of [textInput(), stub("TEXTAREA"), stub("SELECT")]) {
      for (const k of ["s", "g", "p", "r", "w", "e", "u", "c", "m", "t", "?", "ArrowLeft", "Enter", "Tab"]) {
        expect(shortcutForEvent(key(k, target))).toBeNull();
      }
      expect(shortcutForEvent(key("Escape", target))).toBe("escape");
    }
  });

  it("lets the documented shortcuts work on a slider and a checkbox", () => {
    for (const target of [slider(), checkbox()]) {
      expect(shortcutForEvent(key("s", target))).toBe("speak-coordinates");
      expect(shortcutForEvent(key("G", target))).toBe("graph-summary");
      expect(shortcutForEvent(key("W", target))).toBe("read-equation");
      expect(shortcutForEvent(key("?", target))).toBe("help");
      expect(shortcutForEvent(key("u", target))).toBe("undo");
      expect(shortcutForEvent(key("c", target))).toBe("new-document");
      // Escape keeps its one meaning and is handled by the form-control guard.
      expect(shortcutForEvent(key("Escape", target))).toBe("escape");
      expect(isFormControlTarget(target)).toBe(true);
    }
  });

  it("never steals a slider's native stepping keys", () => {
    for (const k of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]) {
      expect(shortcutForEvent(key(k, slider()))).toBeNull();
    }
    // Outside the slider the cursor keys still route to the equation.
    expect(shortcutForEvent(key("ArrowRight", checkbox()))).toBe("right");
    expect(shortcutForEvent(key("ArrowDown", null))).toBe("down");
  });

  it("honours the help table's Space promise on the graph scrub", () => {
    const row = helpRows().find((entry) => entry.keys.startsWith("Space"));
    expect(row).toBeDefined();
    expect(row?.action.toLowerCase()).toContain("play or stop");
    expect(row?.action.toLowerCase()).toContain("scrub");
    expect(shortcutForEvent(key(" ", slider()))).toBe("toggle-graph-audio");
    // Space stays native elsewhere: checkbox toggling and page scrolling.
    expect(shortcutForEvent(key(" ", checkbox()))).toBeNull();
    expect(shortcutForEvent(key(" ", null))).toBeNull();
  });

  it("keeps browser chords and non-shortcut letters untouched on a slider", () => {
    expect(shortcutForEvent(key("s", slider(), { ctrlKey: true }))).toBeNull();
    expect(shortcutForEvent(key("ArrowLeft", slider(), { altKey: true }))).toBeNull();
    // Pass 206 bound q to the height field, so a slider press now jumps there
    // (a named jump, like T or J); the chords above must still pass through.
    expect(shortcutForEvent(key("q", slider()))).toBe("solve-height");
    expect(shortcutForEvent(key("End", slider()))).toBeNull();
    expect(isSliderTarget(slider())).toBe(true);
    expect(isSliderTarget(checkbox())).toBe(false);
    expect(isSliderTarget(null)).toBe(false);
  });
});

describe("review-29: the Space toggle is wired, not just routed", () => {
  const main = mainSource;

  it("plays or stops the sweep from the Space shortcut", () => {
    expect(main).toContain('case "toggle-graph-audio":');
    const branch = main.slice(main.indexOf('case "toggle-graph-audio":'));
    expect(branch).toContain("if (sweepPlaying) stopAudio();");
    expect(branch).toContain("else playSweep();");
    // The flag must be cleared wherever playback ends, or Space would stick on stop.
    expect(main).toContain("let sweepPlaying = false;");
    expect(main).toContain(".finally(() => {");
    // Review-36 moved the cancellation into cancelSweep() so a stopped sweep's
    // late promise callbacks cannot overwrite the stop: same cut, one guard.
    expect(main).toMatch(
      /function stopAudio\(\): void \{\s*cancelSweep\(\);[\s\S]{0,200}Playback stopped\./,
    );
  });

  it("only text entry is reduced to Escape; slider and checkbox fall through", () => {
    expect(main).toContain("isTextEntryTarget(event.target) ||");
    expect(main).toContain('(shortcut === "escape" && isFormControlTarget(event.target))');
  });
});
