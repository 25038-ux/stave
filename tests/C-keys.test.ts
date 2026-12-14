import { describe, expect, it } from "vitest";
import { shortcutForEvent, shouldHandleShortcut, isTextEntryTarget } from "../src/ui/keys";

function key(overrides: Partial<KeyboardEvent> & { key: string }): KeyboardEvent {
  return {
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    target: null,
    ...overrides,
  } as KeyboardEvent;
}

describe("C keyboard routing", () => {
  it("keeps named single-key shortcuts out of text inputs", () => {
    const input = { tagName: "INPUT", isContentEditable: false } as unknown as EventTarget;
    expect(isTextEntryTarget(input)).toBe(true);
    expect(shouldHandleShortcut(key({ key: "s", target: input }))).toBe(false);
    expect(shortcutForEvent(key({ key: "s", target: input }))).toBeNull();
  });

  it("allows Escape out of a text field but not structural navigation", () => {
    const input = { tagName: "TEXTAREA", isContentEditable: false } as unknown as EventTarget;
    expect(shouldHandleShortcut(key({ key: "Escape", target: input }))).toBe(true);
    expect(shortcutForEvent(key({ key: "Escape", target: input }))).toBe("escape");
    expect(shouldHandleShortcut(key({ key: "ArrowLeft", target: input }))).toBe(false);
  });

  it("routes structural, speech, sonification and help commands", () => {
    expect(shortcutForEvent(key({ key: "ArrowLeft" }))).toBe("left");
    expect(shortcutForEvent(key({ key: "ArrowRight" }))).toBe("right");
    expect(shortcutForEvent(key({ key: "ArrowUp" }))).toBe("up");
    expect(shortcutForEvent(key({ key: "ArrowDown" }))).toBe("down");
    expect(shortcutForEvent(key({ key: "Enter" }))).toBe("enter");
    expect(shortcutForEvent(key({ key: "Tab" }))).toBe("tab");
    expect(shortcutForEvent(key({ key: "Tab", shiftKey: true }))).toBe("shiftTab");
    expect(shortcutForEvent(key({ key: "s" }))).toBe("speak-coordinates");
    expect(shortcutForEvent(key({ key: "p" }))).toBe("play-graph");
    expect(shortcutForEvent(key({ key: "Escape" }))).toBe("escape");
    expect(shortcutForEvent(key({ key: "?" }))).toBe("help");
  });

  it("does not steal browser and operating-system chords", () => {
    expect(shouldHandleShortcut(key({ key: "s", ctrlKey: true }))).toBe(false);
    expect(shouldHandleShortcut(key({ key: "p", metaKey: true }))).toBe(false);
    expect(shortcutForEvent(key({ key: "ArrowLeft", altKey: true }))).toBeNull();
  });

  it("leaves unrelated typing alone", () => {
    // Pass 206 gave q a meaning (find x at a height), so the "unrelated typing"
    // proof now uses keys no shortcut claims and checks the text-entry rule that
    // keeps q typeable while the reader is writing.
    expect(shortcutForEvent(key({ key: "F5" }))).toBeNull();
    expect(shortcutForEvent(key({ key: "End" }))).toBeNull();
    const input = { tagName: "INPUT", isContentEditable: false } as unknown as EventTarget;
    expect(shortcutForEvent(key({ key: "q", target: input }))).toBeNull();
  });
});
