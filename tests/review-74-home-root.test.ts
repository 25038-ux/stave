import { describe, expect, it } from "vitest";
import { isTextEntryTarget, shortcutForEvent } from "../src/ui/keys";
import { helpRows } from "../src/ui/describe";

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

const slider = {
  tagName: "INPUT",
  type: "range",
  isContentEditable: false,
} as unknown as EventTarget;
const input = { tagName: "INPUT", type: "text", isContentEditable: false } as unknown as EventTarget;

describe("review 74: Home returns to the whole equation", () => {
  it("binds an unmodified Home to go-to-root", () => {
    expect(shortcutForEvent(key({ key: "Home" }))).toBe("go-to-root");
  });

  it("keeps browser and OS chords for Home", () => {
    expect(shortcutForEvent(key({ key: "Home", ctrlKey: true }))).toBeNull();
    expect(shortcutForEvent(key({ key: "Home", metaKey: true }))).toBeNull();
    expect(shortcutForEvent(key({ key: "Home", altKey: true }))).toBeNull();
  });

  it("leaves Home alone in text entry and on the scrub slider", () => {
    expect(isTextEntryTarget(input)).toBe(true);
    expect(shortcutForEvent(key({ key: "Home", target: input }))).toBeNull();
    expect(shortcutForEvent(key({ key: "Home", target: slider }))).toBeNull();
  });

  it("documents the new key in the help table so help and handler cannot drift", () => {
    const row = helpRows().find((entry) => entry.keys === "Home");
    expect(row).toBeDefined();
    expect(row?.action.toLowerCase()).toContain("whole equation");
  });
});
