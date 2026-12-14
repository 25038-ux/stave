import type { Node, PackId, StaveTree } from "../core/types";
import { NODE_KINDS } from "../core/types";
import type { AnnouncementMode, Register } from "../core/speech";
import { SPEECH_SPEED, clampSpeechSpeed } from "../core/speech";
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
/**
 * Where a saved document that `loadState` refuses is parked (pass 162).
 * Measured in Chromium: the first `saveState` of the booted demo lands on
 * `stave.document.v1` before paint, so an unreadable payload was destroyed
 * with no notice. Copying it aside first keeps the bytes recoverable.
 */
export const UNREADABLE_KEY = "stave.document.unreadable.v1";
export const MIRROR_CHANNEL = "stave.mirror.v1";

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

/**
 * Equation size (pass 203, F104-2). How large the paper equation sheet draws
 * relative to the studio's designed size: 1 is the designed layout, 2 doubles
 * the equation only. A low-vision author can enlarge the expression they are
 * editing without browser-zooming the controls, graph and mirror out of the
 * committed layout. Presentation only: it never changes the tree, speech or
 * any export.
 */
export const EQUATION_SCALE = { min: 1, max: 2, step: 0.1, default: 1 } as const;

/** Bounded to the range the control offers, to one decimal, never NaN. */
export function clampEquationScale(value: unknown): number {
  const scale = typeof value === "number" && Number.isFinite(value) ? value : EQUATION_SCALE.default;
  const bounded = Math.min(EQUATION_SCALE.max, Math.max(EQUATION_SCALE.min, scale));
  return Math.round(bounded * 10) / 10;
}

/** The visible and spoken label for one equation size. */
export function equationScaleLabel(scale: number): string {
  return scale <= EQUATION_SCALE.default ? "normal" : `${scale.toFixed(1)} times`;
}

export type Settings = {
  announcementMode: AnnouncementMode;
  /** Kept for backwards compatibility with the persisted shape. */
  speechMode: AnnouncementMode;
  register: Register;
  /**
   * Speed multiplier applied to every spoken line (see SPEECH_SPEED). 1 keeps
   * the register defaults; the author owns the rate because a fixed speed fits
   * neither an experienced nor a first-time listener.
   */
  speechSpeed: number;
  /**
   * Multiplier on the equation sheet's drawn size (EQUATION_SCALE). Kept in the
   * same persisted settings object as the other reading preferences, so a
   * low-vision author gets their size back on the next visit.
   */
  equationScale: number;
  /**
   * High-contrast reading mode (pass 239). A presentation-only preference for
   * low-vision authors: the sheet, the symbol palette and the plot are drawn
   * in a black/white/near-white scheme instead of the Night Sky palette.
   */
  highContrast: boolean;
  haptics: boolean;
  reducedMotion: boolean;
};

export const DEFAULT_SETTINGS: Settings = Object.freeze({
  announcementMode: "instrument",
  speechMode: "instrument",
  register: "standard",
  speechSpeed: SPEECH_SPEED.default,
  equationScale: EQUATION_SCALE.default,
  highContrast: false,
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
    speechSpeed:
      typeof raw.speechSpeed === "number" && Number.isFinite(raw.speechSpeed)
        ? clampSpeechSpeed(raw.speechSpeed)
        : DEFAULT_SETTINGS.speechSpeed,
    equationScale: clampEquationScale(raw.equationScale),
    highContrast:
      typeof raw.highContrast === "boolean" ? raw.highContrast : DEFAULT_SETTINGS.highContrast,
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

const NODE_KIND_SET: ReadonlySet<string> = new Set(NODE_KINDS);

/**
 * Shape of one persisted node, checked before anything reads it.
 *
 * `validateTreeInvariants` only checks links (ids, parents, children), so a
 * document from another build — or a hand-edited store — could carry a `kind`
 * outside `NODE_KINDS`. That tree survived loading and then threw inside the
 * speech table at boot (`SPEECH_TEMPLATES[kind]` is undefined), leaving a page
 * error and no usable document. Unknown shapes are rejected as a whole, so the
 * app falls back to the demo instead of rendering invented semantics.
 */
function isStoredNode(value: unknown, id: string): value is Node {
  if (!isRecord(value)) return false;
  if (value.id !== id) return false;
  if (typeof value.kind !== "string" || !NODE_KIND_SET.has(value.kind)) return false;
  if (!isPackId(value.pack)) return false;
  if (value.parent !== null && typeof value.parent !== "string") return false;
  if (!Array.isArray(value.children) || value.children.some((child) => typeof child !== "string")) {
    return false;
  }
  if (value.value !== undefined && typeof value.value !== "string") return false;
  if (value.meta !== undefined && !isRecord(value.meta)) return false;
  return true;
}

/** True when every stored node has the documented field types and kind. */
export function isStoredTree(value: unknown): value is StaveTree {
  if (!isRecord(value) || typeof value.root !== "string" || !isRecord(value.nodes)) return false;
  const nodes = value.nodes;
  return Object.keys(nodes).every((id) => isStoredNode(nodes[id], id));
}

/** Returns null for a missing, corrupt or structurally invalid document. */
export function loadState(storage?: StorageLike | null): LoadedState | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !isStoredTree(parsed.tree)) return null;
    const tree = parsed.tree;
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
    storage?.removeItem(UNREADABLE_KEY);
  } catch {
    // Blocked storage: still return a clean in-memory document.
  }
  return { tree: buildQuadratic(), pack: "algebra", settings: { ...DEFAULT_SETTINGS } };
}

/** What happened to a stored document this build could not read. */
export type ParkedDocument = { found: boolean; kept: boolean };

/**
 * Copy a stored document that `loadState` rejected out of the live key, so the
 * demo write cannot overwrite it. Never throws; never removes the original.
 */
export function parkUnreadableDocument(storage?: StorageLike | null): ParkedDocument {
  let raw: string | null = null;
  try {
    raw = storage?.getItem(STORAGE_KEY) ?? null;
  } catch {
    return { found: false, kept: false };
  }
  if (!raw) return { found: false, kept: false };
  try {
    storage?.setItem(UNREADABLE_KEY, raw);
    return { found: true, kept: true };
  } catch {
    // Quota or blocked storage: the notice must still tell the student the
    // saved document was not restored.
    return { found: true, kept: false };
  }
}

/** Boot status sentence for a rejected document, or null when there was none. */
export function unreadableDocumentNotice(parked: ParkedDocument): string | null {
  if (!parked.found) return null;
  return parked.kept
    ? `A saved document could not be read, so the quadratic demo is loaded. The unreadable copy is kept in this browser under ${UNREADABLE_KEY}.`
    : `A saved document could not be read, so the quadratic demo is loaded. This browser would not keep a copy, so it is lost when the next edit saves.`;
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
