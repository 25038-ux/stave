import type { CursorState, Node, NodeKind, PackId, StaveTree } from "../core/types";
import { createCursor, focusNode, moveCursor, scanOperand } from "../core/cursor";
import type { CursorCommand, OperandDirection } from "../core/cursor";
import {
  buildBlank,
  buildChemistryExample,
  buildMechanicsExample,
  buildQuadratic,
  findNode,
  insertChild,
  makeNodeId,
  moveSibling,
  siblingGroups,
  removeNode,
  validateTreeInvariants,
  wrapChild,
} from "../core/tree";
import { validateDocument } from "../core/validate";
import type { HapticClass } from "../core/haptic";
import { hapticForNode } from "../core/haptic";
import type { AnnouncementMode, Register } from "../core/speech";
import { SPEECH_SPEED } from "../core/speech";
import type { Settings } from "./state";
import { DEFAULT_SETTINGS, equationScaleLabel, validateSettings } from "./state";
import { withArticle } from "../core/labels";
import { elementNameFor } from "../core/elements";
import {
  GLYPH_CONTAINERS,
  describeCursor,
  kindLabel,
  nodeLabel,
  nodeLabelInPlace,
  operandSlot,
  requiredSlotRecovery,
} from "./describe";
import { echoValue } from "../core/labels";
import { containerExitCue, siblingPositionCue } from "../core/boundary";
import { issueAnnouncement, stepIssue } from "./issue-nav";
import { pushEdit, takeEdit } from "./history";
import { undoGuidance } from "./value-draft";
import { validationChange } from "./validation-change";
import type { EditSnapshot } from "./history";

/**
 * Pure application model. The DOM layer owns speech, audio and storage; this
 * reducer owns tree/cursor/settings transitions and the exact announcement
 * text, so keyboard behaviour is testable without a browser.
 */

export type AppState = {
  tree: StaveTree;
  cursor: CursorState;
  settings: Settings;
  pack: PackId;
  /** Last announcement, for the mirror's speech line. */
  speechLine: string;
  /**
   * Bounded undo stack of pre-edit snapshots, oldest first. In-memory only and
   * never persisted: see src/ui/history.ts.
   */
  history: EditSnapshot[];
  /**
   * Bounded redo stack of post-edit snapshots, oldest first. Undo moves the
   * newest undo snapshot here; redo moves it back. Any new edit clears it (see
   * `remember`), so it can only ever hold the branch the author just stepped
   * back from. In-memory only; never persisted.
   */
  future: EditSnapshot[];
};

export type AppAction =
  | { type: "move"; command: CursorCommand }
  | { type: "deepest" }
  | { type: "scan-operand"; direction: OperandDirection }
  | { type: "go-to-issue"; direction: OperandDirection }
  | { type: "select"; nodeId: string }
  | { type: "insert"; kind: NodeKind; value?: string; pack?: PackId }
  | { type: "remove" }
  /**
   * Pass 122: swap the selected part with its previous or next sibling. Same
   * parent, same child count, same ids, so the edit cannot create a structural
   * error; it only changes reading order. Undoable like insert and remove.
   */
  | { type: "reorder"; direction: "earlier" | "later" }
  | { type: "set-value"; value: string; nodeId?: string }
  /**
   * Pass 245: a solver-found balance is one author action, so its several
   * coefficient edits must share one undo step. Values are validated as a
   * batch before any is stored; a bad id refuses the whole set.
   */
  | {
      type: "set-values";
      edits: { nodeId: string; value: string }[];
      /** Caller sentence describing the batch, spoken with undo guidance. */
      notice?: string;
    }
  | { type: "set-pack"; pack: PackId }
  | {
      type: "settings";
      patch: Partial<Settings>;
      /**
       * Optional caller-supplied sentence for this change. The settings
       * reducer normally speaks a six-fact readout ("Reading register
       * standard. Announcements ... Haptics ..."), which is right for the
       * settings panel but wrong for the V register key: V speaks its own
       * "Verbose register. <current node re-read>" line, and announcing twice
       * left the visible status showing the readout while the speech line and
       * the instructor mirror showed the cycle sentence. One field, one line,
       * so speech, status and mirror cannot disagree.
       */
      notice?: string;
    }
  | {
      type: "replace-tree";
      tree: StaveTree;
      cursorId?: string;
      pack?: PackId;
      settings?: Settings;
      /**
       * Pass 109: what the caller did to the document ("Storage cleared and the
       * quadratic demo restored."). A whole-document swap used to speak only the
       * cursor sentence, so the Reset button sounded like a plain move and the
       * instructor mirror never showed that the document had been replaced.
       */
      notice?: string;
    }
  | { type: "new-document"; pack?: PackId }
  | { type: "load-example"; example: "chemistry" | "mechanics" }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "dictate"; tree: StaveTree }
  | { type: "reset" };

export type Announcement = {
  text: string;
  nodeId: string;
  hapticClass: HapticClass | null;
};

export type AppTransition = {
  state: AppState;
  announcement: Announcement | null;
};

export type CreateAppOptions = {
  tree?: StaveTree;
  cursorId?: string;
  pack?: PackId;
  settings?: Partial<Settings>;
};

const PACK_LABELS: Record<PackId, string> = {
  algebra: "Algebra",
  chem: "Chemistry",
  mech: "Mechanics",
};

function safeSettings(settings?: Partial<Settings>): Settings {
  return settings ? validateSettings({ ...DEFAULT_SETTINGS, ...settings }) : { ...DEFAULT_SETTINGS };
}

export function createAppState(options: CreateAppOptions = {}): AppState {
  const tree = options.tree ?? buildQuadratic();
  const settings = safeSettings(options.settings);
  const cursor =
    options.cursorId && findNode(tree, options.cursorId)
      ? focusNode(tree, options.cursorId)
      : createCursor(tree);
  return {
    tree,
    cursor,
    settings,
    pack: options.pack ?? "algebra",
    speechLine: describeCursor(tree, cursor, settings.register),
    history: [],
    future: [],
  };
}

/** Kinds that accept authored children directly. */
const DIRECT_CONTAINERS: readonly NodeKind[] = ["Row", "Group", "Root", "Func"];

