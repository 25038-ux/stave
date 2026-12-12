import { describe, expect, it } from "vitest";
import { createFocusReturn } from "../src/ui/focus-return";
import type { FocusTarget } from "../src/ui/focus-return";

/**
 * Pass 14 (feature discovery): closing keyboard help must not strand focus.
 *
 * Measured baseline in headless Chromium 1259 against `dist/`: focus `#expression`,
 * press `?`, press `Escape` → `document.activeElement` is `#help-open` in the
 * page footer, not the editor. Pressing `ArrowDown` afterwards moved the
 * equation cursor while focus stayed on the footer button, so the visible focus
 * ring and the structural cursor disagreed. `helpFocus` now remembers the
 * invoking control and restores it on every close path.
 */

function target(connected = true): FocusTarget & { calls: number; options: unknown[] } {
  const fake = {
    calls: 0,
    options: [] as unknown[],
    isConnected: connected,
    focus(options?: { preventScroll?: boolean }): void {
      fake.calls += 1;
      fake.options.push(options);
    },
  };
  return fake;
}

describe("help focus return (F900-3)", () => {
  it("returns focus to the control that opened help", () => {
    const controller = createFocusReturn();
    const expression = target();
    const footer = target();
    controller.remember(expression);
    expect(controller.pending()).toBe(true);
    expect(controller.restore(footer)).toBe(expression);
    expect(expression.calls).toBe(1);
    expect(footer.calls).toBe(0);
    expect(controller.pending()).toBe(false);
  });

  it("does not scroll the page when handing focus back", () => {
    const controller = createFocusReturn();
    const expression = target();
    controller.remember(expression);
    controller.restore(null);
    expect(expression.options).toEqual([{ preventScroll: true }]);
  });

  it("keeps the first origin while the dialog is already open", () => {
    const controller = createFocusReturn();
    const expression = target();
    const closeButton = target();
    controller.remember(expression);
    // A second `?` while the dialog is open must not rewrite the origin.
    controller.remember(closeButton);
    expect(controller.restore()).toBe(expression);
    expect(closeButton.calls).toBe(0);
  });

  it("falls back to the equation when the origin was removed from the document", () => {
    const controller = createFocusReturn();
    const detached = target(false);
    const expression = target();
    controller.remember(detached);
    expect(controller.restore(expression)).toBe(expression);
    expect(detached.calls).toBe(0);
    expect(expression.calls).toBe(1);
  });

  it("falls back to the equation when help was opened with nothing focused", () => {
    const controller = createFocusReturn();
    const expression = target();
    controller.remember(null);
    expect(controller.restore(expression)).toBe(expression);
  });

  it("reports null instead of throwing when no target can take focus", () => {
    const controller = createFocusReturn();
    controller.remember({} as FocusTarget);
    expect(controller.restore(null)).toBeNull();
  });

  it("restores only once, so a stale close cannot yank focus later", () => {
    const controller = createFocusReturn();
    const expression = target();
    controller.remember(expression);
    controller.restore(null);
    // Second close with no new open: the remembered node is gone, fallback wins.
    const later = target();
    expect(controller.restore(later)).toBe(later);
    expect(expression.calls).toBe(1);
  });
});
