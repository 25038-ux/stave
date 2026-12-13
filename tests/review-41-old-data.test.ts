/**
 * Pass 40 — adversarial review of the persisted document boundary.
 *
 * Reproduced before the change: a document written by a different build (or a
 * hand-edited store) whose root node had `kind: "Gizmo"` passed
 * `validateTreeInvariants` — it only checks links, not field types or the
 * `NODE_KINDS` union — so `loadState` returned it, boot reached
 * `SPEECH_TEMPLATES[kind][register]` and threw
 * `TypeError: Cannot read properties of undefined (reading 'standard')`.
 * The student window came up with no document and a page error instead of
 * falling back to the demo.
 *
 * The loader now rejects any document whose nodes do not match the documented
 * shape, and the same fallback covers the other malformed shapes below.
 */
import { describe, expect, it } from "vitest";
import { buildQuadratic } from "../src/core/tree";
import { compileNode } from "../src/core/speech";
import { NODE_KINDS } from "../src/core/types";
import { createAppState } from "../src/ui/app";
import { nodeLabel } from "../src/ui/describe";
import { STORAGE_KEY, isStoredTree, loadState, saveState, type StorageLike } from "../src/ui/state";

function memoryStorage(seed: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...seed };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
    removeItem: (key) => {
      delete data[key];
    },
  };
}

/** A stored document with one arbitrary edit applied to a deep JSON copy. */
function storedWith(edit: (tree: ReturnType<typeof buildQuadratic>) => void): string {
  const tree = JSON.parse(JSON.stringify(buildQuadratic()));
  edit(tree);
  return JSON.stringify({ version: 1, tree, cursorId: tree.root, pack: "algebra" });
}

function loadRaw(raw: string) {
  return loadState(memoryStorage({ [STORAGE_KEY]: raw }));
}

describe("review-41 old local data: a stored document is shape-checked", () => {
  it("still loads the full document that the app itself writes", () => {
    const storage = memoryStorage();
    const tree = buildQuadratic();
    expect(saveState(storage, { tree, cursorId: "sup2", pack: "algebra" })).toBe(true);
    const loaded = loadState(storage);
    expect(loaded?.tree.root).toBe("quad");
    expect(loaded?.cursorId).toBe("sup2");
    expect(Object.keys(loaded?.tree.nodes ?? {}).sort()).toEqual(Object.keys(tree.nodes).sort());
    // Every kind the renderer and speech know about survives the guard.
    expect(new Set(Object.values(loaded?.tree.nodes ?? {}).map((node) => node.kind))).toEqual(
      new Set(["Row", "Term", "Op", "Sup", "Frac"]),
    );
  });

  it("rejects a node kind outside NODE_KINDS instead of throwing at boot", () => {
    const raw = storedWith((tree) => {
      tree.nodes[tree.root].kind = "Gizmo" as never;
    });
    // The old loader accepted this; the invariant checker still does.
    expect(loadRaw(raw)).toBeNull();
  });

  it("boots the demo document when the stored one is rejected", () => {
    const raw = storedWith((tree) => {
      tree.nodes[tree.root].kind = "Gizmo" as never;
    });
    const loaded = loadRaw(raw);
    // main.ts passes `loaded?.tree`; null means createAppState falls back to the demo.
    const state = createAppState({ tree: loaded?.tree, cursorId: loaded?.cursorId, pack: loaded?.pack });
    expect(loaded).toBeNull();
    expect(state.tree.root).toBe("quad");
    expect(state.speechLine.length).toBeGreaterThan(0);
  });

  it("keeps every documented kind loadable, so the guard is not over-strict", () => {
    for (const kind of NODE_KINDS) {
      const raw = storedWith((tree) => {
        tree.nodes[tree.root].kind = kind;
      });
      expect(loadRaw(raw)?.tree.nodes.quad.kind, kind).toBe(kind);
    }
  });

  it("rejects non-string values and missing packs", () => {
    expect(
      loadRaw(storedWith((tree) => {
        (tree.nodes.quad as unknown as { value: number }).value = 9;
      })),
    ).toBeNull();
    expect(
      loadRaw(storedWith((tree) => {
        delete (tree.nodes.quad as unknown as { pack?: string }).pack;
      })),
    ).toBeNull();
  });

  it("rejects a node whose key and id disagree, or children that are not ids", () => {
    expect(
      loadRaw(storedWith((tree) => {
        tree.nodes.quad.id = "renamed";
      })),
    ).toBeNull();
    expect(
      loadRaw(storedWith((tree) => {
        (tree.nodes.quad.children as unknown[]) = ["term-x", 7];
      })),
    ).toBeNull();
  });

  it("never pollutes prototypes when a stored node is keyed __proto__", () => {
    const tree = buildQuadratic();
    const raw = JSON.stringify({
      version: 1,
      tree: JSON.parse('{"root":"quad","nodes":{"__proto__":{"polluted":true}}}'),
      pack: "algebra",
    });
    expect(loadRaw(raw)).toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(isStoredTree(tree)).toBe(true);
  });

  it("accepts a long authored value and reads it without truncation", () => {
    const long = "9".repeat(10_000);
    const raw = storedWith((tree) => {
      tree.nodes.lhsTerm.value = long;
    });
    const loaded = loadRaw(raw);
    expect(loaded?.tree.nodes.lhsTerm.value).toHaveLength(10_000);
    // Pass 138: the stored value is still complete, but the spoken echo is
    // bounded (`echoValue`) so a pasted document cannot flood a live region.
    expect(loaded!.tree.nodes.lhsTerm.value).toBe(long);
    const label = nodeLabel(loaded!.tree.nodes.lhsTerm);
    expect(label).toContain("10000 characters");
    expect(label.length).toBeLessThan(100);
    expect(compileNode(loaded!.tree.nodes.lhsTerm, "standard").text).toBe(label);
  });
});
