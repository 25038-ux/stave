import { describe, expect, it } from "vitest";
import { createDisabledFocusRescue, createFocusReturn } from "../src/ui/focus-return";
import type { FocusTarget } from "../src/ui/focus-return";

/**
 * Pass 100 (keyboard and focus audit): a control that disables itself must not
 * drop focus on the floor.
 *
 * Measured in headless Chromium 1259 against `dist/`: one edit, then focus
 * `#undo-button` with Tab, press Enter. The history empties, render() sets
 * `undoButton.disabled = true`, and `document.activeElement` becomes BODY —
 * class `Undo (1)` became `Undo` and the focus ring disappeared. The next Tab
 * restarted at the skip link, 56 stops from the equation surface. Redo behaved
 * identically when the future emptied.
 *
 * The DOM rule is in main.ts (capture before the flags flip, settle after); the
 * decision is here so it can be tested without a browser.
 */

type Fake = FocusTarget & { calls: number; options: Array<{ preventScroll?: boolean } | undefined> };

function fake(properties: { disabled?: boolean; isConnected?: boolean } = {}): Fake {
  const target: Fake = {
    calls: 0,
    options: [],
    ...properties,
    focus(options) {
      target.calls += 1;
      target.options.push(options);
    },
  };
  return target;
}

/** Stands in for document.activeElement, which reads null once focus hits body. */
function harness(initial: FocusTarget | null, fallback: FocusTarget) {
  let active = initial;
  return {
    setActive(next: FocusTarget | null) {
      active = next;
    },
    rescue: createDisabledFocusRescue({ active: () => active, fallback }),
  };
}

describe("focus rescue when a control disables itself (F900-3)", () => {
  it("returns focus to the equation when the pressed button turns itself off", () => {
    const undo = fake({ disabled: false });
    const expression = fake();
    const { rescue, setActive } = harness(undo, expression);
    rescue.capture();
    // The click handler disables the button; Chromium then blurs it to body,
    // which the adapter reports as "nothing owns focus".
    undo.disabled = true;
    setActive(null);
    expect(rescue.settle()).toBe(expression);
    expect(expression.calls).toBe(1);
    // preventScroll: the surface is already on screen; moving the page would
    // hide the equation the reader just edited.
    expect(expression.options[0]).toEqual({ preventScroll: true });
  });

  it("rescues while the browser's blur of the disabled control is still pending", () => {
    // Observed in Chromium 1259: setting `disabled` blurs the button later in
    // the task, so right after the flag flips activeElement is still the button.
    const undo = fake({ disabled: false });
    const expression = fake();
    const { rescue } = harness(undo, expression);
    rescue.capture();
    undo.disabled = true;
    expect(rescue.settle()).toBe(expression);
    expect(expression.calls).toBe(1);
  });

  it("does not move focus when the control is still enabled", () => {
    const redo = fake({ disabled: false });
    const expression = fake();
    const { rescue, setActive } = harness(redo, expression);
    rescue.capture();
    setActive(null);
    expect(rescue.settle()).toBeNull();
    expect(expression.calls).toBe(0);
  });

  it("never steals focus the reader already moved elsewhere", () => {
    const undo = fake({ disabled: false });
    const expression = fake();
    const helpButton = fake();
    const { rescue, setActive } = harness(undo, expression);
    rescue.capture();
    undo.disabled = true;
    setActive(helpButton);
    expect(rescue.settle()).toBeNull();
    expect(expression.calls).toBe(0);
    expect(helpButton.calls).toBe(0);
  });

  it("rescues a control that was removed from the document", () => {
    const remove = fake({ disabled: false, isConnected: false });
    const expression = fake();
    const { rescue, setActive } = harness(remove, expression);
    rescue.capture();
    setActive(null);
    expect(rescue.settle()).toBe(expression);
  });

  it("does nothing when no control owned focus at capture time", () => {
    const expression = fake();
    const { rescue } = harness(null, expression);
    rescue.capture();
    expect(rescue.settle()).toBeNull();
    expect(expression.calls).toBe(0);
  });

  it("settles once per capture, so a later render cannot re-move focus", () => {
    const undo = fake({ disabled: false });
    const expression = fake();
    const { rescue, setActive } = harness(undo, expression);
    rescue.capture();
    undo.disabled = true;
    setActive(null);
    expect(rescue.settle()).toBe(expression);
    expect(rescue.settle()).toBeNull();
    expect(expression.calls).toBe(1);
  });

  it("shares the focus target shape with the help dialog's return path", () => {
    // Both policies act on the same FocusTarget, so one control can be handed
    // between them without an adapter.
    const undo = fake({ disabled: false });
    const help = createFocusReturn();
    help.remember(undo);
    expect(help.restore(null)).toBe(undo);
    expect(undo.calls).toBe(1);
    expect(undo.disabled).toBe(false);
  });
});
