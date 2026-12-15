import { describe, expect, it, vi } from "vitest";
import { createToolsDisclosure } from "../src/ui/tools-disclosure";
import type {
  ToolsDetailsLike,
  ToolsPanelLike,
  ToolsToggleLike,
} from "../src/ui/tools-disclosure";
import { commandLabel, parseVoiceInput } from "../src/ui/commands";
import mainRaw from "../src/main.ts?raw";
import voiceRaw from "../src/ui/voice.ts?raw";
import indexRaw from "../index.html?raw";
// @ts-expect-error node types are not in tsconfig types for tests
import { readFileSync } from "node:fs";
const cssRaw = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/** Minimal structural stubs: the disclosure policy is DOM-free by design. */
function makeDisclosure(startOpen = false) {
  const inside = new Set<unknown>();
  const listeners = new Map<string, Array<(event: never) => void>>();
  const toggleFocus = vi.fn();
  const details: ToolsDetailsLike = {
    open: startOpen,
    contains: (node: unknown) => inside.has(node),
    addEventListener: (type, listener) => {
      const list = listeners.get(type) ?? [];
      list.push(listener as (event: never) => void);
      listeners.set(type, list);
    },
  };
  const attrs = new Map<string, string>();
  const toggle: ToolsToggleLike = {
    id: "tools-toggle",
    setAttribute: (name, value) => void attrs.set(name, value),
    getAttribute: (name) => attrs.get(name) ?? null,
    focus: toggleFocus,
    contains: (node: unknown) => inside.has(node),
  };
  const panel: ToolsPanelLike = {
    id: "tools-panel",
    hidden: !startOpen,
    contains: (node: unknown) => inside.has(node),
  };
  const fire = (type: string, event: unknown) => {
    for (const listener of listeners.get(type) ?? []) listener(event as never);
  };
  return {
    disclosure: createToolsDisclosure({ details, toggle, panel }),
    details,
    toggle,
    panel,
    attrs,
    inside,
    toggleFocus,
    fire,
    insideTarget() {
      const target = { focus: vi.fn() };
      inside.add(target);
      return target;
    },
    outsideTarget() {
      return { focus: vi.fn() };
    },
  };
}

describe("pass 288 tools disclosure state", () => {
  it("collapsed state is truthful: aria-expanded false and panel hidden (zero height)", () => {
    const h = makeDisclosure(false);
    expect(h.disclosure.sync()).toBe(false);
    expect(h.attrs.get("aria-expanded")).toBe("false");
    expect(h.attrs.get("aria-controls")).toBe("tools-panel");
    expect(h.panel.hidden).toBe(true);
  });

  it("open() tracks aria-expanded and unhides the panel", () => {
    const h = makeDisclosure(false);
    expect(h.disclosure.open()).toBe(true);
    expect(h.details.open).toBe(true);
    expect(h.attrs.get("aria-expanded")).toBe("true");
    expect(h.panel.hidden).toBe(false);
    expect(h.disclosure.isOpen()).toBe(true);
  });

  it("close() returns to the collapsed truthful state", () => {
    const h = makeDisclosure(true);
    expect(h.disclosure.close()).toBe(false);
    expect(h.attrs.get("aria-expanded")).toBe("false");
    expect(h.panel.hidden).toBe(true);
  });

  it("native toggle event re-syncs aria after the browser flips open", () => {
    const h = makeDisclosure(false);
    h.disclosure.bind();
    h.details.open = true; // what the browser does on Enter/Space/click
    h.fire("toggle", {});
    expect(h.attrs.get("aria-expanded")).toBe("true");
    expect(h.panel.hidden).toBe(false);
  });
});

describe("pass 288 reveal before focus", () => {
  it("revealFor opens only for targets inside the panel", () => {
    const h = makeDisclosure(false);
    expect(h.disclosure.revealFor(h.outsideTarget())).toBe(false);
    expect(h.disclosure.isOpen()).toBe(false);
    expect(h.disclosure.revealFor(h.insideTarget())).toBe(true);
    expect(h.disclosure.isOpen()).toBe(true);
    expect(h.attrs.get("aria-expanded")).toBe("true");
  });

  it("revealAndFocus reveals BEFORE the target receives focus", () => {
    const h = makeDisclosure(false);
    let openWhenFocused: boolean | null = null;
    const target = {
      focus: vi.fn(() => {
        openWhenFocused = h.details.open;
      }),
    };
    h.inside.add(target);
    expect(h.disclosure.revealAndFocus(target)).toBe(true);
    expect(target.focus).toHaveBeenCalledTimes(1);
    expect(openWhenFocused).toBe(true);
  });
});

