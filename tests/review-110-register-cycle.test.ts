import { describe, expect, it } from "vitest";
import {
  REGISTER_LABEL,
  REGISTER_ORDER,
  compileNode,
  nextRegister,
} from "../src/core/speech";
import { registerCycleAnnouncement } from "../src/ui/describe";
import { shortcutForEvent } from "../src/ui/keys";
import { createAppState, reduce } from "../src/ui/app";
import type { Register } from "../src/core/speech";

/**
 * Pass 110, feature F058-1 (lexical/verbose speech readout).
 *
 * The engine already carried three registers; what was missing was a way to
 * reach them from inside the equation. These tests pin the smallest working
 * improvement: V cycles terse -> standard -> verbose -> terse, the announcement
 * names the register that is now active, and the same node is read in the new
 * wording so the three vocabularies can be compared without moving the cursor.
 */

describe("review 110: V cycles the speech register", () => {
  it("cycles every register once and wraps back to the first", () => {
    let register: Register = "terse";
    const seen: Register[] = [register];
    for (let i = 0; i < REGISTER_ORDER.length; i += 1) {
      register = nextRegister(register);
      seen.push(register);
    }
    expect(seen).toEqual(["terse", "standard", "verbose", "terse"]);
    // Every documented register is reachable in one cycle; none is skipped.
    expect(new Set(seen).size).toBe(REGISTER_ORDER.length);
  });

  it("starts from the default the settings control stores", () => {
    const state = createAppState();
    expect(state.settings.register).toBe("standard");
    expect(nextRegister(state.settings.register)).toBe("verbose");
  });

  it("stores the next register through the settings action", () => {
    const before = createAppState();
    const result = reduce(before, { type: "settings", patch: { register: "verbose" } });
    expect(result.state.settings.register).toBe("verbose");
    // The tree and cursor are untouched: cycling speech wording is not an edit.
    expect(result.state.tree).toBe(before.tree);
    expect(result.state.cursor).toEqual(before.cursor);
  });

  it("names the register that is now active", () => {
    const state = createAppState();
    for (const register of REGISTER_ORDER) {
      const line = registerCycleAnnouncement(state.tree, state.cursor, register);
      expect(line.startsWith(`${REGISTER_LABEL[register]} register.`)).toBe(true);
    }
  });

  it("re-reads the same node in the new wording, not the old one", () => {
    const state = createAppState();
    const terse = registerCycleAnnouncement(state.tree, state.cursor, "terse");
    const verbose = registerCycleAnnouncement(state.tree, state.cursor, "verbose");
    expect(terse).not.toBe(verbose);
    // The sample half of the line is the register's own rendering of the node,
    // so a listener hears the difference in vocabulary immediately.
    const node = state.tree.nodes[state.cursor.nodeId];
    const terseSample = compileNode({ kind: node.kind, value: node.value }, "terse").text;
    const verboseSample = compileNode({ kind: node.kind, value: node.value }, "verbose").text;
    expect(terse).toContain(terseSample);
    expect(verbose).toContain(verboseSample);
    expect(terseSample).not.toBe(verboseSample);
  });

  it("still announces the cursor position alongside the sample", () => {
    const state = createAppState();
    const line = registerCycleAnnouncement(state.tree, state.cursor, "verbose");
    expect(line).toContain("at the root");
    expect(line).toContain("Path:");
  });
});

describe("review 110: the key route", () => {
  it("binds V and v to the register cycle", () => {
    expect(shortcutForEvent({ key: "v" })).toBe("cycle-register");
    expect(shortcutForEvent({ key: "V" })).toBe("cycle-register");
  });

  it("keeps V out of the sibling keys, including L for read-part", () => {
    expect(shortcutForEvent({ key: "l" })).toBe("read-part");
    expect(shortcutForEvent({ key: "r" })).toBe("repeat-announcement");
    // A command chord is never intercepted, so the browser keeps Alt+V etc.
    expect(shortcutForEvent({ key: "v", ctrlKey: true })).toBeNull();
    expect(shortcutForEvent({ key: "v", altKey: true })).toBeNull();
  });

  it("leaves typed text alone: V in a field inserts the letter", () => {
    const input = { tagName: "INPUT", getAttribute: () => "text" } as unknown as EventTarget;
    expect(shortcutForEvent({ key: "v", target: input })).toBeNull();
  });
});
