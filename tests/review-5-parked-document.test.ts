/**
 * Pass 162 — a document this build refuses is parked, not silently destroyed.
 *
 * Reproduced before the change (Chromium, dist build, Playwright): with
 * `stave.document.v1` holding `{"version":1,"tree":{"root":"quad","nodes":{"quad":{"id":"quad","kind":"Gizmo"}}}}`,
 * `loadState` returned null, the demo booted, and the first render's
 * `saveState` wrote the fresh quadratic over the live key *before paint*. The
 * status line said only "Quadratic demo loaded", so a student whose lesson file
 * was written by another build had no way to know their work was gone and no
 * bytes left to recover it from.
 *
 * The boot path now copies the rejected payload to `UNREADABLE_KEY` before the
 * demo save, and the status line says so. Reset clears the parked copy too, so
 * "Reset" still means "remove STAVE's data from this browser".
 */
import { describe, expect, it } from "vitest";
import { buildQuadratic } from "../src/core/tree";
import {
  STORAGE_KEY,
  UNREADABLE_KEY,
  loadState,
  parkUnreadableDocument,
  resetState,
  saveState,
  unreadableDocumentNotice,
  type StorageLike,
} from "../src/ui/state";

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

/** A payload `loadState` rejects: unknown node kind, the exact shape measured. */
const CORRUPT = JSON.stringify({
  version: 1,
  tree: { root: "quad", nodes: { quad: { id: "quad", kind: "Gizmo" } } },
  cursorId: "quad",
  pack: "algebra",
});

describe("pass 162 parked documents", () => {
  it("boot parks the rejected bytes and the demo save cannot overwrite them", () => {
    const storage = memoryStorage({ [STORAGE_KEY]: CORRUPT });
    expect(loadState(storage)).toBeNull();

    const parked = parkUnreadableDocument(storage);
    expect(parked).toEqual({ found: true, kept: true });
    // The copy is made before the demo's first save, so the bytes survive it.
    expect(saveState(storage, { tree: buildQuadratic(), cursorId: "quad", pack: "algebra" })).toBe(true);
    expect(storage.data[STORAGE_KEY]).not.toBe(CORRUPT);
    expect(storage.data[UNREADABLE_KEY]).toBe(CORRUPT);
  });

  it("says nothing when there was no stored document to reject", () => {
    const storage = memoryStorage();
    const parked = parkUnreadableDocument(storage);
    expect(parked).toEqual({ found: false, kept: false });
    expect(unreadableDocumentNotice(parked)).toBeNull();
    expect(storage.data[UNREADABLE_KEY]).toBeUndefined();
  });

  it("reports that the copy is lost when storage refuses the second write", () => {
    const data: Record<string, string> = { [STORAGE_KEY]: CORRUPT };
    const storage: StorageLike = {
      getItem: (key) => data[key] ?? null,
      setItem: (key) => {
        // Quota exceeded, or a browser that only allows the first write.
        if (key === UNREADABLE_KEY) throw new Error("QuotaExceededError");
        data[key] = "blocked";
      },
      removeItem: (key) => {
        delete data[key];
      },
    };
    const parked = parkUnreadableDocument(storage);
    expect(parked).toEqual({ found: true, kept: false });
    const notice = unreadableDocumentNotice(parked);
    expect(notice).toContain("could not be read");
    expect(notice).toContain("lost");
  });

  it("treats blocked storage as nothing to park, without throwing", () => {
    const storage: StorageLike = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("SecurityError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(parkUnreadableDocument(storage)).toEqual({ found: false, kept: false });
    expect(unreadableDocumentNotice({ found: false, kept: false })).toBeNull();
  });

  it("keeps both notices honest about the demo that was loaded", () => {
    expect(unreadableDocumentNotice({ found: true, kept: true })).toContain("quadratic demo is loaded");
    expect(unreadableDocumentNotice({ found: true, kept: false })).toContain("quadratic demo is loaded");
    expect(unreadableDocumentNotice({ found: true, kept: true })).toContain(UNREADABLE_KEY);
  });

  it("reset removes the parked copy along with every other STAVE key", () => {
    const storage = memoryStorage({
      [STORAGE_KEY]: CORRUPT,
      [UNREADABLE_KEY]: CORRUPT,
    });
    parkUnreadableDocument(storage);
    expect(storage.data[UNREADABLE_KEY]).toBe(CORRUPT);

    const fresh = resetState(storage);
    expect(fresh.tree.root).toBe("quad");
    expect(Object.keys(storage.data)).toEqual([]);
  });
});
