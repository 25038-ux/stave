// marker: smoke-3 — regression: discovery of the typed-turn entry must not
// depend on the disclosure being opened twice; the tools disclosure reveals
// the panel when asked and keeps aria-expanded in sync.
import { describe, it, expect } from "vitest";
import { createToolsDisclosure } from "../src/ui/tools-disclosure";

describe("pass 83 release smoke (smoke-3)", () => {
  it("open() reveals the panel and toggling twice returns to closed", () => {
    const attrs: Record<string, string> = {};
    const details = { open: false };
    const toggle = { setAttribute: (k: string, v: string) => (attrs[k] = v), focus: () => {} };
    const panel = { hidden: true };
    const d = createToolsDisclosure({
      details: details as any,
      toggle: toggle as any,
      panel: panel as any,
    });
    expect(d.open()).toBe(true);
    expect(details.open).toBe(true);
    expect(panel.hidden).toBe(false);
    expect(attrs["aria-expanded"]).toBe("true");
    d.toggle();
    expect(panel.hidden).toBe(true);
    expect(attrs["aria-expanded"]).toBe("false");
  });
});
