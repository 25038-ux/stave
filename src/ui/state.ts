import type { PackId, StaveTree } from "../core/types";
import type { AnnouncementMode, Register } from "../core/speech";
import { validateTreeInvariants } from "../core/tree";
import { buildQuadratic } from "../core/tree";

/**
 * Persistence and the local instructor-mirror message. All storage access is
 * guarded: a blocked or corrupt store falls back to defaults rather than
 * throwing, and nothing here touches the network.
 */

export const STORAGE_KEY = "stave.document.v1";
export const SETTINGS_KEY = "stave.settings";
export const SPEECH_MODE_KEY = "stave.speech.mode";
export const MIRROR_CHANNEL = "stave.mirror.v1";

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export type Settings = {
  announcementMode: AnnouncementMode;
  /** Kept for backwards compatibility with the persisted shape. */
  speechMode: AnnouncementMode;
  register: Register;
  haptics: boolean;
  reducedMotion: boolean;
};

export const DEFAULT_SETTINGS: Settings = Object.freeze({
  announcementMode: "instrument",
  speechMode: "instrument",
  register: "standard",
  haptics: true,
  reducedMotion: false,
});

export type DocumentState = {
  tree: StaveTree;
  cursorId?: string;
  pack: PackId;
};

export type LoadedState = DocumentState & { settings: Settings };

const REGISTERS: readonly Register[] = ["terse", "standard", "verbose"];
const MODES: readonly AnnouncementMode[] = ["instrument", "screen-reader", "off"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Coerces untrusted JSON into settings, keeping a valid default per field. */
export function validateSettings(raw: unknown): Settings {
  if (!isRecord(raw)) return { ...DEFAULT_SETTINGS };
  const mode = MODES.includes(raw.announcementMode as AnnouncementMode)
    ? (raw.announcementMode as AnnouncementMode)
    : MODES.includes(raw.speechMode as AnnouncementMode)
      ? (raw.speechMode as AnnouncementMode)
      : DEFAULT_SETTINGS.announcementMode;
  return {
    announcementMode: mode,
    speechMode: mode,
    register: REGISTERS.includes(raw.register as Register)
      ? (raw.register as Register)
      : DEFAULT_SETTINGS.register,
    haptics: typeof raw.haptics === "boolean" ? raw.haptics : DEFAULT_SETTINGS.haptics,
    reducedMotion:
      typeof raw.reducedMotion === "boolean" ? raw.reducedMotion : DEFAULT_SETTINGS.reducedMotion,
  };
}

/** The single announcement-owning channel and the reading register. */
export function readSettings(storage?: StorageLike | null): Settings {
  if (!storage) return { ...DEFAULT_SETTINGS };
  let settings: Settings = { ...DEFAULT_SETTINGS };
  try {
    const rawSettings = storage.getItem(SETTINGS_KEY);
    if (rawSettings) settings = validateSettings(JSON.parse(rawSettings));
  } catch {
    settings = { ...DEFAULT_SETTINGS };
  }
  try {
    const rawMode = storage.getItem(SPEECH_MODE_KEY);
    if (MODES.includes(rawMode as AnnouncementMode)) {
      settings.announcementMode = rawMode as AnnouncementMode;
      settings.speechMode = rawMode as AnnouncementMode;
    }
  } catch {
    // Keep the in-memory default.
  }
  return settings;
}

export function saveState(
  storage: StorageLike,
  state: { settings?: Settings; tree?: StaveTree; cursorId?: string; pack?: PackId },
): boolean {
  try {
    const settings = state.settings ? validateSettings(state.settings) : undefined;
    if (settings) {
      storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      storage.setItem(SPEECH_MODE_KEY, settings.announcementMode);
    }
    if (state.tree) {
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 1,
          tree: state.tree,
          cursorId: state.cursorId,
          pack: state.pack ?? "algebra",
        }),
      );
    }
    return true;
  } catch {
    return false;
  }
}

function isPackId(value: unknown): value is PackId {
  return value === "algebra" || value === "chem" || value === "mech";
}

/** Returns null for a missing, corrupt or structurally invalid document. */
export function loadState(storage?: StorageLike | null): LoadedState | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !isRecord(parsed.tree)) return null;
    const tree = parsed.tree as unknown as StaveTree;
    if (typeof tree.root !== "string" || !isRecord(tree.nodes)) return null;
    if (!validateTreeInvariants(tree).ok) return null;
    const cursorId =
      typeof parsed.cursorId === "string" && Object.prototype.hasOwnProperty.call(tree.nodes, parsed.cursorId)
        ? parsed.cursorId
        : undefined;
    return {
      tree,
      cursorId,
      pack: isPackId(parsed.pack) ? parsed.pack : "algebra",
      settings: readSettings(storage),
    };
  } catch {
    return null;
  }
}

/** Visible reset: removes every STAVE key and returns a fresh demo document. */
export function resetState(storage?: StorageLike | null): LoadedState {
  try {
    storage?.removeItem(STORAGE_KEY);
    storage?.removeItem(SETTINGS_KEY);
    storage?.removeItem(SPEECH_MODE_KEY);
  } catch {
    // Blocked storage: still return a clean in-memory document.
  }
  return { tree: buildQuadratic(), pack: "algebra", settings: { ...DEFAULT_SETTINGS } };
}

export type MirrorMessage = {
  type: "mirror";
  version: 1;
  tree: StaveTree;
  cursorId: string;
  speechLine: string;
  hapticClass: string;
  register: Register;
  pack: PackId;
  issueCount: number;
};

export function createMirrorMessage(input: {
  tree: StaveTree;
  cursorId: string;
  speechLine: string;
  hapticClass: string;
  register: Register;
  pack: PackId;
  issueCount: number;
}): MirrorMessage {
  return {
    type: "mirror",
    version: 1,
    tree: input.tree,
    cursorId: input.cursorId,
    speechLine: input.speechLine,
    hapticClass: input.hapticClass,
    register: input.register,
    pack: input.pack,
    issueCount: input.issueCount,
  };
}