/**
 * Kinds that may wrap an operand and still read as that one operand.
 *
 * Pass 103: inserting a value kind while a numerator was selected wrapped the
 * numerator in the new node (`Term 7 { Term 5 }`). Every exporter emits a
 * term's own value immediately followed by its non-script children, so
 * `\frac{5}{1}` became `\frac{75}{1}`: the number the author typed and the
 * number the document held were different, and validation said nothing.
 * Structural kinds keep their own brackets, radical or argument list, so the
 * two operands stay apart on screen, in LaTeX, in MathML and in alt text.
 */
const WRAPPABLE_KINDS: readonly NodeKind[] = ["Frac", "Root", "Func", "Group"];

/**
 * Positional operand slots that a structural kind needs in order to keep its
 * meaning. A Frac's first child is the numerator and its second is the
 * denominator; removing one used to leave the survivor as child 0, which the
 * renderer and all three exporters then read as the numerator. Deleting the
 * numerator of 5/1 silently turned it into 1/blank and validation still said
 * "No structural errors". Removal of a required slot is now refused with a
 * recovery cue (Pass 31); the shape itself is unchanged. The slot table lives
 * in `describe.ts` (OPERAND_SLOTS) so refusal, speech, breadcrumb and the
 * rendered accessible name cannot drift apart (Pass 36).
 */

/**
 * Script kinds attach to a *base*, they do not become row siblings of it. The
 * fixture (`buildQuadratic`), both exporters and the renderer all agree that an
 * exponent lives in the base term's children: `Term x { Sup 2 }` exports
 * `<msup><mi>x</mi><mn>2</mn></msup>`. The editor instead appended the script
 * to the base's parent row, so "x, insert superscript" exported
 * `<msup><mrow></mrow><mn>2</mn></msup>` -- an exponent of nothing -- and
 * announced "exponent inserted into row" (measured, Pass 71). Every insertion
 * now names the base in speech and refuses instead of writing a shape the
 * exporters misread.
 *
 * Only `Term` carries scripts today: `mathmlForTerm` reads Sup/Sub/Charge from
 * a term's children, while `mathmlForVector` and the Group renderer would
 * export a script child as an ordinary following operand. Group/Vector bases
 * stay refused until their exporters are taught the same shape.
 */
const SCRIPT_BASES: readonly NodeKind[] = ["Term"];

type ScriptKind = "Sup" | "Sub" | "Charge";

const SCRIPT_WORDS: Record<ScriptKind, { name: string; noun: string }> = {
  Sup: { name: "superscript", noun: "an exponent" },
  Sub: { name: "subscript", noun: "a subscript" },
  Charge: { name: "charge", noun: "a charge" },
};

function scriptKindOf(kind: NodeKind): ScriptKind | null {
  return kind === "Sup" || kind === "Sub" || kind === "Charge" ? kind : null;
}

/** Short spoken noun for a script kind, used where the long label is too wordy. */
const SCRIPT_SPOKEN: Record<ScriptKind, string> = {
  Sup: "exponent",
  Sub: "subscript",
  Charge: "charge",
};

/**
 * Script children currently attached to a base (`Term x { Sup 2 }` -> the Sup).
 *
 * Pass 204: the value field could clear a base out from under its script.
 * Measured on the quadratic fixture -- select `term x`, commit an empty value
 * and the document read `<msup><mrow/><mn>2</mn></msup>` / `^{2}` /
 * "To the power of 2 minus ...", while `validateDocument` still reported no
 * issues, so E had nothing to jump to. The insert path already refuses to
 * build that shape ("an exponent of nothing", Pass 71), so the value field was
 * the last door onto it.
 */
function attachedScripts(tree: StaveTree, node: Node): Node[] {
  if (!SCRIPT_BASES.includes(node.kind)) return [];
  return node.children
    .map((id) => findNode(tree, id))
    .filter((child): child is Node => !!child && scriptKindOf(child.kind) !== null);
}