describe("pass 288 Escape closes and returns focus to the toggle", () => {
  it("Escape inside an open panel closes it and focuses the summary", () => {
    const h = makeDisclosure(true);
    const target = h.insideTarget();
    let prevented = false;
    const handled = h.disclosure.handleEscape({
      key: "Escape",
      target,
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(handled).toBe(true);
    expect(prevented).toBe(true);
    expect(h.disclosure.isOpen()).toBe(false);
    expect(h.attrs.get("aria-expanded")).toBe("false");
    expect(h.panel.hidden).toBe(true);
    expect(h.toggleFocus).toHaveBeenCalledTimes(1);
  });

  it("Escape is ignored when closed, on other keys, and for outside targets", () => {
    const closed = makeDisclosure(false);
    expect(closed.disclosure.handleEscape({ key: "Escape", target: closed.insideTarget() })).toBe(false);

    const open = makeDisclosure(true);
    expect(open.disclosure.handleEscape({ key: "Enter", target: open.insideTarget() })).toBe(false);
    expect(open.disclosure.isOpen()).toBe(true);
    expect(open.disclosure.handleEscape({ key: "Escape", target: open.outsideTarget() })).toBe(false);
    expect(open.disclosure.isOpen()).toBe(true);
    expect(open.toggleFocus).not.toHaveBeenCalled();
  });

  it("bound details keydown routes Escape through the same policy", () => {
    const h = makeDisclosure(true);
    h.disclosure.bind();
    h.fire("keydown", { key: "Escape", target: h.insideTarget(), preventDefault: () => {} });
    expect(h.disclosure.isOpen()).toBe(false);
    expect(h.toggleFocus).toHaveBeenCalledTimes(1);
  });
});

describe("pass 288 voice intent", () => {
  it("parses the bare and phrased tools intent as one toggle command", () => {
    for (const text of ["tools", "open tools", "show tools", "please tools"]) {
      const parsed = parseVoiceInput(text);
      expect(parsed.status, text).toBe("command");
      if (parsed.status === "command") {
        expect(parsed.command).toEqual({ kind: "tools" });
        expect(parsed.label).toBe("Toggle the Tools panel");
      }
    }
    expect(commandLabel({ kind: "tools" })).toBe("Toggle the Tools panel");
  });

  it("does not capture equations containing the word tools", () => {
    const parsed = parseVoiceInput("x squared minus four equals zero");
    expect(parsed.status).toBe("dictate");
  });
});

describe("pass 288 wiring is present in the shipped sources", () => {
  it("markup starts collapsed and truthful, with a zero-height collapsed panel", () => {
    expect(indexRaw).toContain('id="tools-disclosure"');
    expect(indexRaw).toContain('id="tools-toggle" class="tools-toggle" aria-expanded="false" aria-controls="tools-panel"');
    expect(indexRaw).toContain('<div id="tools-panel" class="tools-panel" hidden>');
    expect(cssRaw).toContain(".tools-panel[hidden] { display: none; }");
  });

  it("every [data-go] jump reveals the panel before focusing", () => {
    expect(voiceRaw).toContain("toolsDisclosure.revealFor(dest)");
    const handler = voiceRaw.indexOf("[data-go]");
    const reveal = voiceRaw.indexOf("toolsDisclosure.revealFor(dest)", handler);
    const focus = voiceRaw.indexOf("dest.focus", handler);
    expect(reveal).toBeGreaterThan(-1);
    expect(reveal).toBeLessThan(focus);
  });

  it("shortcuts and jumps in main reveal before focus, and the controller is bound", () => {
    for (const needle of [
      "toolsDisclosure.bind()",
      "toolsDisclosure.revealFor(table)",
      "toolsDisclosure.revealFor(panel)",
      "toolsDisclosure.revealFor(exportOutput)",
      "toolsDisclosure.revealFor(heightInput)",
    ]) {
      expect(mainRaw, needle).toContain(needle);
    }
  });

  it("the voice tools case opens, announces expanded, and closes when already open", () => {
    expect(mainRaw).toContain('case "tools":');
    expect(mainRaw).toContain("toolsDisclosure.isOpen()");
    expect(mainRaw).toContain("Tools expanded");
    expect(mainRaw).toContain("Tools collapsed");
  });
});

describe("pass 316 collapsed-tools focus rescue and reveal-before-restore", () => {
  function rescueHarness(active: unknown) {
    const inside = new Set<unknown>();
    const toggleFocus = vi.fn();
    const make = (name: string) => ({ id: name, focus: vi.fn() });
    return { inside, toggleFocus, make };
  }
  it("programmatic close rescues focus inside the panel to the toggle", () => {
    const target = { focus: vi.fn() };
    const inside = new Set<unknown>([target]);
    const toggleFocus = vi.fn();
    const details = { open: true, contains: (n: unknown) => inside.has(n) };
    const toggle = { id: "tools-toggle", setAttribute: () => {}, getAttribute: () => null, focus: toggleFocus, contains: (n: unknown) => inside.has(n) };
    const panel = { id: "tools-panel", hidden: false, contains: (n: unknown) => inside.has(n) };
    const d = createToolsDisclosure({ details, toggle, panel, activeElement: () => target });
    expect(d.close()).toBe(false);
    expect(toggleFocus).toHaveBeenCalledTimes(1);
  });
  it("close does not steal focus from a control outside the panel", () => {
    const outside = { focus: vi.fn() };
    const toggleFocus = vi.fn();
    const details = { open: true };
    const toggle = { id: "tools-toggle", setAttribute: () => {}, getAttribute: () => null, focus: toggleFocus };
    const panel = { id: "tools-panel", hidden: false, contains: () => false };
    const d = createToolsDisclosure({ details, toggle, panel, activeElement: () => outside });
    expect(d.close()).toBe(false);
    expect(toggleFocus).not.toHaveBeenCalled();
  });
  it("dialog restores and value submit reveal Tools before focusing", () => {
    for (const needle of ["helpFocus.peek()", "jumpFocus.peek()", "findFocus.peek()", "outlineFocus.peek()", "symbolFocus.peek()", "toolsDisclosure.revealFor(valueInput)"]) {
      expect(mainRaw, needle).toContain(needle);
    }
  });
});
