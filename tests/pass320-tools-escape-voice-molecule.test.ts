import { describe, expect, it, vi } from "vitest";
import { parseVoiceInput } from "../src/ui/commands";
import { createToolsDisclosure } from "../src/ui/tools-disclosure";

function harness() {
  const insideButton = { id: "inside-button" };
  const textField = { tagName: "INPUT", type: "text", getAttribute: () => "text" };
  const panel = {
    id: "tools-panel",
    hidden: false,
    contains: (n: unknown) => n === insideButton || n === textField,
  };
  const details = {
    open: true,
    contains: (n: unknown) => n === insideButton || n === textField,
  };
  const toggle: Record<string, unknown> = {
    id: "tools-toggle",
    setAttribute: vi.fn(),
    focus: vi.fn(),
  };
  toggle.contains = (n: unknown) => n === toggle;
  const disclosure = createToolsDisclosure({ details, toggle, panel, activeElement: () => insideButton } as never);
  return { disclosure, details, toggle, insideButton, textField };
}

describe("pass 320 Tools Escape in a text field defers to return-to-equation", () => {
  it("does not close or steal focus for a text-entry target", () => {
    const h = harness();
    const handled = h.disclosure.handleEscape({ key: "Escape", target: h.textField, preventDefault: () => {}, stopPropagation: () => {} });
    expect(handled).toBe(false);
    expect(h.details.open).toBe(true);
    expect(h.toggle.focus).not.toHaveBeenCalled();
  });
  it("still closes and returns focus to the toggle for a non-text inside target", () => {
    const h = harness();
    const handled = h.disclosure.handleEscape({ key: "Escape", target: h.insideButton, preventDefault: () => {}, stopPropagation: () => {} });
    expect(handled).toBe(true);
    expect(h.details.open).toBe(false);
    expect(h.toggle.focus).toHaveBeenCalled();
  });
});

describe("pass 320 voice species phrases select the molecule", () => {
  const cmd = (s: string) => {
    const r = parseVoiceInput(s);
    return r.status === "command" ? r.command : r;
  };
  it("show a water molecule selects H2O in the viewer", () => {
    expect(cmd("show a water molecule")).toMatchObject({ kind: "molecule", action: "show", formula: "H2O" });
    expect(cmd("show water molecule")).toMatchObject({ kind: "molecule", action: "show", formula: "H2O" });
    expect(cmd("show hydrogen")).toMatchObject({ kind: "molecule", action: "show", formula: "H2" });
  });
  it("generic water phrases keep subject routing", () => {
    expect(cmd("water molecule")).toMatchObject({ kind: "subject", subject: "chem" });
    expect(cmd("make a water molecule")).toMatchObject({ kind: "subject", subject: "chem" });
    expect(cmd("switch to chemistry")).toMatchObject({ kind: "subject", subject: "chem" });
  });
  it("explain water molecule still describes H2O", () => {
    expect(cmd("explain water molecule")).toMatchObject({ kind: "molecule", action: "describe", formula: "H2O" });
  });
});