/** "the exponent 2" / "the exponent 2 and the subscript 1". */
function scriptPhrase(scripts: readonly Node[]): string {
  const parts = scripts.map((script) => {
    const value = script.value?.trim();
    return `the ${SCRIPT_SPOKEN[script.kind as ScriptKind]}${value ? ` ${value}` : ""}`;
  });
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Where a new sibling of the selected node should live. */
function insertionParent(tree: StaveTree, nodeId: string): string {
  const node = findNode(tree, nodeId);
  if (!node) return tree.root;
  if (DIRECT_CONTAINERS.includes(node.kind)) return node.id;
  // Frac/Sup/Sub own their argument slot; author inside it, not beside it.
  if (node.kind === "Frac" || node.kind === "Sup" || node.kind === "Sub") {
    return node.children[0] ?? node.id;
  }
  return node.parent ?? node.id;
}

type Scaffold = { tree: StaveTree; focusId: string };

/** Gives structural kinds the minimum children that make them editable. */
function scaffold(
  tree: StaveTree,
  parentId: string,
  kind: NodeKind,
  pack: PackId,
  existing = 0,
): Scaffold {
  const add = (childKind: NodeKind, value?: string): string => {
    const id = makeNodeId(tree, childKind);
    tree = insertChild(tree, parentId, { id, kind: childKind, pack, ...(value ? { value } : {}) });
    return id;
  };
  switch (kind) {
    case "Frac": {
      // `existing` counts argument slots the caller already filled (Pass 86:
      // wrapping an operand in a new fraction fills the numerator with it), so
      // scaffolding tops the fraction up to two operands instead of appending a
      // third one the renderer and every exporter would drop.
      if (existing === 1) {
        const denominator = add("Term", "1");
        return { tree, focusId: denominator };
      }
      const numerator = add("Term", "1");
      add("Term", "1");
      return { tree, focusId: numerator };
    }
    // Read `tree` only after `add` mutates it: an object literal evaluates its
    // properties left to right, so `{ tree, focusId: add(...) }` returned the
    // pre-scaffold tree and crashed focusNode with "unknown node".
    case "Sup": {
      const exponent = add("Term", "2");
      return { tree, focusId: exponent };
    }
    case "Sub": {
      const subscript = add("Term", "1");
      return { tree, focusId: subscript };
    }
    case "Root": {
      const radicand = add("Term", "x");
      return { tree, focusId: radicand };
    }
    case "Group": {
      const group = add("Row");
      return { tree, focusId: group };
    }
    case "Func": {
      const argument = add("Row");
      return { tree, focusId: argument };
    }
    default:
      return { tree, focusId: parentId };
  }
}

function transition(
  state: AppState,
  text: string,
  nodeId: string,
  hapticClass: HapticClass | null,
): AppTransition {
  return {
    state: { ...state, speechLine: text },
    announcement: { text, nodeId, hapticClass },
  };
}

function hapticClassFor(tree: StaveTree, nodeId: string): HapticClass | null {
  const node = findNode(tree, nodeId);
  return node ? (hapticForNode(node.kind)?.class ?? null) : null;
}

function patchSettings(current: Settings, patch: Partial<Settings>): Settings {
  const next: Settings = { ...current };
  // Validate each edited field on its own: an unknown value falls back to the
  // documented default instead of silently keeping stale state.
  if (patch.announcementMode !== undefined) {
    const mode: AnnouncementMode = validateSettings({ announcementMode: patch.announcementMode })
      .announcementMode;
    next.announcementMode = mode;
    next.speechMode = mode;
  } else if (patch.speechMode !== undefined) {
    const mode: AnnouncementMode = validateSettings({ speechMode: patch.speechMode }).speechMode;
    next.announcementMode = mode;
    next.speechMode = mode;
  }
  if (patch.register !== undefined) {
    const register: Register = validateSettings({ register: patch.register }).register;
    next.register = register;
  }
  if (patch.speechSpeed !== undefined) {
    // The clamp lives in one place (core/speech), so a persisted or patched
    // speed can never leave the range the control offers.
    next.speechSpeed = validateSettings({ speechSpeed: patch.speechSpeed }).speechSpeed;
  }
  if (patch.equationScale !== undefined) {
    // Same rule for the equation size: the control, the reducer and the stored
    // value share one clamp (ui/state), so a hand-sent 7 cannot outgrow it.
    next.equationScale = validateSettings({ equationScale: patch.equationScale }).equationScale;
  }
  if (patch.highContrast !== undefined) {
    next.highContrast = validateSettings({ highContrast: patch.highContrast }).highContrast;
  }
  if (patch.haptics !== undefined) {
    next.haptics = validateSettings({ haptics: patch.haptics }).haptics;
  }
  if (patch.reducedMotion !== undefined) {
    next.reducedMotion = validateSettings({ reducedMotion: patch.reducedMotion }).reducedMotion;
  }
  return next;
}

function countSubtree(tree: StaveTree, nodeId: string): number {
  let total = 0;
  const stack = [nodeId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    const node = findNode(tree, id);
    if (!node) continue;
    total += 1;
    stack.push(...node.children);
  }
  return total;
}

/**
 * Snapshot of the state an edit is about to replace. Only actions that can
 * change the document call this, so moving, selecting and preference changes
 * never inflate the stack.
 */
function remember(
  state: AppState,
  label: string,
  context: Pick<EditSnapshot, "pack" | "settings"> = {},
  afterCursorId: string = state.cursor.nodeId,
): Pick<AppState, "history" | "future"> {
  return {
    history: pushEdit(state.history, {
      tree: state.tree,
      cursorId: state.cursor.nodeId,
      label,
      afterCursorId,
      ...context,
    }),
    // A new edit replaces the undone branch it was made on, exactly as in a
    // conventional editor: keeping a redo that would overwrite the new edit
    // would be worse than losing it.
    future: [],
  };
}

/**
 * Applies one action and appends a one-line notice when that action changes
 * validation status. The notice rides on the same announcement as the edit, so
 * it cannot cancel the node speech it follows; a move that leaves validation
 * untouched adds nothing. See `validationChange`.
 */
export function reduce(state: AppState, action: AppAction): AppTransition {
  const before = validateDocument(state.tree);
  const result = reduceAction(state, action);
  const change = validationChange(before, validateDocument(result.state.tree));
  if (!change || !result.announcement) return result;
  const text = `${result.announcement.text} ${change.text}`;
  return {
    state: { ...result.state, speechLine: text },
    announcement: {
      ...result.announcement,
      text,
      hapticClass: change.severity === "error" ? "error" : result.announcement.hapticClass,
    },
  };
}

/**
 * Move announcement: the node sentence, prefixed by the container(s) the move
 * just left ("Left fraction. term x. depth 2, ..."). Only navigation is cued —
 * edits already announce what changed, and a jump (`select`) is not a walk, so
 * adding a boundary clause there would describe a path the author never took.
 * The cue is derived from the two node ids, never from the command name, so an
 * edge no-op, a sibling move inside the same container and a Tab that stays in
 * the same scope all stay silent.
 */
function moveAnnouncement(state: AppState, cursor: CursorState): string {
  const cue = containerExitCue(state.tree, state.cursor.nodeId, cursor.nodeId);
  const position = siblingPositionCue(state.tree, state.cursor.nodeId, cursor.nodeId);
  return `${cue}${position}${describeCursor(state.tree, cursor, state.settings.register)}`;
}

/** Applies one action. Never throws for user input; errors become announcements. */
function reduceAction(state: AppState, action: AppAction): AppTransition {
  switch (action.type) {
    case "move": {
      const cursor = moveCursor(state.tree, state.cursor, action.command);
      const node = findNode(state.tree, cursor.nodeId);
      const moved = cursor.nodeId !== state.cursor.nodeId;
      const base = moveAnnouncement(state, cursor);
      const edge = moved ? "" : " Already at the edge of this level.";
      return transition(
        { ...state, cursor },
        `${base}${edge}`,
        cursor.nodeId,
        node ? hapticClassFor(state.tree, node.id) : null,
      );
    }
    case "deepest": {
      // One press to the innermost point of the current part: the deepest
      // descendant, with ties going to the first in reading order. Descending
      // through moveCursor kept the per-level cost at six, so this jumps; the
      // announcement still reads the whole path, so orientation is not lost.
      const best = { id: state.cursor.nodeId, depth: state.cursor.depth };
      // Iterative pre-order: the same deepest node, ties to the first in
      // reading order. Recursion threw RangeError on a deeply nested restored
      // document, and reduce must never throw for user input.
      const seen = new Set<string>();
      const stack: Array<{ id: string; depth: number }> = [
        { id: state.cursor.nodeId, depth: state.cursor.depth },
      ];
      while (stack.length > 0) {
        const { id, depth } = stack.pop() as { id: string; depth: number };
        if (seen.has(id)) continue;
        seen.add(id);
        if (depth > best.depth) {
          best.id = id;
          best.depth = depth;
        }
        const children = findNode(state.tree, id)?.children ?? [];
        for (let index = children.length - 1; index >= 0; index -= 1) {
          stack.push({ id: children[index], depth: depth + 1 });
        }
      }
      const cursor = best.depth > state.cursor.depth ? focusNode(state.tree, best.id) : state.cursor;
      const node = findNode(state.tree, cursor.nodeId);
      const moved = cursor.nodeId !== state.cursor.nodeId;
      const base = moveAnnouncement(state, cursor);
      const edge = moved ? "" : " Already at the innermost point of this part.";
      return transition(
        { ...state, cursor },
        `${base}${edge}`,
        cursor.nodeId,
        node ? hapticClassFor(state.tree, node.id) : null,
      );
    }
    case "scan-operand": {
      const cursor = scanOperand(state.tree, state.cursor, action.direction);
      const node = findNode(state.tree, cursor.nodeId);
      const moved = cursor.nodeId !== state.cursor.nodeId;
      const base = moveAnnouncement(state, cursor);
      const edge = moved
        ? ""
        : ` Already at the ${action.direction === "next" ? "last" : "first"} operand.`;
      return transition(
        { ...state, cursor },
        `${base}${edge}`,
        cursor.nodeId,
        node ? hapticClassFor(state.tree, node.id) : null,
      );
    }
    case "go-to-issue": {
      const step = stepIssue(state.tree, state.cursor, validateDocument(state.tree), action.direction);
      if (!step) {
        return transition(
          state,
          "No issues to fix. Validation found nothing to jump to.",
          state.cursor.nodeId,
          null,
        );
      }
      return transition(
        { ...state, cursor: step.cursor },
        issueAnnouncement(state.tree, step),
        step.cursor.nodeId,
        step.stop.issue.severity === "error" ? "error" : null,
      );
    }
    case "select": {
      if (!findNode(state.tree, action.nodeId)) {
        return transition(state, "That node no longer exists.", state.cursor.nodeId, "error");
      }
      const cursor = focusNode(state.tree, action.nodeId);
      return transition(
        { ...state, cursor },
        describeCursor(state.tree, cursor, state.settings.register),
        cursor.nodeId,
        hapticClassFor(state.tree, cursor.nodeId),
      );
    }
    case "insert": {
      const script = scriptKindOf(action.kind);
      const selected = findNode(state.tree, state.cursor.nodeId);
      if (script) {
        const words = SCRIPT_WORDS[script];
        // Refuse rather than coerce: a script beside its base reads as an
        // exponent of nothing to every exporter, and silently rewriting the
        // selection to a different node would surprise the author mid-flow.
        if (!selected || !SCRIPT_BASES.includes(selected.kind)) {
          return transition(
            state,
            `A ${words.name} needs a base: select the term it belongs to, then insert the ${words.name}. Nothing was inserted.`,
            state.cursor.nodeId,
            "error",
          );
        }
        const existing = selected.children
          .map((childId) => findNode(state.tree, childId))
          .find((child) => child?.kind === script);
        if (existing) {
          return transition(
            state,
            `${capitalised(nodeLabel(selected))} already has ${words.noun}. Select it to change it, or remove it first. Nothing was inserted.`,
            existing.id,
            "error",
          );
        }
      }
      const parentId = script && selected ? selected.id : insertionParent(state.tree, state.cursor.nodeId);
      const parent = findNode(state.tree, parentId);
      // Pass 86: a fraction owns exactly two operand slots. Appending a third
      // child (what `insertionParent` used to do when a numerator or denominator
      // was selected) produced a node that `renderNode` — which reads
      // `const [top, bottom] = children` — and `toMathML`/`toLatex`/alt text all
      // dropped, so the author saw "5 over 1" while the tree held a new fraction,
      // validation warned "needs exactly a numerator and a denominator", and the
      // cursor targeted an element that did not exist. Wrap the selected operand
      // in its own slot instead: the value is preserved as the inner numerator
      // and the slot count stays valid.
      if (parent && parent.kind === "Frac" && parent.children.length >= 2) {
        const slot = selected ? operandSlot(state.tree, selected.id) : null;
        if (!selected || selected.parent !== parent.id || !slot) {
          return transition(
            state,
            `This fraction already has a numerator and a denominator. Select the numerator or the denominator, then insert the ${action.kind}. Nothing was inserted.`,
            state.cursor.nodeId,
            "error",
          );
        }
        if (!WRAPPABLE_KINDS.includes(action.kind)) {
          return transition(
            state,
            `${capitalised(withArticle(kindLabel(action.kind)))} cannot be placed beside the ${slot.slot} ${nodeLabel(selected)}: with no operation between them the two values would export as one run-together number. Change the ${slot.slot}'s value in the value field, or insert a fraction, root, function or group to nest it. Nothing was inserted.`,
            selected.id,
            "error",
          );
        }
        const wrapId = makeNodeId(state.tree, action.kind);
        const wrapPack = action.pack ?? state.pack;
        const wrapValue = action.value?.trim();
        let wrapped = wrapChild(state.tree, selected.id, {
          id: wrapId,
          kind: action.kind,
          pack: wrapPack,
          ...(wrapValue ? { value: wrapValue } : {}),
        });
        const filled = scaffold(wrapped, wrapId, action.kind, wrapPack, 1);
        wrapped = filled.tree;
        const cursor = focusNode(wrapped, filled.focusId);
        const inserted = findNode(wrapped, wrapId);
        const text = `${inserted ? capitalised(nodeLabel(inserted)) : action.kind} wrapped around the ${slot.slot} ${
          nodeLabel(selected)
        }. ${describeCursor(wrapped, cursor, state.settings.register)}`;
        return transition(
          {
            ...state,
            tree: wrapped,
            cursor,
            ...remember(
              state,
              `wrapped ${nodeLabel(selected)} in ${inserted ? nodeLabel(inserted) : action.kind}`,
              {},
              cursor.nodeId,
            ),
          },
          text,
          wrapId,
          hapticForNode(action.kind)?.class ?? null,
        );
      }
      const id = makeNodeId(state.tree, action.kind);
      const pack = action.pack ?? state.pack;
      const value = action.value?.trim();
      let tree = insertChild(state.tree, parentId, {
        id,
        kind: action.kind,
        pack,
        ...(value ? { value } : {}),
      });
      const scaffolded = scaffold(tree, id, action.kind, pack);
      tree = scaffolded.tree;
      const cursor = focusNode(tree, scaffolded.focusId);
      const inserted = findNode(tree, id);
      const what = inserted ? nodeLabel(inserted) : action.kind;
      const text = script
        ? `${capitalised(SCRIPT_WORDS[script].name)} inserted on ${
          parent ? nodeLabel(parent) : "the selected term"
        }. ${describeCursor(tree, cursor, state.settings.register)}`
        : `${what} inserted into ${
          parent ? nodeLabel(parent) : "the document"
        }. ${describeCursor(tree, cursor, state.settings.register)}`;
      return transition(
        {
          ...state,
          tree,
          cursor,
          ...remember(
            state,
            `inserted ${inserted ? nodeLabel(inserted) : action.kind}`,
            {},
            cursor.nodeId,
          ),
        },
        text,
        id,
        hapticForNode(action.kind)?.class ?? null,
      );
    }
    case "remove": {
      const node = findNode(state.tree, state.cursor.nodeId);
      if (!node) {
        return transition(state, "Nothing is selected to remove.", state.cursor.nodeId, "error");
      }
      if (node.parent === null) {
        return transition(
          state,
          "The root row cannot be removed. Select a child node and try again.",
          node.id,
          "error",
        );
      }
      const required = operandSlot(state.tree, node.id);
      if (required) {
        return transition(
          state,
          `The ${required.slot} is required in a ${required.parentLabel}. Nothing was removed. ${requiredSlotRecovery(required, "refusal")}`,
          node.id,
          "error",
        );
      }
      const parentId = node.parent;
      const descendants = countSubtree(state.tree, node.id) - 1;
      const label = nodeLabel(node);
      const tree = removeNode(state.tree, node.id);
      const cursor = focusNode(tree, parentId);
      const detail = descendants > 0 ? ` and ${descendants} nested node${descendants === 1 ? "" : "s"}` : "";
      return transition(
        { ...state, tree, cursor, ...remember(state, `removed ${label}`, {}, cursor.nodeId) },
        `Removed ${label}${detail}. Press U to undo. ${describeCursor(tree, cursor, state.settings.register)}`,
        node.id,
        null,
      );
    }
    case "reorder": {
      // Pass 122: change the order of two existing parts without removing and
      // retyping either of them. The move exchanges whole groups inside one
      // parent (an operator travels with the term that follows it), so the
      // child count, every parent link and every id survive untouched: it can
      // never turn a valid document into an invalid one, it only changes what
      // is read first.
      const node = findNode(state.tree, state.cursor.nodeId);
      if (!node) {
        return transition(state, "Nothing is selected to move.", state.cursor.nodeId, "error");
      }
      const label = nodeLabel(node);
      if (node.parent === null) {
        return transition(
          state,
          `The ${label} is the whole document, so it has nothing to move past. Select a part inside it and try again.`,
          node.id,
          "error",
        );
      }
      if (node.kind === "Op") {
        // An operator is not a group of its own: it travels with the part that
        // follows it. Moving it alone would leave the row with a dangling
        // symbol, so name the part to select instead.
        const parentId = node.parent;
        const siblings = parentId ? findNode(state.tree, parentId)?.children ?? [] : [];
        const after = siblings[siblings.indexOf(node.id) + 1];
        const afterNode = after ? findNode(state.tree, after) : undefined;
        return transition(
          state,
          afterNode
            ? `An operator travels with the part after it, so it cannot move alone. Select ${nodeLabelInPlace(
                state.tree,
                afterNode,
              )} and press , or . to move the two together. Nothing moved.`
            : "This operator has no part after it to travel with. Nothing moved.",
          node.id,
          "error",
        );
      }
      const parent = findNode(state.tree, node.parent);
      const groups = parent ? siblingGroups(state.tree, parent.id) : [];
      const from = groups.findIndex((group) => group.includes(node.id));
      const to = from + (action.direction === "earlier" ? -1 : 1);
      const neighbourGroup = to >= 0 && to < groups.length ? groups[to] : null;
      // A script is bound to its base by kind, not by position. Swapping it
      // beside the base it belongs to would leave the same structure but an
      // order no exporter or author expects ("exponent 2 before term x"), so
      // the move is refused in words that name the value field instead.
      const neighbour = neighbourGroup ? findNode(state.tree, neighbourGroup[neighbourGroup.length - 1]) : undefined;
      const scriptNode =
        scriptKindOf(node.kind) || (neighbour && scriptKindOf(neighbour.kind))
          ? scriptKindOf(node.kind)
            ? node
            : neighbour
          : null;
      if (scriptNode) {
        const words = SCRIPT_WORDS[scriptNode.kind as ScriptKind];
        return transition(
          state,
          `A ${words.name} stays attached to its base; it cannot be reordered. Select the ${words.name} and press F to change its value, or remove it. Nothing moved.`,
          node.id,
          "error",
        );
      }
      if (!neighbour) {
        const edge = action.direction === "earlier" ? "first" : "last";
        const where = parent ? nodeLabel(parent) : "row";
        return transition(
          state,
          `${capitalised(label)} is already the ${edge} part of the ${where}. Nothing moved.`,
          node.id,
          hapticClassFor(state.tree, node.id),
        );
      }
      const before = nodeLabelInPlace(state.tree, node);
      const other = nodeLabelInPlace(state.tree, neighbour);
      const tree = moveSibling(state.tree, node.id, action.direction);
      if (tree === state.tree) {
        return transition(state, "Nothing moved.", node.id, hapticClassFor(state.tree, node.id));
      }
      const cursor = focusNode(tree, node.id);
      const place = action.direction === "earlier" ? "before" : "after";
      return transition(
        { ...state, tree, cursor, ...remember(state, `moved ${label} ${action.direction}`, {}, cursor.nodeId) },
        `Moved ${before} ${place} ${other}. Press U to undo. ${describeCursor(tree, cursor, state.settings.register)}`,
        node.id,
        hapticClassFor(tree, node.id),
      );
    }
    case "set-value": {
      const targetId = action.nodeId ?? state.cursor.nodeId;
      const node = findNode(state.tree, targetId);
      if (!node) {
        return transition(state, "No node is selected to edit.", state.cursor.nodeId, "error");
      }
      const updated = { ...node };
      const trimmed = action.value.trim();
      const previous = node.value?.trim() ?? "";
      // Pass 55: a commit that changes nothing is not an edit. Recording it
      // pushed a no-op undo step (U then appeared to do nothing) and cleared the
      // redo branch the author had just stepped back from. Measured before the
      // fix: select term 6, press Enter in the value field, then U -> "Undone:
      // changed term 6 to 6" with an identical tree, and any redo was gone.
      if (trimmed === previous) {
        const unchanged = trimmed
          ? `${nodeLabel(node)}. Value is already ${echoValue(trimmed)}.`
          : `${nodeLabel(node)} has no value to clear.`;
        return transition(
          { ...state, cursor: focusNode(state.tree, targetId) },
          `${unchanged} Nothing was changed.`,
          targetId,
          hapticClassFor(state.tree, targetId),
        );
      }
      // Pass 127: the value field could blank an operand the removal path
      // refuses to remove. Measured: select the denominator of the quadratic's
      // fraction and commit an empty value; the export read
      // `x^{2}-x\frac{5}{}+6=0` while validation reported "No issues to fix",
      // so E had nothing to jump to and the empty slot shipped silently.
      const requiredSlot = trimmed ? null : operandSlot(state.tree, targetId);
      if (requiredSlot) {
        return transition(
          state,
          `The ${requiredSlot.slot} is required in a ${requiredSlot.parentLabel}, so its value was not cleared. It is still ${previous}. Type a new value. ${requiredSlotRecovery(requiredSlot, "refusal")}`,
          targetId,
          "error",
        );
      }
      // Pass 204: same class as the required-slot refusal above, one level up.
      // A script is drawn from its base, so blanking the base leaves the script
      // floating: the quadratic's `x^2` became `<msup><mrow/><mn>2</mn></msup>`
      // ("To the power of 2") with no validation issue to flag it.
      const scripts = attachedScripts(state.tree, node);
      if (!trimmed && scripts.length) {
        const phrase = scriptPhrase(scripts);
        return transition(
          state,
          `${capitalised(nodeLabel(node))} is the base that ${phrase} attaches to, so its value was not cleared. It is still ${echoValue(previous)}. Type a new base value, or select ${phrase} and remove that instead.`,
          targetId,
          "error",
        );
      }
      // Pass 156: a group's brackets and a root's radical sign are drawn by the
      // container, and every exporter reads the content from the children. A
      // value committed here is drawn in place of that glyph and is exported
      // nowhere, so it is refused before anything is stored. Clearing is still
      // allowed, so a tree that arrived with such a value can be repaired.
      // Pass 175: the fraction joined the table. Its value was not drawn even in
      // the wrong place -- renderer, MathML, LaTeX, alt text and graph all read
      // the children -- yet the commit announced "Value set to 9" and spent an
      // undo step, so the one edit the author could not see was also the one
      // edit undo had to take back.
      const containerGlyph = GLYPH_CONTAINERS[node.kind];
      if (trimmed && containerGlyph) {
        const label = kindLabel(node.kind);
        // Pass 175: a fraction drops the value outright instead of drawing it,
        // so the table carries the consequence sentence per kind; the default
        // below is the pass-156 wording for a glyph the value would replace.
        const consequence =
          containerGlyph.fate ??
          `so a value here would replace ${containerGlyph.replaces} and be exported nowhere`;
        return transition(
          state,
          `The ${label} draws its own ${containerGlyph.glyph} and takes its ${containerGlyph.content} from the parts inside it, ${consequence}. ${
            previous ? `It is still ${echoValue(previous)}. ` : ""
          }Set the value on a part inside the ${label} instead.`,
          targetId,
          "error",
        );
      }
      if (trimmed) updated.value = trimmed;
      else delete updated.value;
      const tree = { ...state.tree, nodes: { ...state.tree.nodes, [targetId]: updated } };
      const cursor = focusNode(tree, targetId);
      // Pass 22: a value commit is undoable, but the old line said nothing about
      // it, so the most common edit was the only destructive one with no way out.
      // Pass 204: changing a base that carries a script used to sound like a
      // plain term edit ("term y. Value set to y.") while the export still read
      // `y^{2}`. Naming the script that survived keeps speech and export agreed.
      const kept =
        trimmed && scripts.length
          ? ` ${capitalised(scriptPhrase(scripts))} ${scripts.length === 1 ? "stays" : "stay"} attached.`
          : "";
      // F137-1: a chemistry term that is exactly one element symbol speaks the
      // element name on commit, so typing `Fe` and pressing Enter says "iron"
      // rather than only echoing the glyph. Exact case matters: `Co` is cobalt,
      // while `CO` is a formula and gets no element name here.
      const element =
        updated.pack === "chem" && updated.kind === "Term" && trimmed
          ? elementNameFor(trimmed)
          : null;
      const valueSpeech = `${echoValue(trimmed)}${element ? `, ${element}` : ""}`;
      const text = trimmed
        ? `${nodeLabel(updated)}. Value set to ${valueSpeech}.${kept} ${undoGuidance()}`
        : `${nodeLabel(updated)}. Value cleared. ${undoGuidance()}`;
      return transition(
        {
          ...state,
          tree,
          cursor,
          ...remember(
            state,
            // The label names the value the edit replaced, not the new one: the
            // old label read "changed term 7 to 7" after six -> seven, so undo
            // and redo reported an edit that never happened (Pass 55).
            trimmed
              ? `changed ${nodeLabel(node)} to ${echoValue(trimmed)}`
              : `cleared the value of ${nodeLabel(node)}`,
            {},
            cursor.nodeId,
          ),
        },
        text,
        targetId,
        hapticClassFor(tree, targetId),
      );
    }
    case "set-values": {
      const seen = new Set<string>();
      const updates: { id: string; node: Node; trimmed: string }[] = [];
      for (const edit of action.edits) {
        if (seen.has(edit.nodeId)) {
          return transition(state, "A coefficient was repeated in one balance edit, so nothing was changed.", state.cursor.nodeId, "error");
        }
        seen.add(edit.nodeId);
        const node = findNode(state.tree, edit.nodeId);
        if (!node) {
          return transition(state, "A coefficient in this balance no longer exists, so nothing was changed.", state.cursor.nodeId, "error");
        }
        const trimmed = edit.value.trim();
        if (trimmed === "") {
          return transition(
            state,
            `${nodeLabel(node)} cannot be cleared by a balanced set, so nothing was changed.`,
            edit.nodeId,
            "error",
          );
        }
        const containerGlyph = GLYPH_CONTAINERS[node.kind];
        if (containerGlyph) {
          return transition(
            state,
            `The ${kindLabel(node.kind)} cannot hold a coefficient, so nothing was changed.`,
            edit.nodeId,
            "error",
          );
        }
        if ((node.value ?? "").trim() === trimmed) continue;
        updates.push({ id: edit.nodeId, node, trimmed });
      }
      if (updates.length === 0) {
        return transition(
          state,
          action.notice?.trim()
            ? `${action.notice.trim()} Nothing was changed.`
            : "Those coefficient values were already set. Nothing was changed.",
          state.cursor.nodeId,
          hapticClassFor(state.tree, state.cursor.nodeId),
        );
      }
      const nodes = { ...state.tree.nodes };
      for (const update of updates) nodes[update.id] = { ...update.node, value: update.trimmed };
      const tree = { ...state.tree, nodes };
      const cursor = focusNode(tree, updates[0]!.id);
      const label =
        action.notice?.trim() ||
        `changed ${updates.length} coefficient${updates.length === 1 ? "" : "s"}`;
      return transition(
        {
          ...state,
          tree,
          cursor,
          ...remember(state, label, {}, cursor.nodeId),
        },
        `${label} ${undoGuidance()}`,
        cursor.nodeId,
        hapticClassFor(tree, cursor.nodeId),
      );
    }
    case "set-pack": {
      const settings = state.settings;
      return transition(
        { ...state, pack: action.pack, settings },
        `Lexicon changed to ${PACK_LABELS[action.pack]}. Existing nodes keep their own pack.`,
        state.cursor.nodeId,
        null,
      );
    }
    case "settings": {
      const settings = patchSettings(state.settings, action.patch);
      const speed =
        settings.speechSpeed === SPEECH_SPEED.default
          ? "normal"
          : `${settings.speechSpeed.toFixed(1)} times`;
      // A speed tweak speaks only the new speed, so the author hears the rate
      // change immediately instead of a six-fact readout on every arrow step.
      const onlySpeed = Object.keys(action.patch).every((key) => key === "speechSpeed");
      // Equation size is the other control the author steps through; it speaks
      // its own value so dragging the slider does not read out every setting.
      const onlyScale = Object.keys(action.patch).every((key) => key === "equationScale");
      const onlyContrast = Object.keys(action.patch).every((key) => key === "highContrast");
      // A caller sentence wins when it carries words; blank or non-string
      // notices are ignored rather than silencing the status line.
      const notice =
        typeof action.notice === "string" && action.notice.trim() !== "" ? action.notice : null;
      const text =
        notice ??
        (onlySpeed
          ? `Speech speed ${speed}.`
          : onlyScale
            ? `Equation size ${equationScaleLabel(settings.equationScale)}.`
            : onlyContrast
              ? `High contrast ${settings.highContrast ? "on" : "off"}.`
              : `Reading register ${settings.register}. Announcements ${settings.announcementMode}. Speech speed ${speed}. Haptics ${
              settings.haptics ? "on" : "off"
            }. Reduced motion ${settings.reducedMotion ? "on" : "off"}.`);
      return transition({ ...state, settings }, text, state.cursor.nodeId, null);
    }
    case "replace-tree": {
      if (!validateTreeInvariants(action.tree).ok) {
        return transition(state, "That saved document is structurally invalid.", state.cursor.nodeId, "error");
      }
      const settings = action.settings ? safeSettings(action.settings) : state.settings;
      const cursor =
        action.cursorId && findNode(action.tree, action.cursorId)
          ? focusNode(action.tree, action.cursorId)
          : createCursor(action.tree);
      // A rejected replacement returns above, so a caller-supplied notice can
      // never describe a swap that did not happen.
      const notice = action.notice?.trim() ? `${action.notice.trim()} ` : "";
      return transition(
        {
          ...state,
          tree: action.tree,
          cursor,
          settings,
          pack: action.pack ?? state.pack,
          // Whole-document replacement (the Reset button) is the most
          // destructive action, so it is undoable like any other edit.
          ...remember(
            state,
            "the document was replaced",
            { pack: state.pack, settings: state.settings },
            cursor.nodeId,
          ),
        },
        `${notice}${describeCursor(action.tree, cursor, settings.register)} Press U to undo.`,
        cursor.nodeId,
        hapticClassFor(action.tree, cursor.nodeId),
      );
    }
    case "undo": {
      const { entry, rest } = takeEdit(state.history);
      if (!entry) {
        return transition(
          state,
          "Nothing to undo. No earlier edit is available in this session.",
          state.cursor.nodeId,
          null,
        );
      }
      const tree = entry.tree;
      const cursor = findNode(tree, entry.cursorId)
        ? focusNode(tree, entry.cursorId)
        : createCursor(tree);
      // A replaced document also carries the lexicon and reading preferences it
      // was authored under; ordinary edits leave the current settings alone.
      const pack = entry.pack ?? state.pack;
      const settings = entry.settings ?? state.settings;
      const remaining =
        rest.length === 0
          ? " No earlier edit is left to undo."
          : ` ${rest.length} earlier edit${rest.length === 1 ? "" : "s"} can still be undone.`;
      // Keep the state the undo replaces so Y can return to it. A whole-document
      // replacement also owns the lexicon and settings it installed; an ordinary
      // edit does not, so a pack switch between U and Y survives the redo.
      const future = pushEdit(state.future, {
        tree: state.tree,
        // Redo must land where the edit landed, not where this undo happened to
        // leave the cursor: after two undos `state.cursor` is the pre-edit
        // position of the *earlier* edit (Pass 151).
        cursorId: entry.afterCursorId ?? state.cursor.nodeId,
        label: entry.label,
        // The state Y replaces is the pre-edit one, so a following U returns
        // the author to the place they undid from.
        afterCursorId: state.cursor.nodeId,
        ...(entry.pack === undefined
          ? {}
          : { pack: state.pack, settings: state.settings }),
      });
      const text = `Undone: ${entry.label}. ${describeCursor(
        tree,
        cursor,
        settings.register,
      )}${remaining} Press Y to redo.`;
      return transition(
        { ...state, tree, cursor, pack, settings, history: rest, future },
        text,
        cursor.nodeId,
        hapticClassFor(tree, cursor.nodeId),
      );
    }
    case "redo": {
      const { entry, rest } = takeEdit(state.future);
      if (!entry) {
        return transition(
          state,
          "Nothing to redo. No edit has been undone in this session.",
          state.cursor.nodeId,
          null,
        );
      }
      const tree = entry.tree;
      const cursor = findNode(tree, entry.cursorId)
        ? focusNode(tree, entry.cursorId)
        : createCursor(tree);
      const pack = entry.pack ?? state.pack;
      const settings = entry.settings ?? state.settings;
      const remaining =
        rest.length === 0
          ? " Nothing is left to redo."
          : ` ${rest.length} more edit${rest.length === 1 ? "" : "s"} can still be redone.`;
      const text = `Redone: ${entry.label}. ${describeCursor(
        tree,
        cursor,
        settings.register,
      )}${remaining}`;
      // Redo is itself undoable: the state it replaces goes back on the undo
      // stack under the same label, so U and Y toggle one edit indefinitely.
      const history = pushEdit(state.history, {
        tree: state.tree,
        cursorId: state.cursor.nodeId,
        label: entry.label,
        // U after Y returns to the redo target, so U/Y keep toggling one edit.
        afterCursorId: cursor.nodeId,
        ...(entry.pack === undefined
          ? {}
          : { pack: state.pack, settings: state.settings }),
      });
      return transition(
        { ...state, tree, cursor, pack, settings, history, future: rest },
        text,
        cursor.nodeId,
        hapticClassFor(tree, cursor.nodeId),
      );
    }
    case "load-example": {
      // Feature discovery (Pass 98): the chemistry lexicon had an empty start
      // (C) and the algebra demo, but no document in its own vocabulary. A
      // student who picked Chemistry still had to author a whole reaction
      // before charge or atom-balance feedback could say anything. This loads
      // 2H2 + O2 -> 2H2O from the fixture in core/tree.ts: same node kinds,
      // same validation, undoable like every other whole-document change.
      // Pass 107: the same on-ramp for mechanics. The `mech` pack, its palette
      // and the mass guard all shipped, but no document in that vocabulary
      // existed, so A15 could only be reached by typing "0 kg" into the algebra
      // demo. Loading is undoable and announced like the chemistry example.
      if (action.example === "mechanics") {
        const tree = buildMechanicsExample();
        const cursor = createCursor(tree);
        const text =
          "Mechanics example loaded: m equals 2 kilograms. Edit the 2 to 0 or a negative number to hear the simulation guard; it warns without blocking the edit. Press W to read the equation or U to undo.";
        return transition(
          {
            ...state,
            tree,
            cursor,
            pack: "mech",
            ...remember(
              state,
              "loaded the mechanics example",
              { pack: state.pack, settings: state.settings },
              cursor.nodeId,
            ),
          },
          text,
          cursor.nodeId,
          null,
        );
      }
      const tree = buildChemistryExample();
      const cursor = createCursor(tree);
      const text =
        "Chemistry example loaded: 2 H 2 plus O 2 yields 2 H 2 O, which is already atom-balanced. Press W to read the whole equation or U to undo.";
      return transition(
        {
          ...state,
          tree,
          cursor,
          pack: "chem",
          ...remember(
            state,
            "loaded the chemistry example",
            { pack: state.pack, settings: state.settings },
            cursor.nodeId,
          ),
        },
        text,
        cursor.nodeId,
        null,
      );
    }
    case "new-document": {
      // Feature discovery (Pass 26): starting a new equation. Reset restores
      // the quadratic demo; there was no way to reach an empty document, and
      // the root row cannot be removed, so authoring anything but a quadratic
      // meant deleting the demo node by node. The lexicon and reading settings
      // stay as they are, and the replacement is undoable like Reset.
      const pack = action.pack ?? state.pack;
      const tree = buildBlank(pack);
      const cursor = createCursor(tree);
      const text = `New empty equation in the ${PACK_LABELS[pack]} lexicon. Insert a term or choose a palette symbol to begin. Press U to undo.`;
      return transition(
        {
          ...state,
          tree,
          cursor,
          pack,
          ...remember(
            state,
            "started a new equation",
            { pack: state.pack, settings: state.settings },
            cursor.nodeId,
          ),
        },
        text,
        cursor.nodeId,
        null,
      );
    }
    case "dictate": {
      const tree = action.tree;
      const cursor = createCursor(tree);
      return transition(
        { ...state, tree, cursor, pack: "algebra", ...remember(state, "enter an equation", {}, cursor.nodeId) },
        "Quadratic entered. Press U to undo.", cursor.nodeId, null
      );
    }
    case "reset": {
      const tree = buildQuadratic();
      const cursor = createCursor(tree);
      const text = `Document reset to the quadratic demo. Press U to undo. ${describeCursor(
        tree,
        cursor,
        state.settings.register,
      )}`;
      return transition(
        { ...state, tree, cursor, pack: "algebra", ...remember(state, "reset the document", {}, cursor.nodeId) },
        text,
        cursor.nodeId,
        null,
      );
    }
    default: {
      const never: never = action;
      throw new Error(`unhandled action: ${String(never)}`);
    }
  }
}

/** Validation for the current document, surfaced as a non-blocking status line. */
export function reportFor(state: AppState) {
  return validateDocument(state.tree);
}
