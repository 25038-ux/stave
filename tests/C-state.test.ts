import { describe, expect, it } from "vitest";
import { buildQuadratic } from "../src/core/tree";
import {
  DEFAULT_SETTINGS,
  MIRROR_CHANNEL,
  SPEECH_MODE_KEY,
  STORAGE_KEY,
  createMirrorMessage,
  loadState,
  readSettings,
  resetState,
  saveState,
  validateSettings,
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

describe("C settings", () => {
  it("defaults to one owning announcement channel", () => {
    expect(DEFAULT_SETTINGS.announcementMode).toBe("instrument");
    expect(DEFAULT_SETTINGS.speechMode).toBe("instrument");
    expect(DEFAULT_SETTINGS.register).toBe("standard");
    expect(DEFAULT_SETTINGS.haptics).toBe(true);
    expect(DEFAULT_SETTINGS.reducedMotion).toBe(false);
  });

  it("rejects unknown stored values and keeps defaults", () => {
    const storage = memoryStorage({
      [SPEECH_MODE_KEY]: "telepathy",
      "stave.settings": JSON.stringify({ register: "shout", haptics: "yes" }),
    });
    const settings = readSettings(storage);
    expect(settings.announcementMode).toBe("instrument");
    expect(settings.register).toBe("standard");
    expect(settings.haptics).toBe(true);
  });

  it("persists explicit settings and survives blocked storage", () => {
    const storage = memoryStorage();
    expect(
      saveState(storage, {
        settings: { ...DEFAULT_SETTINGS, announcementMode: "screen-reader", register: "verbose" },
        tree: buildQuadratic(),
        pack: "algebra",
      }),
    ).toBe(true);
    expect(readSettings(storage).announcementMode).toBe("screen-reader");
    expect(readSettings(storage).register).toBe("verbose");

    const blocked: StorageLike = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readSettings(blocked)).toEqual(DEFAULT_SETTINGS);
    expect(saveState(blocked, { settings: DEFAULT_SETTINGS })).toBe(false);
  });

  it("validates settings shape without trusting raw JSON", () => {
    expect(validateSettings({ register: "terse", haptics: false }).register).toBe("terse");
    expect(validateSettings({ register: "terse", haptics: false }).haptics).toBe(false);
    expect(validateSettings({ announcementMode: "screen-reader" }).announcementMode).toBe(
      "screen-reader",
    );
    expect(validateSettings({ announcementMode: "both" }).announcementMode).toBe("instrument");
    expect(validateSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
});

describe("C persistence and reset", () => {
  it("round-trips a tree and cursor and refuses a broken tree", () => {
    const storage = memoryStorage();
    const tree = buildQuadratic();
    saveState(storage, { settings: DEFAULT_SETTINGS, tree, cursorId: "sup2", pack: "algebra" });
    const loaded = loadState(storage);
    expect(loaded?.tree.root).toBe("quad");
    expect(Object.keys(loaded?.tree.nodes ?? {})).toEqual(Object.keys(tree.nodes));
    expect(loaded?.cursorId).toBe("sup2");

    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, tree: { root: "nope", nodes: {} } }));
    expect(loadState(storage)).toBeNull();
  });

  it("clears storage and returns fresh defaults", () => {
    const storage = memoryStorage({ [STORAGE_KEY]: "{}", [SPEECH_MODE_KEY]: "screen-reader" });
    const fresh = resetState(storage);
    expect(storage.data).toEqual({});
    expect(fresh.settings).toEqual(DEFAULT_SETTINGS);
    expect(fresh.tree.root).toBe("quad");
  });
});

describe("C mirror messages", () => {
  it("uses a versioned local-only message with no network fields", () => {
    const tree = buildQuadratic();
    const message = createMirrorMessage({
      tree,
      cursorId: "frac",
      speechLine: "fraction, numerator",
      hapticClass: "frac-bar",
      register: "standard",
      pack: "algebra",
      issueCount: 0,
    });
    expect(MIRROR_CHANNEL).toBe("stave.mirror.v1");
    expect(message.type).toBe("mirror");
    expect(message.tree.nodes.frac.kind).toBe("Frac");
    expect(message.speechLine).toBe("fraction, numerator");
    expect(JSON.stringify(message)).not.toMatch(/https?:\/\//);
  });
});
