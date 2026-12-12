import { describe, expect, it } from "vitest";
import { buildQuadratic } from "../src/core/tree";
import { DEFAULT_SETTINGS } from "../src/ui/state";
import { createAppState, reduce } from "../src/ui/app";

describe("C app model", () => {
  it("starts from the quadratic fixture with the cursor at the root", () => {
    const state = createAppState();
    expect(state.tree.root).toBe("quad");
    expect(state.cursor.nodeId).toBe("quad");
    expect(state.cursor.depth).toBe(0);
    expect(state.pack).toBe("algebra");
    expect(state.settings).toEqual(DEFAULT_SETTINGS);
  });

  it("announces every structural move and never leaves the tree", () => {
    const state = createAppState();
    const down = reduce(state, { type: "move", command: "down" });
    expect(down.state.cursor.nodeId).toBe("lhs");
    expect(down.announcement?.text.length).toBeGreaterThan(0);
    expect(down.announcement?.nodeId).toBe("lhs");

    let current = down.state;
    for (let index = 0; index < 40; index += 1) {
      const next = reduce(current, { type: "move", command: "left" });
      expect(next.state.tree.nodes[next.state.cursor.nodeId]).toBeDefined();
      current = next.state;
    }
  });

  it("inserts a lexicon symbol as a child of a container and selects it", () => {
    const state = createAppState();
    const inserted = reduce(state, {
      type: "insert",
      kind: "Term",
      value: "7",
      pack: "algebra",
    });
    const node = Object.values(inserted.state.tree.nodes).find((entry) => entry.value === "7");
    expect(node?.kind).toBe("Term");
    expect(node?.parent).toBe("quad");
    expect(node?.pack).toBe("algebra");
    expect(inserted.state.cursor.nodeId).toBe(node?.id);
    expect(inserted.announcement?.text).toContain("7");
    expect(inserted.announcement?.hapticClass).toBeNull();
  });

  it("scaffolds a fraction with a numerator and denominator", () => {
    const state = createAppState();
    const result = reduce(state, { type: "insert", kind: "Frac", pack: "algebra" });
    const frac = Object.values(result.state.tree.nodes).find(
      (entry) => entry.kind === "Frac" && entry.parent === "quad",
    );
    expect(frac?.children).toHaveLength(2);
    const first = result.state.tree.nodes[frac!.children[0]];
    expect(first.kind).toBe("Term");
    expect(result.state.cursor.nodeId).toBe(first.id);
    expect(result.announcement?.hapticClass).toBe("frac-bar");
    expect(result.announcement?.text).toContain("fraction");
  });

  it("refuses to remove the root, keeps the document and flags an error", () => {
    const state = createAppState();
    const result = reduce(state, { type: "remove" });
    expect(result.state.tree).toBe(state.tree);
    expect(result.announcement?.hapticClass).toBe("error");
    expect(result.announcement?.text.toLowerCase()).toContain("root");
  });

  it("edits the selected value without changing structure", () => {
    const state = createAppState();
    const selected = reduce(state, { type: "select", nodeId: "six" });
    const edited = reduce(selected.state, { type: "set-value", value: "12" });
    expect(edited.state.tree.nodes.six.value).toBe("12");
    expect(edited.state.tree.nodes.six.children).toEqual([]);
    expect(edited.announcement?.text).toContain("12");
  });

  it("changes lexicon pack without rewriting existing nodes", () => {
    const state = createAppState();
    const result = reduce(state, { type: "set-pack", pack: "chem" });
    expect(result.state.pack).toBe("chem");
    expect(result.state.tree).toBe(state.tree);
    expect(result.announcement?.text.toLowerCase()).toContain("chemistry");
  });

  it("applies validated settings and rejects unknown values", () => {
    const state = createAppState();
    const result = reduce(state, {
      type: "settings",
      patch: { register: "verbose", announcementMode: "screen-reader" },
    });
    expect(result.state.settings.register).toBe("verbose");
    expect(result.state.settings.announcementMode).toBe("screen-reader");
    expect(result.state.settings.speechMode).toBe("screen-reader");

    const bogus = reduce(result.state, {
      type: "settings",
      patch: { register: "shout" as never, haptics: "yes" as never },
    });
    expect(bogus.state.settings.register).toBe("standard");
    expect(bogus.state.settings.haptics).toBe(true);
  });

  it("resets to a clean quadratic document", () => {
    const state = reduce(createAppState(), { type: "insert", kind: "Term", value: "9" }).state;
    const reset = reduce(state, { type: "reset" });
    expect(reset.state.tree.root).toBe("quad");
    expect(reset.state.cursor.nodeId).toBe("quad");
    expect(Object.values(reset.state.tree.nodes).some((node) => node.value === "9")).toBe(false);
    expect(reset.announcement?.text.toLowerCase()).toContain("reset");
  });
});
