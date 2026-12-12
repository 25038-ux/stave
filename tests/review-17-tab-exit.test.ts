/**
 * Review-17: Tab must not trap keyboard focus inside the equation surface.
 *
 * Evidence that motivated this guard: in the built `dist/` (headless Chromium,
 * Playwright 1.56) 25 consecutive `Tab` presses from the skip link stayed on
 * `div#expression`. Every keydown on that surface was `preventDefault()`ed and
 * mapped to node walking, so once a keyboard user focused the editor there was
 * no keyboard-only way to leave it (WCAG 2.1.2 No Keyboard Trap). axe-core
 * cannot detect this: the element is focusable, named and has a valid role.
 *
 * The fix keeps the documented in-surface Tab walk and hands the key back to
 * the browser at the traversal edges. These tests pin the pure boundary rule
 * and the real demo-tree edges; the boot-level behaviour is asserted in
 * `tests/review-8-interactions.test.ts` ("review-17 Tab leaves the surface").
 */
import { describe, expect, it } from "vitest";
import { buildQuadratic } from "../src/core/tree";
import { traversalOrder } from "../src/core/cursor";
import { expressionExit, shortcutForEvent } from "../src/ui/keys";
import type { Shortcut } from "../src/ui/keys";

describe("review-17: expressionExit boundary rule", () => {
  it("lets Tab leave forward only at the last node", () => {
    expect(expressionExit("tab", false, true)).toBe("forward");
    expect(expressionExit("tab", true, false)).toBeNull();
    expect(expressionExit("tab", false, false)).toBeNull();
  });

  it("lets Shift+Tab leave backward only at the first node", () => {
    expect(expressionExit("shiftTab", true, false)).toBe("backward");
    expect(expressionExit("shiftTab", false, true)).toBeNull();
    expect(expressionExit("shiftTab", false, false)).toBeNull();
  });

  it("never exits for structural keys or the opposite direction", () => {
    const others: Shortcut[] = [
      "left", "right", "up", "down", "enter", "escape", "next-operand",
      "previous-operand", "next-named-point", "previous-named-point",
      "speak-coordinates", "play-graph", "repeat-announcement",
      "toggle-mirror", "coordinate-table", "help",
    ];
    for (const shortcut of others) {
      expect(expressionExit(shortcut, true, true)).toBeNull();
    }
    expect(expressionExit(null, true, true)).toBeNull();
  });

  it("maps the physical keys that reach this rule", () => {
    const key = (key: string, shiftKey = false) => ({ key, shiftKey }) as never;
    expect(expressionExit(shortcutForEvent(key("Tab")), false, true)).toBe("forward");
    expect(expressionExit(shortcutForEvent(key("Tab", true)), true, false)).toBe("backward");
  });
});

describe("review-17: the quadratic demo has real, non-degenerate edges", () => {
  const tree = buildQuadratic();
  const order = traversalOrder(tree);

  it("has 13 nodes so first and last are different nodes", () => {
    expect(order).toHaveLength(13);
    expect(order[0]).toBe("quad");
    expect(order[order.length - 1]).toBe("zero");
  });

  it("exits only at those two positions and walks everywhere else", () => {
    const exits = order.map((_, index) =>
      expressionExit("tab", index <= 0, index === order.length - 1),
    );
    // Exactly one forward exit, at the final index; nothing else is released.
    expect(exits.filter((value) => value === "forward")).toHaveLength(1);
    expect(exits[order.length - 1]).toBe("forward");
    expect(exits.slice(0, -1).every((value) => value === null)).toBe(true);

    const backwards = order.map((_, index) =>
      expressionExit("shiftTab", index <= 0, index === order.length - 1),
    );
    expect(backwards.filter((value) => value === "backward")).toHaveLength(1);
    expect(backwards[0]).toBe("backward");
    expect(backwards.slice(1).every((value) => value === null)).toBe(true);
  });
});
