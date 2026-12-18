import "./style.css";
import { setupVoice, type VoiceControl } from "./ui/voice";
import { toolsDisclosure } from "./ui/tools-disclosure";
import { escapeStopsVoiceLoop } from "./ui/escape-exits-listening";
import { bindControlSpeech } from "./ui/control-speech";
import {
  createStaveRouter,
  loadCachedManimManifest,
  serverSpeak,
  serverTranscribe,
  serverVoiceReady,
} from "./ui/model-setup";
import { createServerTtsProvider } from "./ui/voice-server";
import { bindTutorPanel } from "./ui/tutor-panel";
import { createTutorBrain } from "./ui/tutor-agent";
import type { VoiceCommand } from "./ui/commands";
import { visualFactory } from "./ui/visual-factory";
import { manimClips, validateManifest, type ClipManifest, type ManimClip } from "./ui/manim-clips";
import { manimClipForText as matchManimClip } from "./ui/manim-clip-match";
import { createPlotWiring } from "./ui/jsxgraph-visual";
import { chooseVisual, visualLabelFor } from "./ui/visual-choice";
import { plainText, spokenLine, spokenLineSync, textAlternative } from "./ui/speech-format";
// Pass 30 (marker: mathcat-client): equation speech prefers server MathCAT and
// falls back to the local reader when the server or input is not usable.
import { createTeachingLoop } from "./ui/teaching-loop";
// Pass 46 (marker: wire-a2ui-lesson): every tutor reply is rendered as the
// accessible A2UI lesson surface (#lesson-surface) in the workspace.
import { mountLessonSurface } from "./ui/lesson-surface";
import { voiceLoop, type VoiceLoopDeps } from "./ui/voice-loop";
import { ORB_ISLAND_CONTROL_SELECTOR, relayOrbA11y } from "./ui/orb-island-a11y";
import { resolveSpeechSpeedCommand } from "./ui/commands";
import { createAppState, reduce, reportFor } from "./ui/app";
import type { AppAction, AppState } from "./ui/app";
import {
  describeCursor,
  filterHelpRows,
  helpFilterSummary,
  helpRows,
  registerCycleAnnouncement,
  nodeLabel,
  operandSlot,
  positionChain,
  requiredSlotRecovery,
  describeSurroundings,
  severityCounts,
  validationState,
  validationSummary,
  valueEditorPrompt,
} from "./ui/describe";
import { historyPreview } from "./ui/history";
import {
  INSERTABLE_KINDS,
  PACK_OPTIONS,
  GRAPH_FALLBACK_NOTICE,
  REGISTER_OPTIONS,
  SPEECH_MODE_OPTIONS,
  axisPositions,
  buildGraphModel,
  coordinateTable,
  equationCaption,
  formatExact,
  hapticClassLabel,
  mirrorSnapshotModel,
  projectPoint,
  rowSpeech,
  seriesPath,
  xAtPlotPixel,
} from "./ui/view";
import type {
  CoordinateTableRow,
  GraphModel,
  MirrorSnapshot,
  Option,
  Size,
  Viewport,
} from "./ui/view";
import type { QuadraticCoefficients } from "./ui/graph";
import type { PiecewiseBreakpoint } from "./ui/piecewise";
import {
  PIECEWISE_DEMO,
  openEndNote,
  piecewiseFallback,
  piecewiseGraphModel,
  PIECEWISE_VERTEX_REFUSAL,
  piecewiseTableRows,
} from "./ui/piecewise";
import {
  QUADRATIC_DEMO,
  graphPointSpeech,
  graphRegion,
  isBlankEquation,
  nearestSampleIndex,
  pickGraphSample,
  stepNamedPoint,
  traceTarget,
} from "./ui/graph";
import { appendGraphFrame, graphFrame, pointStructure, summarizeQuadratic } from "./ui/summary";
import { GraphChangeWatch } from "./ui/graph-change";
import {
  PROBE_EMPTY,
  PROBE_PIECEWISE,
  parseProbeX,
  probeMarker,
  probeQuadratic,
} from "./ui/evaluate";
import type { ProbeResult } from "./ui/evaluate";
import {
  HEIGHT_EMPTY,
  HEIGHT_HINT,
  HEIGHT_PIECEWISE,
  parseHeight,
  solveForHeight,
} from "./ui/inverse";
import type { HeightSolution } from "./ui/inverse";
import type { CoordinateRow, GraphPoint } from "./ui/graph";
import { landmarkCue, landmarkPhrase, vertexCueLine } from "./ui/landmark";
import { paletteShortcut, searchableSymbolsFor, symbolAtSlot, symbolsFor } from "./ui/lexicon";
import {
  SYMBOL_RESULT_LIMIT,
  searchSymbols,
  symbolSearchSummary,
  visibleSymbols,
} from "./ui/symbol-search";
import {
  INSERT_PARTS,
  partSearchSummary,
  searchParts,
  type InsertPart,
} from "./ui/insert-search";
import type { PaletteSymbol } from "./ui/lexicon";
import { markSelection, renderMath, syncActiveDescendant } from "./ui/math";
import { Presenter } from "./ui/present";
import { SPEECH_SPEED, nextRegister } from "./core/speech";
import {
  expressionExit,
  isFormControlTarget,
  isTextEntryTarget,
  quickSymbolSlot,
  shortcutForEvent,
} from "./ui/keys";
import {
  createDisabledFocusRescue,
  createFocusReturn,
  isTabStop,
  modalTabTarget,
} from "./ui/focus-return";
import { FIND_RESULT_LIMIT, findParts, findResultPath, findSummary } from "./ui/find";
import {
  OUTLINE_LIMIT,
  outlineRowIndent,
  outlineRowName,
  outlineRowText,
  outlineRows,
  outlineSummary,
  outlineTotal,
  type OutlineRow,
} from "./ui/outline";
import { commitValueField, leaveValueField } from "./ui/value-draft";
import { nudgeValue } from "./ui/nudge";
import type { Shortcut } from "./ui/keys";
import {
  MIRROR_HEARTBEAT_MS,
  MIRROR_LIVE_TEXT,
  MIRROR_UNREADABLE_TEXT,
  MirrorBridge,
  MirrorLivenessClock,
  hideStudentSurface,
  mirrorStaleText,
  mirrorTreeKey,
  setTextIfChanged,
} from "./ui/mirror";
import {
  MIRROR_CHANNEL,
  clampEquationScale,
  createMirrorMessage,
  equationScaleLabel,
  loadState,
  parkUnreadableDocument,
  resetState,
  saveState,
  unreadableDocumentNotice,
} from "./ui/state";
import type { MirrorMessage, StorageLike } from "./ui/state";
import {
  NO_DELTA_GAIN,
  compileEarcon,
  compileSeries,
  compileSignAwareSeries,
  coordinateSpeech,
  pitchOfPoint,
  pitchScaleFor,
} from "./core/sonify";
import {
  BALANCE_CUE,
  BALANCE_CUE_REFUSAL,
  BALANCE_CUE_UNREADABLE,
  balanceCueFor,
  balanceReadoutFor,
} from "./core/balance-cue";
import {
  CHEMISTRY_STUDIO_REFUSAL,
  CHEMISTRY_STUDIO_REFUSAL_VERDICT,
  balanceProposal,
  chemistryStudioFor,
  coefficientRefusal,
  moleculeMap,
  moleculeMapAtomLabel,
  moleculeMapFocusTarget,
  speciesPhrase,
  stepCoefficient,
} from "./core/chemistry-studio";
import type { ChemistrySpecies, MoleculeMapAtom } from "./core/chemistry-studio";
import { createMoleculeViewer } from "./ui/molecule";
import { createMotionStage } from "./ui/motion";
import { formatNumber, PHYSICS_STUDIO, physicsStudioFor } from "./core/physics-studio";
import { authoredMassQuantities } from "./core/validate";
import {
  bindSpokenPhysicsControls,
  buildPracticeQuestion,
  checkPracticeAnswer,
  massValueForNode,
  parseSpokenPhysicsUtterance,
  spokenPhysicsExplanation,
  spokenSecondsRefusal,
  type SpokenPractice,
} from "./ui/spoken-physics";
import {
  balanceSentence,
  bindSpokenChemistryControls,
  buildChemistryQuiz,
  checkChemistryAnswer,
  describeAtomAt,
  describeShapeSentence,
  describeSpeciesSentence,
  hintSentence,
  nextAtomPosition,
  parseSpokenChemistryUtterance,
  type SpokenChemistryQuiz,
} from "./ui/spoken-chemistry";
import { bindFluidSpeechControls, parseFluidSpeechInput, type FluidSpeechIntent } from "./ui/fluid-speech";
import type { PhysicsMode, PhysicsSolution } from "./core/physics-studio";

import { exportTree } from "./core/export";
import type { ExportOptions } from "./core/export";
import { exportForScope, scopePrefix } from "./ui/export-scope";
import type { ExportScope } from "./ui/export-scope";
import { readWholeEquation } from "./ui/read-all";
import { readFocusedPart } from "./ui/read-part";
import { partComplexity } from "./ui/complexity";
import { detectHapticSupport } from "./core/haptic";
import { findNode } from "./core/tree";
import { focusNode, traversalOrder } from "./core/cursor";

/**
 * DOM shell for STAVE. All cognition (tree edits, speech, sonification,
 * haptics, validation) lives in src/core and src/ui modules; this file only
 * binds those functions to accessible controls. No network is used anywhere:
 * the instructor mirror is a local BroadcastChannel and speech is the OS
 * speech synthesiser.
 */

const SVG_NS = "http://www.w3.org/2000/svg";

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`STAVE: missing #${id}`);
  return node as T;
}

function svgNode(name: string): SVGElement {
  return document.createElementNS(SVG_NS, name);
}

function localStore(): StorageLike | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function isMirrorWindow(): boolean {
  try {
    return new URLSearchParams(window.location.search).get("mirror") === "1";
  } catch {
    return false;
  }
}

function hideForMirror(): void {
  // Student chrome is hidden, inert and out of the accessibility tree; see
  // `hideStudentSurface` for why `hidden` alone was not enough.
  hideStudentSurface(document);
  const mirror = el<HTMLElement>("mirror-window");
  mirror.hidden = false;
  document.title = "STAVE — instructor mirror (read only)";
  try {
    mirror.focus({ preventScroll: true });
  } catch {
    // Older engines without programmatic focus still get the read-only view.
  }
}

/**
 * Liveness of the received stream. The student publishes a heartbeat every
 * 800 ms while its page is visible, so prolonged silence is evidence the mirror
 * is no longer showing the student's current document.
 */
const mirrorLiveness = new MirrorLivenessClock();

/** Last document body rendered here, so an idle heartbeat rebuilds nothing. */
let lastMirrorTreeKey: string | null = null;

/** Renders one received mirror message into the read-only second window. */
function renderMirrorWindow(message: MirrorMessage): void {
  const wait = el("mirror-wait");
  // Pass 181: draw before writing the facts and the status line, and treat a
  // throw as "received but unreadable". Before this guard a peer snapshot the
  // renderer could not draw (measured: a `version: 1` message whose tree had no
  // `nodes` map) threw out of the handler *after* the status line already said
  // "Live", leaving that claim over the previous document with no page error
  // the reader could act on. `isMirrorMessage` now rejects those snapshots at
  // the channel, and this is the in-window backstop for anything a future
  // payload shape might still defeat.
  let snapshot: MirrorSnapshot;
  try {
    snapshot = mirrorSnapshotModel(message);
    const surface = el<HTMLElement>("mirror-w-surface");
    const treeKey = mirrorTreeKey(message.tree);
    if (treeKey !== lastMirrorTreeKey) {
      surface.replaceChildren(renderMath(message.tree, { readOnly: true }));
      // Set only after a successful draw, so a throw cannot mark an unrendered
      // body as current.
      lastMirrorTreeKey = treeKey;
    }
    // BUILD-SPEC-v1 §10 and the demo narration ("my instructor can follow the
    // cursor"): the tree is rebuilt only when the document body changes, so the
    // student's current node is marked in place on every message. The node stays
    // a plain descriptive span — no tabindex, no handler — so the mirror remains
    // read-only for keyboard and pointer users. `readOnly` also keeps
    // `aria-activedescendant` off this plain wrapper: it is not focusable and has
    // no widget role, so the attribute was both meaningless and an axe
    // `aria-allowed-attr` (critical) violation on the instructor window.
    markSelection(surface, message.cursorId, { readOnly: true });
  } catch {
    // A message did arrive, so the student window is alive: refresh the clock so
    // the stale watchdog cannot replace this wording with a disconnection claim
    // that would be false. The status must not say "Live" while the panel shows
    // an older document.
    mirrorLiveness.noteMessage(Date.now());
    setTextIfChanged(wait, MIRROR_UNREADABLE_TEXT);
    if (wait.dataset.state !== "unreadable") wait.dataset.state = "unreadable";
    return;
  }
  // Keep the status line in the accessibility tree: it is the live region that
  // tells a screen-reader user the mirror is now receiving updates. A message
  // also clears a previous "stale" claim, so reopening or focusing the student
  // window restores the live wording without a reload.
  mirrorLiveness.noteMessage(Date.now());
  if (wait.textContent !== MIRROR_LIVE_TEXT) wait.textContent = MIRROR_LIVE_TEXT;
  if (wait.dataset.state !== "live") wait.dataset.state = "live";
  // Every heartbeat republishes an unchanged snapshot. Writing identical text
  // still mutates the DOM, and `#mirror-w-speech` is a polite live region, so
  // an unguarded write would re-announce the same sentence every 800 ms
  // (measured in Chromium: 3 rewrites in 2.6 s of idle beats) and bounce a
  // screen reader's reading position. Each field changes only when it changes.
  setTextIfChanged(el("mirror-w-cursor"), snapshot.cursorLabel);
  setTextIfChanged(el("mirror-w-haptic"), snapshot.hapticLabel);
  setTextIfChanged(el("mirror-w-issues"), snapshot.issueLabel);
  setTextIfChanged(el("mirror-w-pack"), snapshot.packLabel);
  setTextIfChanged(el("mirror-w-register"), snapshot.registerLabel);
  setTextIfChanged(el("mirror-w-nodes"), `${snapshot.nodeCount} nodes`);
  setTextIfChanged(el("mirror-w-speech"), snapshot.speechLine || "No announcement yet.");
}

function bootMirrorWindow(): void {
  hideForMirror();
  // One speaking channel per document (tests/C-surface "one speaking channel"):
  // the student's #announcer is a body-level sibling of #mirror-window, so it is
  // hidden and inerted by STUDENT_ONLY_SELECTORS rather than nested in #app.
  // The received speech line is therefore this window's only live region.
  el("mirror-w-speech").setAttribute("aria-live", "polite");
  el("mirror-w-speech").setAttribute("aria-atomic", "true");
  const bridge = new MirrorBridge(MIRROR_CHANNEL, { onMessage: renderMirrorWindow });
  if (!bridge.supported) {
    el("mirror-wait").textContent =
      "This browser has no BroadcastChannel, so the live mirror cannot connect. The student window still works locally.";
    return;
  }
  // BUILD-SPEC-v1 §10: a mirror opened late (or reloaded) asks the student for
  // the current document rather than showing "waiting" until the next heartbeat.
  bridge.requestSnapshot();
  // A "Live" claim must expire. Without this the mirror kept saying "Live" over
  // a frozen snapshot after the student window closed (measured in Chromium):
  // the watchdog flips the polite status to honest stale wording, once, and the
  // next real heartbeat flips it back through `renderMirrorWindow`.
  window.setInterval(() => {
    const now = Date.now();
    if (mirrorLiveness.state(now) !== "stale") return;
    const wait = el("mirror-wait");
    if (wait.dataset.state === "stale") return; // announce the change once
    wait.dataset.state = "stale";
    wait.textContent = mirrorStaleText(mirrorLiveness.silentFor(now) ?? 0);
  }, MIRROR_HEARTBEAT_MS);
  window.addEventListener("pagehide", () => bridge.close());
}

/**
 * Structural view of a drawable graph. Both the quadratic model and the
 * piecewise fallback model satisfy it; segments, when present, are drawn as
 * separate paths so no line is implied across a branch jump.
 */
type DrawableModel = {
  expression: string;
  points: GraphPoint[];
  coordinateRows: CoordinateRow[];
  viewport: Viewport;
  size: Size;
  segments?: GraphPoint[][];
  description?: string;
  coefficients?: QuadraticCoefficients;
  /** Piecewise seams; present only while the piecewise example is on screen. */
  breakpoints?: PiecewiseBreakpoint[];
  /** Set by buildGraphModel: whether the curve is the document's or the demo. */
  source?: "document" | "demo";
};

/** Graph description used by the SVG's accessible description. */
function graphDescription(model: DrawableModel): string {
  const rows = model.coordinateRows
    .map((row) => `${row.label}: x equals ${formatExact(row.x)}, y equals ${formatExact(row.y)}`)
    .join(". ");
  return `${model.expression}. ${rows}. The sweep samples the curve left to right; the coordinate table repeats every value exactly.`;
}

function bootStudentWindow(): void {
  const store = localStore();
  const loaded = loadState(store);
  /**
   * Pass 162: a rejected document used to be overwritten by the demo's first
   * save before paint (measured in Chromium: `stave.document.v1` already held
   * the demo when the booted page was first read), so the bytes were gone and
   * the status line only said "Quadratic demo loaded". Park the payload first,
   * then say what happened.
   */
  const parked = loaded
    ? { found: false, kept: false }
    : parkUnreadableDocument(store);
  const unreadableNotice = unreadableDocumentNotice(parked);
  let state: AppState = createAppState({
    tree: loaded?.tree,
    cursorId: loaded?.cursorId,
    pack: loaded?.pack,
    settings: loaded?.settings,
  });
  /**
   * Pass 216: the voice panel's "Applied … · U to undo" echo is kept honest
   * whenever the document or the history changes, not only on a new apply.
   */
  let voiceControl: VoiceControl | null = null;
  let graphModel: DrawableModel = buildGraphModel(state.tree);
  // Pass 47: remembers the curve the author was last told about, so D can
  // report what moved instead of re-reading the whole shape.
  const changeWatch = new GraphChangeWatch(graphModel.coefficients ?? null);
  let scrubIndex = 0;
  /**
   * F900-1: label of the exact named point the marker is parked on, or null
   * while the user is free-scrubbing samples. Anchoring by label (not index or
   * coordinates) keeps the readout exact after a coefficient edit and drops it
   * honestly when that point no longer exists (for example a complex root).
   */
  let namedPointLabel: string | null = null;
  /** A7 fallback: piecewise documents are read exactly, never swept. */
  let piecewiseMode = false;
  // Tracks a running sweep so Space on the graph scrub can truly play or stop.
  let sweepPlaying = false;
  /**
   * Bumped whenever a sweep is stopped. A sweep's completion callback compares
   * its generation with this counter, so a stop's status line is final instead
   * of being overwritten a microtask later by the sweep it just cancelled.
   */
  let sweepGeneration = 0;
  let lastHaptic = "";
  /** Last mirror payload actually posted, so one change does not publish twice. */
  let lastMirrorPayload = "";
  /**
   * Pass 179: `#balance-readout` was a snapshot written only when B was
   * pressed. Once the author has asked for the atom counts the ledger stays
   * mounted and `render()` keeps it true; until then the line stays empty so
   * discovery is unchanged.
   */
  let balanceLedgerShown = false;
  /** Tree key the sounding atom-count cue was compiled from, or null. */
  let balanceCueKey: string | null = null;

  const announcer = el<HTMLElement>("announcer");
  const status = el<HTMLElement>("status");
  // Pass 46 (marker: wire-a2ui-lesson): the accessible lesson surface the
  // tutor reply path writes into. It shares #announcer as the single polite
  // live region and stays hidden until a reply arrives.
  const lessonSurfaceEl = el<HTMLElement>("lesson-surface");
  const lessonSurface = mountLessonSurface(lessonSurfaceEl, { announcer, visible: status });
  const exportOutput = el<HTMLTextAreaElement>("export-output");
  const exportStatus = el<HTMLElement>("export-status");
  const hapticChip = el<HTMLElement>("haptic-chip");
  const presenter = new Presenter({
    mode: state.settings.announcementMode,
    register: state.settings.register,
    speechSpeed: state.settings.speechSpeed,
    haptics: state.settings.haptics,
    announcer,
    status,
    hapticChip,
  });
  const mirror = new MirrorBridge(MIRROR_CHANNEL, {
    onRequest: () => {
      // A newly opened mirror window has seen nothing yet, so the de-duplicating
      // payload cache must not suppress the answer.
      lastMirrorPayload = "";
      publishMirror();
    },
  });

  const expression = el<HTMLElement>("expression");
  expression.tabIndex = 0;
  expression.setAttribute("role", "group");
  expression.setAttribute(
    "aria-label",
    "Equation structure editor. Arrow keys move the structural cursor; press question mark for help.",
  );

  const valueForm = el<HTMLFormElement>("value-form");
  const valueInput = el<HTMLInputElement>("value-input");
  const kindSelect = el<HTMLSelectElement>("kind-select");
  const packSelect = el<HTMLSelectElement>("pack-select");
  const palette = el<HTMLElement>("palette");
  const coordinateBody = el<HTMLElement>("coordinate-body");
  const scrub = el<HTMLInputElement>("scrub");
  const scrubOutput = el<HTMLOutputElement>("scrub-output");
  const probeForm = el<HTMLFormElement>("probe-form");
  const probeInput = el<HTMLInputElement>("probe-x");
  const probeOutput = el("probe-output");
  /** The last answered probe, so render() can keep the visible value honest. */
  let lastProbe: ProbeResult | null = null;
  const PROBE_HINT = "Enter any x to hear y from this same curve.";
  const heightForm = el<HTMLFormElement>("height-form");
  const heightInput = el<HTMLInputElement>("height-y");
  const heightOutput = el("height-output");
  /** The last answered height, so render() can re-solve it against the curve. */
  let lastHeight: number | null = null;
  const HEIGHT_PROMPT =
    "Find x at a height. Type a y and press Enter to hear every x where this curve reaches it. Escape returns to the equation.";
  const helpDialog = el<HTMLDialogElement>("help-dialog");
  // The help dialog is modal, so closing it must hand focus back to the reader's
  // last control instead of a fixed footer button (F900-3).
  const helpFocus = createFocusReturn();
  // Enter on "Undo (1)" empties the history and disables that same button, which
  // makes Chromium drop focus to <body>. The equation group is the destination:
  // its ring is visible and the arrows keep working (see focus-return.ts).
  const buttonFocus = createDisabledFocusRescue({
    active: focusOrigin,
    fallback: expression,
  });

  kindSelect.replaceChildren(
    ...INSERTABLE_KINDS.map((kind) => {
      const option = document.createElement("option");
      option.value = kind.value;
      option.textContent = kind.label;
      return option;
    }),
  );
  packSelect.replaceChildren(
    ...PACK_OPTIONS.map((option) => {
      const node = document.createElement("option");
      node.value = option.value;
      node.textContent = option.label;
      return node;
    }),
  );

  function radioGroup<T extends string>(
    host: HTMLElement,
    name: string,
    options: Option<T>[],
    current: T,
    onPick: (value: T) => void,
  ): void {
    host.replaceChildren(
      ...options.map((option) => {
        const label = document.createElement("label");
        label.htmlFor = `${name}-${option.value}`;
        const input = document.createElement("input");
        input.type = "radio";
        input.name = name;
        input.id = label.htmlFor;
        input.value = option.value;
        input.checked = option.value === current;
        input.addEventListener("change", () => {
          if (input.checked) onPick(option.value);
        });
        const text = document.createElement("span");
        text.textContent = option.label;
        const hint = document.createElement("span");
        hint.className = "hint";
        hint.textContent = ` — ${option.hint}`;
        label.append(input, text, hint);
        return label;
      }),
    );
  }

  function buildSettingsControls(): void {
    radioGroup(
      el("speech-modes"),
      "speech-mode",
      SPEECH_MODE_OPTIONS,
      state.settings.announcementMode,
      (value) => apply({ type: "settings", patch: { announcementMode: value } }),
    );
    radioGroup(
      el("registers"),
      "register",
      REGISTER_OPTIONS,
      state.settings.register,
      (value) => apply({ type: "settings", patch: { register: value } }),
    );
    el<HTMLInputElement>("haptics-toggle").checked = state.settings.haptics;
    el<HTMLInputElement>("reduced-motion-toggle").checked = state.settings.reducedMotion;
    el<HTMLInputElement>("contrast-toggle").checked = state.settings.highContrast;
    packSelect.value = state.pack;
  }

  // Pass 112: the old syncRegisterRadios() helper is gone. Every settings
  // change already re-renders through syncSettingInputs(), which moves the
  // checked dot; a second, hand-rolled path could only drift from it.

  function speechFor(value: string): string {
    return value === "instrument"
      ? "Instrument speaks through browser speech."
      : value === "screen-reader"
        ? "Screen reader uses one polite live region; instrument speech stays silent."
        : "Announcements are off; the visible text still updates.";
  }

  function mirrorMessage(): MirrorMessage {
    const counts = severityCounts(reportFor(state));
    return createMirrorMessage({
      tree: state.tree,
      cursorId: state.cursor.nodeId,
      speechLine: state.speechLine,
      hapticClass: lastHaptic,
      register: state.settings.register,
      pack: state.pack,
      issueCount: counts.errors + counts.warnings,
    });
  }

  function renderMirrorInline(): void {
    const snapshot = mirrorSnapshotModel(mirrorMessage());
    el("mirror-headline").textContent = snapshot.headline;
    el("mirror-speech-line").textContent = snapshot.speechLine || "No announcement yet.";
    el("mirror-cursor").textContent = snapshot.cursorLabel;
    el("mirror-haptic").textContent = snapshot.hapticLabel;
    el("mirror-issues").textContent = snapshot.issueLabel;
    el("mirror-pack").textContent = snapshot.packLabel;
    el("mirror-register").textContent = snapshot.registerLabel;
    el("mirror-nodes").textContent = `${snapshot.nodeCount} nodes`;
    el("mirror-surface").replaceChildren(
      renderMath(state.tree, { readOnly: true, selectedId: state.cursor.nodeId }),
    );
  }

  /**
   * BUILD-SPEC-v1 §10: the mirror shows the current speech line, the live tree
   * and the haptic class. Every speech path (cursor transition, S, the vertex
   * cue, the coordinate table, the piecewise fallback) reaches the mirror
   * through here, so the second window never shows a stale line.
   */
  function publishMirror(): void {
    const message = mirrorMessage();
    renderMirrorInline();
    const payload = JSON.stringify(message);
    if (payload === lastMirrorPayload) return;
    lastMirrorPayload = payload;
    mirror.publish(message);
  }

  function renderGraph(model: DrawableModel): void {
    const axes = el("graph-axes");
    const segmentsLayer = el("graph-segments");
    const path = el("graph-path");
    const points = el("graph-points");
    const marker = el("graph-marker");
    axes.replaceChildren();
    points.replaceChildren();
    marker.replaceChildren();
    segmentsLayer.replaceChildren();

    const size = model.size;
    const positions = axisPositions(model.viewport, size);
    const xStep = Math.max(1, Math.ceil((model.viewport.xMax - model.viewport.xMin) / 12));
    const yStep = Math.max(1, Math.ceil((model.viewport.yMax - model.viewport.yMin) / 8));
    for (let x = Math.ceil(model.viewport.xMin); x <= model.viewport.xMax; x += xStep) {
      const start = projectPoint({ x, y: model.viewport.yMin }, model.viewport, size);
      const end = projectPoint({ x, y: model.viewport.yMax }, model.viewport, size);
      const line = svgNode("line");
      line.setAttribute("class", "grid");
      line.setAttribute("x1", String(start.x));
      line.setAttribute("y1", String(start.y));
      line.setAttribute("x2", String(end.x));
      line.setAttribute("y2", String(end.y));
      axes.append(line);
    }
    for (let y = Math.ceil(model.viewport.yMin); y <= model.viewport.yMax; y += yStep) {
      const start = projectPoint({ x: model.viewport.xMin, y }, model.viewport, size);
      const end = projectPoint({ x: model.viewport.xMax, y }, model.viewport, size);
      const line = svgNode("line");
      line.setAttribute("class", "grid");
      line.setAttribute("x1", String(start.x));
      line.setAttribute("y1", String(start.y));
      line.setAttribute("x2", String(end.x));
      line.setAttribute("y2", String(end.y));
      axes.append(line);
    }
    if (positions.verticalX !== null) {
      const line = svgNode("line");
      line.setAttribute("class", "axis");
      line.setAttribute("x1", String(positions.verticalX));
      line.setAttribute("y1", "0");
      line.setAttribute("x2", String(positions.verticalX));
      line.setAttribute("y2", String(size.height));
      axes.append(line);
    }
    if (positions.horizontalY !== null) {
      const line = svgNode("line");
      line.setAttribute("class", "axis");
      line.setAttribute("x1", "0");
      line.setAttribute("y1", String(positions.horizontalY));
      line.setAttribute("x2", String(size.width));
      line.setAttribute("y2", String(positions.horizontalY));
      axes.append(line);
    }

    if (model.segments) {
      // One path per branch: a single line would draw a slope that does not exist.
      path.setAttribute("d", "");
      for (const segment of model.segments) {
        const segmentPath = svgNode("path");
        segmentPath.setAttribute("class", "segment");
        segmentPath.setAttribute("fill", "none");
        segmentPath.setAttribute("d", seriesPath(segment, model.viewport, size));
        segmentsLayer.append(segmentPath);
      }
    } else {
      path.setAttribute("d", seriesPath(model.points, model.viewport, size));
    }

    for (const row of model.coordinateRows) {
      const point = projectPoint(row, model.viewport, size);
      const circle = svgNode("circle");
      circle.setAttribute("class", "named-point");
      circle.setAttribute("cx", String(point.x));
      circle.setAttribute("cy", String(point.y));
      circle.setAttribute("r", "4");
      points.append(circle);
    }

    // Pass 53: a non-quadratic document still shows the demo curve, so every
    // readout names it. Otherwise a blind author hears the parabola as theirs.
    const fallback =
      model.source === "demo" && !equationIsEmpty() ? GRAPH_FALLBACK_NOTICE : "";
    const description = model.description ?? graphDescription(model);
    el("graph-desc").textContent = fallback ? `${fallback} ${description}` : description;
    el("graph-title").textContent = fallback
      ? `Demo graph of ${model.expression} (not your equation)`
      : `Graph of ${model.expression}`;
    const summary = model.coefficients
      ? summarizeQuadratic(model.coefficients).readout
      : "Piecewise example: no single quadratic shape. Press T for exact branch values.";
    const frame = graphFrame(model.viewport);
    const summaryText = frame ? `${summary} · ${frame.readout}` : summary;
    el("graph-summary").textContent = fallback ? `${fallback} ${summaryText}` : summaryText;
    el("graph-caption").textContent = `${fallback ? `${fallback} ` : ""}${model.expression}. Named points: ${model.coordinateRows
      .map((row) => `${row.label.toLowerCase()} (${formatExact(row.x)}, ${formatExact(row.y)})`)
      .join("; ")}.`;
    el("graph-expression").textContent = model.expression;
    scrub.max = String(Math.max(0, model.points.length - 1));
    if (scrubIndex > model.points.length - 1) scrubIndex = 0;
    if (namedPointLabel !== null && !model.coordinateRows.some((row) => row.label === namedPointLabel)) {
      namedPointLabel = null;
    }
  }

  /**
   * Honest empty state. readQuadraticFromTree falls back to the demo
   * coefficients when the document holds no quadratic, which is right for an
   * edited-but-unreadable expression and wrong for an empty one: the demo
   * curve, its named points and its exact rows would describe an equation the
   * author never wrote. Clear them and say why.
   */
  function renderEmptyGraph(): void {
    el("graph-path").setAttribute("d", "");
    el("graph-points").replaceChildren();
    el("graph-marker").replaceChildren();
    el("graph-title").textContent = "Graph of an empty equation";
    el("graph-desc").textContent = "The equation is empty, so there is no graph yet.";
    el("graph-expression").textContent = "";
    el("graph-summary").textContent = "No graph yet: the equation is empty.";
    el("graph-caption").textContent = "Add terms to the equation and the graph follows.";
    setScrubReadout("no points yet");
    scrub.max = "0";
    scrub.value = "0";
    renderCoordinateRows([], "The equation is empty, so there are no exact coordinates yet.");
  }

  /** Quadratic models always carry coefficients; piecewise rows use renderCoordinateRows. */
  type CoordinateModel = DrawableModel & { coefficients: QuadraticCoefficients };

  function renderCoordinates(model: CoordinateModel): void {
    const fallback = model.source === "demo" ? `${GRAPH_FALLBACK_NOTICE} ` : "";
    renderCoordinateRows(
      coordinateTable(model.coefficients),
      `${fallback}Exact coordinates for ${model.expression}. Whole numbers and short decimals are exact; values shown with the approximate sign are rounded to three decimals.`,
    );
  }

  function renderCoordinateRows(rows: CoordinateTableRow[], caption: string): void {
    coordinateBody.replaceChildren(
      ...rows.map((row) => {
        const tr = document.createElement("tr");
        const label = document.createElement("th");
        label.scope = "row";
        label.textContent = row.label;
        const x = document.createElement("td");
        x.className = "coordinate-value";
        x.textContent = row.x;
        const y = document.createElement("td");
        y.className = "coordinate-value";
        y.textContent = row.y;
        const speak = document.createElement("td");
        speak.className = "coordinate-speak";
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button button-quiet";
        button.textContent = "Speak row";
        // WCAG 2.5.3: the accessible name must contain the visible label, so
        // "Speak row" starts the name instead of being replaced by it.
        button.setAttribute("aria-label", `Speak row: ${row.speech}`);
        // Pass 178: this handler spoke the row alone, so on a mechanics
        // document it said "Left root: x equals 2, y equals 0" and left the
        // table's own provenance notice unspoken, contradicting the trace
        // button beside it. It also wrote nothing visible, which is the pass-163
        // defect: a read-out has to reach `#status`, or a reader with no voices
        // gets no answer at all. `announceVisible` keeps one sentence for eye,
        // ear and live region.
        button.addEventListener("click", () =>
          announceVisible(rowSpeech(graphFallbackNotice(), row.speech)),
        );
        speak.append(button);
        // Pass 161: a row that really is a named point on the plotted curve can
        // also move the graph to itself. The piecewise branch table reuses this
        // renderer with rows that are not graph landmarks, so the trace button
        // is offered only when the label resolves in `graphModel.coordinateRows`
        // — a button that parked the marker on a different value would lie.
        const named = namedPointFor(row.label);
        if (named) {
          const trace = document.createElement("button");
          trace.type = "button";
          trace.className = "button button-quiet";
          trace.textContent = "Trace on graph";
          trace.dataset.traceRow = named.label;
          trace.setAttribute("aria-label", `Trace on graph: ${named.speech}`);
          trace.addEventListener("click", () => traceNamedRow(named));
          speak.append(trace);
        }
        tr.append(label, x, y, speak);
        return tr;
      }),
    );
    el("table-caption").textContent = caption;
  }

  function renderPalette(): void {
    const symbols: PaletteSymbol[] = symbolsFor(state.pack);
    // The digit shortcut is only discoverable if the order it walks is printed.
    el("palette-hint").textContent = `Press 1 to 9 for the symbol in that position, 0 for the tenth; each of those ten buttons names its key. ${symbols.length} symbols in this lexicon${symbols.length > 10 ? ", so the rest are reached with Tab" : ""} X searches the whole lexicon by name.`;
    // Rebuilding the palette on every render destroyed whichever button the
    // keyboard was on, so focus fell back to <body> and the next Tab restarted
    // at the first symbol (pass 76). Remember the slot and restore it.
    const focusedSlot = Array.from(palette.children).indexOf(
      document.activeElement as Element,
    );
    palette.replaceChildren(
      ...symbols.map((symbol, index) => {
        const key = paletteShortcut(index);
        const button = document.createElement("button");
        button.type = "button";
        button.title = `${symbol.speech} (${symbol.kind})`;
        // The glyph is decorative next to the spelled-out speech word; hiding
        // it keeps the name "x, Term" while the visible text stays unchanged,
        // so the name never contradicts what sighted users read (WCAG 2.5.3).
        const token = document.createElement("span");
        token.textContent = symbol.token;
        token.setAttribute("aria-hidden", "true");
        const speech = document.createElement("span");
        speech.className = "token-speech";
        speech.textContent = symbol.speech;
        const kind = document.createElement("span");
        kind.className = "visually-hidden";
        kind.textContent = `, ${symbol.kind}`;
        // Pass 131: the digit mapping used to exist only in the hint and in the
        // visual order, so a screen-reader user had to count chips to learn it.
        // The badge prints the key; the hidden suffix appends it to the button's
        // accessible name. Both are absent past the tenth slot, where no digit
        // exists, instead of implying a key that would insert nothing.
        if (key) {
          const badge = document.createElement("span");
          badge.className = "palette-slot";
          badge.textContent = key;
          badge.setAttribute("aria-hidden", "true");
          const shortcut = document.createElement("span");
          shortcut.className = "visually-hidden";
          shortcut.textContent = `, shortcut ${key}`;
          button.append(badge, token, speech, kind, shortcut);
        } else {
          button.append(token, speech, kind);
        }
        button.addEventListener("click", () => {
          apply({ type: "insert", kind: symbol.kind, value: symbol.token, pack: state.pack });
        });
        return button;
      }),
    );
    if (focusedSlot >= 0) {
      const restored = palette.children[focusedSlot];
      if (restored instanceof HTMLElement) restored.focus();
    }
  }

  /** The exact named point the marker is parked on, if any. */
  function currentNamedPoint(): CoordinateRow | null {
    if (namedPointLabel === null) return null;
    return graphModel.coordinateRows.find((row) => row.label === namedPointLabel) ?? null;
  }

  function currentPoint(): GraphPoint | null {
    // A named point wins over the sample grid so roots stay exact.
    const named = currentNamedPoint();
    if (named) return { x: named.x, y: named.y };
    if (graphModel.points.length === 0) return null;
    return graphModel.points[Math.max(0, Math.min(scrubIndex, graphModel.points.length - 1))];
  }

  /** Slider text: exact named point when parked, sample index otherwise. */
  function markerReadout(point: GraphPoint): string {
    const named = currentNamedPoint();
    if (!named) {
      return `point ${scrubIndex + 1} of ${graphModel.points.length} · ${graphPointSpeech(point)}`;
    }
    const index = graphModel.coordinateRows.indexOf(named);
    return `named point ${index + 1} of ${graphModel.coordinateRows.length} · ${named.label} · x equals ${formatExact(named.x)}, y equals ${formatExact(named.y)} · ${graphRegion(named).label}`;
  }

  /**
   * The visible <output> and the slider's spoken value are one string, so a
   * screen reader user hears the same sentence a sighted user reads. A range
   * input otherwise announces only its raw sample offset.
   */
  function setScrubReadout(text: string): void {
    scrubOutput.textContent = text;
    scrub.setAttribute("aria-valuetext", text);
  }

  function updateMarker(): void {
    const marker = el("graph-marker");
    marker.replaceChildren();
    const point = currentPoint();
    if (!point) {
      setScrubReadout("no points yet");
      return;
    }
    const projected = projectPoint(point, graphModel.viewport, graphModel.size);
    const circle = svgNode("circle");
    circle.setAttribute("class", "marker");
    circle.setAttribute("cx", String(projected.x));
    circle.setAttribute("cy", String(projected.y));
    circle.setAttribute("r", "7");
    marker.append(circle);
    scrub.value = String(scrubIndex);
    setScrubReadout(markerReadout(point));
  }

  /**
   * Pass 62: show the answered x on the plotted graph. The probe answer was
   * text only, so a sighted colleague could not see the point the author was
   * describing. The dot is decorative (the group is aria-hidden); the spoken
   * answer stays the probe readout, so nothing is announced twice.
   */
  function updateProbeMarker(): void {
    const layer = el("graph-probe");
    layer.replaceChildren();
    if (!lastProbe) return;
    const marker = probeMarker(lastProbe, graphModel.viewport, graphModel.size);
    if (!marker) return;
    const circle = svgNode("circle");
    circle.setAttribute("class", "probe-point");
    circle.setAttribute("cx", String(marker.x));
    circle.setAttribute("cy", String(marker.y));
    circle.setAttribute("r", "5");
    layer.append(circle);
    const halo = svgNode("circle");
    halo.setAttribute("class", "probe-halo");
    halo.setAttribute("cx", String(marker.x));
    halo.setAttribute("cy", String(marker.y));
    halo.setAttribute("r", "10");
    layer.append(halo);
    const label = svgNode("text");
    label.setAttribute("class", "probe-label");
    label.setAttribute("x", String(marker.x));
    // Above the dot normally; below it when the answer sits near the top edge,
    // so the label cannot be clipped out of the drawing area.
    label.setAttribute("y", String(marker.y > 24 ? marker.y - 14 : marker.y + 18));
    label.textContent = marker.label;
    layer.append(label);
  }

  /** The graph's own row for a table label, or null when it is not a landmark. */
  function namedPointFor(label: string): CoordinateRow | null {
    if (piecewiseMode || equationIsEmpty()) return null;
    return traceTarget(graphModel.coordinateRows, label);
  }

  /**
   * Parks the marker on one exact named point. Shared by named-point stepping
   * and the exact-coordinates table (pass 161) so both paths move the same
   * state: `namedPointLabel`, the scrub sample and the readout. The slider
   * moves to the nearest sample for visual continuity; the spoken value and the
   * readout stay the exact row, never the sample.
   */
  function parkOnNamedPoint(row: CoordinateRow): void {
    namedPointLabel = row.label;
    const nearest = nearestSampleIndex(graphModel.points, row.x);
    if (nearest >= 0) scrubIndex = nearest;
    updateMarker();
  }

  /**
   * Pass 161 (feature discovery). The exact-coordinates table could speak a
   * row but not show it: a keyboard user who read "Vertex, x equals 2.5" had to
   * leave the table and press Previous/Next named point until the graph
   * happened to agree, and the table therefore never told them where their
   * exploration was. Tracing a row parks the shared position on that exact
   * point, speaks it with the same landmark cue named-point stepping uses, and
   * leaves `namedPointLabel` set so the next named-point step continues from
   * the row they chose.
   */
  function traceNamedRow(row: CoordinateRow): void {
    const parked = traceTarget(graphModel.coordinateRows, row.label);
    if (!parked) return;
    const index = graphModel.coordinateRows.indexOf(parked);
    const notice = graphFallbackNotice();
    const cue = landmarkCue(parked, graphModel.coefficients);
    const tail = landmarkPhrase(cue);
    parkOnNamedPoint(parked);
    announce(
      rowSpeech(
        notice,
        `Named point ${index + 1} of ${graphModel.coordinateRows.length}: ${parked.label}, x equals ${formatExact(parked.x)}, y equals ${formatExact(parked.y)}${tail}.`,
      ),
      cue?.haptic ?? "",
    );
    if (cue?.earcon) void presenter.play(compileEarcon(cue.earcon));
  }

  /**
   * F900-1: step through the exact named points. The slider only moves to the
   * nearest sample for visual continuity; speech and the readout stay exact.
   * At the first/last point the step is a no-op that says so, never a wrap.
   */
  function moveNamedPoint(direction: 1 | -1): void {
    if (equationIsEmpty()) {
      announceVisible("The equation is empty, so this graph has no named points yet.");
      return;
    }
    const notice = graphFallbackNotice();
    const step = stepNamedPoint(graphModel.coordinateRows, namedPointLabel, direction);
    if (!step) {
      announceVisible("This graph has no named points to step through.");
      return;
    }
    // F018-2: each exact landmark also says what kind of point it is, and an
    // axis crossing or a turning point confirms itself with the haptic/earcon
    // vocabulary the encoder already defines. Edge steps move nothing, so they
    // speak the cue but fire no pulse.
    const cue = landmarkCue(step.row, graphModel.coefficients);
    const tail = landmarkPhrase(cue);
    if (step.atEdge) {
      announceVisible(
        rowSpeech(
          notice,
          direction === 1
            ? `Last named point: ${step.row.label}, x equals ${formatExact(step.row.x)}, y equals ${formatExact(step.row.y)}${tail}.`
            : `First named point: ${step.row.label}, x equals ${formatExact(step.row.x)}, y equals ${formatExact(step.row.y)}${tail}.`,
        ),
      );
      return;
    }
    parkOnNamedPoint(step.row);
    announceVisible(
      rowSpeech(
        notice,
        `Named point ${step.index + 1} of ${step.count}: ${step.row.label}, x equals ${formatExact(step.row.x)}, y equals ${formatExact(step.row.y)}${tail}.`,
      ),
      cue?.haptic ?? "",
    );
    if (cue?.earcon) void presenter.play(compileEarcon(cue.earcon));
  }

  /**
   * Publish the equation multiplier as the `--equation-scale` custom property on
   * <html>. Written as a style attribute rather than `style.setProperty` because
   * the DOM-free boot harnesses model attributes but not CSSStyleDeclaration,
   * and <html> carries no other inline style of ours to overwrite.
   */
  function publishEquationScale(value: number): void {
    document.documentElement.setAttribute("style", `--equation-scale: ${value}`);
  }

  /**
   * Publish the contrast preference as `data-contrast` on <html>; the
   * stylesheet keys its one override block off that attribute, so no colour is
   * duplicated in JavaScript and the default view is untouched.
   */
  function publishHighContrast(value: boolean): void {
    document.documentElement.setAttribute("data-contrast", value ? "high" : "standard");
  }

  function syncSettingInputs(): void {
    for (const input of document.querySelectorAll<HTMLInputElement>('input[name="speech-mode"]')) {
      input.checked = input.value === state.settings.announcementMode;
    }
    for (const input of document.querySelectorAll<HTMLInputElement>('input[name="register"]')) {
      input.checked = input.value === state.settings.register;
    }
    const speed = el<HTMLInputElement>("speech-speed");
    speed.value = String(state.settings.speechSpeed);
    speed.setAttribute("aria-valuetext", speedLabel(state.settings.speechSpeed));
    el<HTMLOutputElement>("speech-speed-value").textContent = speedLabel(
      state.settings.speechSpeed,
    );
    const scale = el<HTMLInputElement>("equation-scale");
    scale.value = String(state.settings.equationScale);
    scale.setAttribute("aria-valuetext", equationScaleLabel(state.settings.equationScale));
    el<HTMLOutputElement>("equation-scale-value").textContent = equationScaleLabel(
      state.settings.equationScale,
    );
    // The single source of the drawn size: every math surface multiplies its
    // designed font-size by this value (style.css), so the sheet, the cursor
    // box and the fraction bars grow together.
    publishEquationScale(state.settings.equationScale);
    publishHighContrast(state.settings.highContrast);
    el<HTMLInputElement>("haptics-toggle").checked = state.settings.haptics;
    el<HTMLInputElement>("reduced-motion-toggle").checked = state.settings.reducedMotion;
    el<HTMLInputElement>("contrast-toggle").checked = state.settings.highContrast;
    // Pass 147: the key legend carries the active register beside the V chip,
    // so the one setting that changes what the equation sounds like is visible
    // in the panel without scrolling to the radio group, and it keeps telling
    // the truth when V or the radio changes it.
    setTextIfChanged(el("register-name"), state.settings.register);
  }

  /** The visible and spoken label for one speed multiplier. */
  function speedLabel(speed: number): string {
    return speed === SPEECH_SPEED.default ? "normal" : `${speed.toFixed(1)} times`;
  }

  type ExportKind = "mathml" | "latex" | "altText";
  const EXPORT_LABEL: Record<ExportKind, string> = {
    mathml: "MathML",
    latex: "LaTeX",
    altText: "Alt text",
  };
  let exportKind: ExportKind = "altText";
  let exportScope: ExportScope = "document";

  /**
   * Same tree, same pack: exports never fork the document. `W` reuses this
   * exact option set, so the spoken whole-equation reading is the alt-text
   * export string rather than a second, drifting description.
   */
  function exportOptions(): ExportOptions {
    return {
      packs: {
        id: state.pack,
        symbols: searchableSymbolsFor(state.pack).map((symbol) => ({
          token: symbol.token,
          speech: symbol.speech,
          kind: symbol.kind,
        })),
      },
    };
  }

  /**
   * A part export roots the same serialisers at the cursor; see
   * `exportForScope`, which also owns the stale-cursor fallback.
   * The default document scope goes straight to the pure exporter.
   */
  function exportBundle() {
    const options = exportOptions();
    if (exportScope === "document") {
      return { bundle: exportTree(state.tree, options), usedScope: exportScope };
    }
    return exportForScope(state.tree, exportScope, state.cursor.nodeId, options);
  }

  function scopeLabel(): string {
    return exportScope === "part" ? "Focused part" : "Whole document";
  }

  function refreshExport(): void {
    const { bundle, usedScope } = exportBundle();
    exportOutput.value = bundle[exportKind];
    exportStatus.textContent = `${scopePrefix(usedScope)}${EXPORT_LABEL[exportKind]} export, ${bundle[exportKind].length} characters. Read-only.`;
  }

  function showExport(kind: ExportKind): void {
    toolsDisclosure.revealFor(exportOutput);
    exportKind = kind;
    const { bundle, usedScope } = exportBundle();
    exportOutput.value = bundle[kind];
    exportOutput.focus();
    exportOutput.select();
    const scope =
      usedScope === "part" ? `Focused part ${EXPORT_LABEL[kind]}` : `${EXPORT_LABEL[kind]} export`;
    exportStatus.textContent = `${scope} ready: ${bundle[kind].length} characters, read-only. Copy it into the receiving document.`;
    announce(`${scope} ready. ${bundle[kind].length} characters. Read-only.`);
  }

  function setExportScope(next: ExportScope): void {
    exportScope = next;
    refreshExport();
    announce(`${scopeLabel()} selected for export. ${EXPORT_LABEL[exportKind]}, ${exportOutput.value.length} characters.`);
  }

  async function copyExport(): Promise<void> {
    const text = exportOutput.value;
    try {
      const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;
      if (!clipboard || typeof clipboard.writeText !== "function") {
        throw new Error("clipboard unavailable");
      }
      await clipboard.writeText(text);
      exportStatus.textContent = `${scopePrefix(exportScope)}${EXPORT_LABEL[exportKind]} copied to the clipboard.`;
      announce(`${scopePrefix(exportScope)}${EXPORT_LABEL[exportKind]} copied to the clipboard.`);
    } catch {
      toolsDisclosure.revealFor(exportOutput);
      exportOutput.focus();
      exportOutput.select();
      exportStatus.textContent =
        "Clipboard is blocked here. The text is selected; copy it with your usual shortcut.";
      announce(
        "Clipboard is blocked here. The exported text is selected; copy it with your usual shortcut.",
      );
    }
  }

  // Pass 217: the studio panel is a view of core/chemistry-studio, which reads
  // its rows from the same balanceReaction/formulaUnit readers the validator
  // uses. Nothing here recomputes chemistry; the panel only binds the model to
  // buttons that write through the shipped `set-value` reducer, so every
  // coefficient change stays undoable, announced and re-validated.
  const chemStudio = el<HTMLElement>("chem-studio");
  const chemVerdict = el<HTMLElement>("chem-verdict");
  const chemEquation = el<HTMLElement>("chem-equation");
  const chemReactants = el<HTMLElement>("chem-reactants");
  const chemProducts = el<HTMLElement>("chem-products");
  const chemAtomBody = el<HTMLElement>("chem-atoms-body");
  const chemGuidance = el<HTMLElement>("chem-guidance");
  const chemMap = el<HTMLElement>("chem-map");
  const chemMapSummary = el<HTMLElement>("chem-map-summary");
  const chemMapGrid = el<HTMLElement>("chem-map-grid");
  const chemBalance = el<HTMLButtonElement>("chem-balance");
  const chemBalanceNote = el<HTMLElement>("chem-balance-note");
  // Pass 295: the rotatable molecule lives in #molecule-stage inside this
  // panel. The module is self-contained (projection, drag/touch/keyboard,
  // spoken labels); here we only hand it elements and feed it the studio's
  // species list on every render, so cursor-following and coefficient edits
  // never leave it describing a stale document. announceVisible is the
  // single speech path, so atom names reach the same live region as edits.
  const moleculeViewer = createMoleculeViewer({
    stage: el<HTMLElement>("molecule-stage"),
    canvas: el<HTMLCanvasElement>("molecule-canvas") as never,
    labelEl: el<HTMLElement>("molecule-label"),
    shapeEl: el<HTMLElement>("molecule-shape"),
    statusEl: el<HTMLElement>("molecule-status"),
    speciesEl: el<HTMLElement>("molecule-species"),
    zoomInEl: el<HTMLButtonElement>("molecule-zoom-in"),
    zoomOutEl: el<HTMLButtonElement>("molecule-zoom-out"),
    resetEl: el<HTMLButtonElement>("molecule-reset"),
    onAnnounce: (text) => announceVisible(text),
    // Pass 351 wire-three-molecule: the 3D molecule is lazily imported only
    // when a species with a formula is actually shown, so the Three chunk
    // never blocks first paint and a missing WebGL falls back to text.
    loadThree: () => import("./ui/three-visual") as never,
  });
  const CHEM_BALANCE_HELP =
    "Finds the smallest whole-number coefficients when the reaction has exactly one balance.";
  // Which species' atom map is open, or null for none. Held outside the model
  // so it survives the rebuild every coefficient edit performs. The atom index
  // is the map's single roving tab stop: Tab enters on it and arrows move it.
  let chemMapNode: string | null = null;
  let chemMapFocus = 1;

  /** One species row: its written label, its per-molecule atoms, and a stepper. */
  function chemRow(species: ChemistrySpecies): HTMLLIElement {
    const row = document.createElement("li");
    row.className = "chem-species-row";
    if (species.nodeId === state.cursor.nodeId) row.dataset.current = "true";
    const label = document.createElement("span");
    label.className = "chem-species-label";
    label.textContent = species.label;
    const atoms = document.createElement("span");
    atoms.className = "chem-species-atoms";
    atoms.textContent = species.atoms.map((atom) => `${atom.count}${atom.symbol}`).join(" ");
    const coefficient = document.createElement("span");
    coefficient.className = "chem-coefficient";
    coefficient.textContent = `×${species.coefficient}`;
    const stepper = document.createElement("span");
    stepper.className = "chem-stepper";
    stepper.append(coefficient);
    for (const [delta, glyph, verb] of [
      [-1, "−", "Lower"],
      [1, "+", "Raise"],
    ] as const) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chem-step";
      button.dataset.chemStep = String(delta);
      button.dataset.chemNode = species.nodeId;
      button.textContent = glyph;
      // Visible glyph first, so the accessible name contains the words on the
      // button (WCAG 2.5.3 Label in Name); the rest names the species it acts on.
      button.setAttribute(
        "aria-label",
        `${glyph} ${verb} coefficient of ${speciesPhrase(species)}, now ${species.coefficient}`,
      );
      button.addEventListener("click", () => stepSpecies(species.nodeId, delta));
      stepper.append(button);
    }
    // Pass 241: the map toggle is the first control in the panel that shows a
    // species' atoms rather than its coefficient. It opens one map at a time so
    // a three-species reaction cannot outgrow the column.
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "chem-map-toggle";
    toggle.dataset.chemMapNode = species.nodeId;
    toggle.textContent = "Map";
    const open = chemMapNode === species.nodeId;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-controls", "chem-map");
    toggle.setAttribute(
      "aria-label",
      `Map atoms of ${speciesPhrase(species)}, ${open ? "shown" : "hidden"}`,
    );
    toggle.addEventListener("click", () => {
      chemMapNode = open ? null : species.nodeId;
      if (!open) chemMapFocus = 1;
      renderChemStudio();
      // The rebuild replaces this very button, so focus is put back on the same
      // species or one press would drop the keyboard user to <body>.
      chemStudio
        .querySelector<HTMLButtonElement>(`[data-chem-map-node="${species.nodeId}"]`)
        ?.focus({ preventScroll: true });
    });
    row.append(label, atoms, stepper, toggle);
    return row;
  }

  /**
   * Pass 245: one button applies the solver's whole coefficient set. The
   * values travel through `set-values`, so the edit is atomic and one undo
   * step. A refusal stays visible in the note beside the button instead of
   * being spoken once and lost, and never alters the equation.
   */
  function balanceReaction(): void {
    const model = chemistryStudioFor(state.tree);
    if (!model) {
      chemBalanceNote.textContent = CHEMISTRY_STUDIO_REFUSAL;
      announceVisible(CHEMISTRY_STUDIO_REFUSAL);
      return;
    }
    const proposal = balanceProposal(model.species);
    if (!proposal.ok) {
      chemBalanceNote.textContent = proposal.message;
      announceVisible(proposal.message);
      return;
    }
    if (proposal.unchanged) {
      chemBalanceNote.textContent = `Already balanced as ${proposal.equation}; no coefficient changed.`;
      announceVisible(`${model.verdict}. Already balanced, so no coefficient changed.`);
      return;
    }
    apply({
      type: "set-values",
      edits: proposal.coefficients.map((entry) => ({ nodeId: entry.nodeId, value: entry.value })),
      notice: `Balanced as ${proposal.equation}.`,
    });
    // render() keeps this button in the document, so focus is still here. The
    // note returns to its standing explanation; the status line now carries
    // the balanced equation and the undo guidance from the reducer.
    chemBalanceNote.textContent = CHEM_BALANCE_HELP;
    chemBalance.focus({ preventScroll: true });
  }

  chemBalance.addEventListener("click", balanceReaction);

  /**
   * Steps one coefficient and speaks the resulting balance, not just the edit.
   * A refusal names the limit and points at F, the typed-value field, so the
   * panel never silently ignores a press.
   */
  function stepSpecies(nodeId: string, delta: 1 | -1): void {
    const model = chemistryStudioFor(state.tree);
    const species = model?.species.find((entry) => entry.nodeId === nodeId);
    if (!species) {
      announceVisible(CHEMISTRY_STUDIO_REFUSAL);
      return;
    }
    const step = stepCoefficient(species, delta);
    if (!step.ok) {
      announceVisible(coefficientRefusal(species, step.reason));
      return;
    }
    const before = state.speechLine;
    apply({ type: "set-value", nodeId, value: step.value });
    const edit = state.speechLine !== before ? `${state.speechLine} ` : "";
    const next = chemistryStudioFor(state.tree);
    const openSpecies = next?.species.find((entry) => entry.nodeId === chemMapNode);
    const mapLine = openSpecies ? ` Atom map: ${moleculeMap(openSpecies).summary}` : "";
    if (next) announceVisible(`${edit}${next.verdict}. ${next.guidance[0] ?? ""}${mapLine}`.trim());
    // render() replaced the button that was just activated, so Chromium drops
    // focus to <body> unless it is put back on the same species and direction.
    // Without this the second press of + needed a fresh Tab through the page.
    const again = chemStudio.querySelector<HTMLButtonElement>(
      `[data-chem-node="${nodeId}"][data-chem-step="${delta}"]`,
    );
    again?.focus({ preventScroll: true });
  }

  /** Rebuilds the studio from the current document; called from render(). */
  function renderChemStudio(): void {
    const model = chemistryStudioFor(state.tree);
    if (!model) {
      chemVerdict.textContent = CHEMISTRY_STUDIO_REFUSAL_VERDICT;
      chemVerdict.dataset.balanced = "false";
      chemEquation.textContent = CHEMISTRY_STUDIO_REFUSAL;
      chemReactants.replaceChildren();
      chemProducts.replaceChildren();
      chemAtomBody.replaceChildren();
      chemGuidance.replaceChildren();
      chemMapNode = null;
      chemMapFocus = 1;
      chemMap.hidden = true;
      chemMapSummary.textContent = "";
      chemMapGrid.replaceChildren();
      moleculeViewer.setSpeciesList([]);
      return;
    }
    chemVerdict.textContent = model.verdict;
    chemVerdict.dataset.balanced = String(model.balanced);
    chemEquation.textContent = model.equation;
    chemReactants.replaceChildren(
      ...model.species.filter((entry) => entry.side === "reactant").map(chemRow),
    );
    chemProducts.replaceChildren(
      ...model.species.filter((entry) => entry.side === "product").map(chemRow),
    );
    chemAtomBody.replaceChildren(
      ...model.atoms.map((atom) => {
        const row = document.createElement("tr");
        if (!atom.balanced) row.dataset.mismatch = "true";
        const symbol = document.createElement("th");
        symbol.scope = "row";
        symbol.textContent = atom.symbol;
        const left = document.createElement("td");
        left.textContent = String(atom.left);
        const right = document.createElement("td");
        right.textContent = String(atom.right);
        const status = document.createElement("td");
        status.textContent = atom.balanced ? "equal" : `differs by ${Math.abs(atom.left - atom.right)}`;
        row.append(symbol, left, right, status);
        return row;
      }),
    );
    // Species switching follows the cursor: the row under the student's
    // cursor wins, else the open atom map, else the viewer's own preference
    // (water first, then any known structure). setSpeciesList keeps the
    // current molecule and view across coefficient edits, so a stepper press
    // does not spin the molecule back to its starting pose.
    const cursorSpecies = model.species.find((entry) => entry.nodeId === state.cursor.nodeId);
    moleculeViewer.setSpeciesList(
      model.species.map((entry) => ({
        nodeId: entry.nodeId,
        formula: entry.formula,
        label: entry.label,
        phrase: speciesPhrase(entry),
      })),
    );
    if (cursorSpecies) moleculeViewer.selectNode(cursorSpecies.nodeId, { announce: false });
    chemGuidance.replaceChildren(
      ...model.guidance.map((line) => {
        const item = document.createElement("li");
        item.textContent = line;
        return item;
      }),
    );
    const mapped = chemMapNode
      ? model.species.find((entry) => entry.nodeId === chemMapNode)
      : undefined;
    if (!mapped) {
      chemMapNode = null;
      chemMapFocus = 1;
      chemMap.hidden = true;
      chemMapSummary.textContent = "";
      chemMapGrid.replaceChildren();
      return;
    }
    const map = moleculeMap(mapped);
    chemMap.hidden = false;
    chemMapSummary.textContent = map.summary;
    chemMapFocus = Math.min(Math.max(1, chemMapFocus), map.atoms.length);
    chemMapGrid.style.setProperty("--chem-map-cols", String(map.columns));
    chemMapGrid.setAttribute("aria-colcount", String(map.columns));
    chemMapGrid.setAttribute("aria-rowcount", String(map.atoms[map.atoms.length - 1]?.row ?? 0));

    const cellFor = (atom: MoleculeMapAtom): HTMLElement => {
      const cell = document.createElement("span");
      cell.className = "chem-map-cell";
      // A grid cell, not a letter image: each atom is one roving tab stop and
      // its name carries the row and column, so the spatial picture is audible
      // without claiming a bond or a 3D shape the tree does not hold.
      cell.setAttribute("role", "gridcell");
      cell.dataset.chemAtom = String(atom.index);
      cell.dataset.symbol = atom.symbol;
      cell.dataset.column = String(atom.column);
      cell.dataset.row = String(atom.row);
      cell.setAttribute("aria-colindex", String(atom.column));
      cell.setAttribute("aria-label", moleculeMapAtomLabel(map, atom));
      cell.tabIndex = atom.index === chemMapFocus ? 0 : -1;
      cell.textContent = atom.symbol;
      cell.addEventListener("focus", () => {
        chemMapFocus = atom.index;
      });
      cell.addEventListener("keydown", (event) => {
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
          return;
        }
        event.preventDefault();
        const target = moleculeMapFocusTarget(map.atoms.length, map.columns, atom.index, event.key);
        if (target === null || target === atom.index) return;
        const next = chemMapGrid.querySelector<HTMLElement>(`[data-chem-atom="${target}"]`);
        if (!next) return;
        cell.tabIndex = -1;
        next.tabIndex = 0;
        chemMapFocus = target;
        next.focus();
      });
      return cell;
    };

    // Rows are real ARIA rows; `display: contents` keeps the CSS grid layout.
    const rows: MoleculeMapAtom[][] = [];
    for (const atom of map.atoms) {
      (rows[atom.row - 1] ??= []).push(atom);
    }
    chemMapGrid.replaceChildren(
      ...rows.map((atoms, index) => {
        const row = document.createElement("div");
        row.className = "chem-map-row";
        row.setAttribute("role", "row");
        row.setAttribute("aria-rowindex", String(index + 1));
        row.append(...atoms.map(cellFor));
        return row;
      }),
    );
  }

  // Pass 246: the physics studio. core/physics-studio owns the arithmetic and
  // the refusals; this binds its model to a mode switch, one text field and one
  // labelled diagram. The mass is never typed here: it is whatever
  // validateMechanics() reads from the document, so an edit to `2 kg` moves the
  // force with it. Nothing here touches the graph panel, which still refuses to
  // plot a mechanics statement (see #physics-graph-note).
  const physStudio = el<HTMLElement>("phys-studio");
  const physMass = el<HTMLElement>("phys-mass");
  const physInput = el<HTMLInputElement>("phys-input");
  const physInputLabel = el<HTMLElement>("phys-input-label");
  const physInputUnit = el<HTMLElement>("phys-input-unit");
  const physMessage = el<HTMLElement>("phys-message");
  const physResult = el<HTMLElement>("phys-result");
  const physModeForce = el<HTMLInputElement>("phys-mode-force");
  const physModeAcceleration = el<HTMLInputElement>("phys-mode-acceleration");
  const physDiagramDesc = document.getElementById("phys-diagram-desc") as unknown as SVGElement;
  const physDiagramArt = document.getElementById("phys-diagram-art") as unknown as SVGGElement;
  let physMode: PhysicsMode = "force";
  // Pass 296: the motion stage turns the studio's solved force into live
  // time-based motion (constant acceleration from rest). Fed from
  // renderPhysStudio() on every render, so the mass and force it animates
  // are always the ones the calculator just solved — never a typed copy.
  // announceVisible is the single speech path, as for the molecule viewer.
  const motionStage = createMotionStage({
    stage: el<HTMLElement>("motion-stage"),
    canvas: el<HTMLCanvasElement>("motion-canvas") as never,
    readoutEl: el<HTMLElement>("motion-readout"),
    modelEl: el<HTMLElement>("motion-model"),
    statusEl: el<HTMLElement>("motion-status"),
    timeEl: el<HTMLElement>("motion-time"),
    playEl: el<HTMLButtonElement>("motion-play"),
    pauseEl: el<HTMLButtonElement>("motion-pause"),
    stepEl: el<HTMLButtonElement>("motion-step"),
    resetEl: el<HTMLButtonElement>("motion-reset"),
    scrubEl: el<HTMLInputElement>("motion-scrub"),
    onAnnounce: (text) => announceVisible(text),
  });

  /** Appends one SVG element with attributes; keeps the drawing code compact. */
  function physPart<K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string | number>,
    text?: string,
  ): SVGElementTagNameMap[K] {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /**
   * One block, the ground, and at most one arrow. It is a sketch of direction
   * and relative size (the caption says "not to scale"), never a measurement;
   * the spoken version is the <desc>, so the art itself is aria-hidden.
   */
  function renderPhysDiagram(model: PhysicsSolution | null): void {
    const parts: SVGElement[] = [
      physPart("line", { x1: 18, y1: 128, x2: 302, y2: 128, class: "phys-ground" }),
      physPart("rect", { x: 130, y: 78, width: 60, height: 50, rx: 5, class: "phys-block" }),
      physPart(
        "text",
        { x: 160, y: 108, "text-anchor": "middle", class: "phys-label phys-label-mass" },
        model ? `m = ${formatNumber(model.mass.value)} kg` : "m = ?",
      ),
    ];
    if (model && model.diagram.direction !== "none") {
      const sign = model.diagram.direction === "right" ? 1 : -1;
      const length = 26 + model.diagram.fraction * 74;
      const startX = sign > 0 ? 192 : 128;
      const tipX = startX + sign * length;
      const tailX = tipX - sign * 11;
      const y = 103;
      parts.push(
        physPart("line", { x1: startX, y1: y, x2: tailX, y2: y, class: "phys-arrow" }),
        physPart("polygon", {
          points: `${tipX},${y} ${tailX},${y - 7} ${tailX},${y + 7}`,
          class: "phys-arrow-head",
        }),
        physPart(
          "text",
          {
            x: (startX + tipX) / 2,
            y: y - 12,
            "text-anchor": "middle",
            class: "phys-label",
          },
          `F = ${formatNumber(Math.abs(model.force))} N`,
        ),
      );
    }
    physDiagramArt.replaceChildren(...parts);
  }

  /** Rebuilds the studio from the current document; called from render(). */
  function renderPhysStudio(): void {
    const model = physicsStudioFor(state.tree, physMode, physInput.value);
    const inputProblem =
      !model.ok &&
      (model.code === "no-input" ||
        model.code === "input-unreadable" ||
        model.code === "input-out-of-range");
    if (inputProblem) physInput.setAttribute("aria-invalid", "true");
    else physInput.removeAttribute("aria-invalid");
    const mass = model.mass;
    physMass.textContent = mass
      ? `Document mass: ${formatNumber(mass.value)} kg${mass.count > 1 ? ` (the first of ${mass.count})` : ""}`
      : "Document mass: none yet";
    physMass.dataset.state = mass && mass.value > 0 ? "ok" : "warn";
    const solveForForce = physMode === "force";
    physInputLabel.textContent = solveForForce ? "Acceleration (m/s²)" : "Force (N)";
    physInputUnit.textContent = solveForForce ? "m/s²" : "N";
    if (!model.ok) {
      physMessage.dataset.state = "error";
      physMessage.textContent = model.message;
      physResult.replaceChildren();
      physDiagramDesc.textContent = `Nothing is drawn yet. ${model.message}`;
      renderPhysDiagram(null);
      // Pass 296: a refused studio result stops the motion clock instead of
      // letting stale seconds describe a force that no longer solves.
      motionStage.setRefusal(model.message);
      return;
    }
    physMessage.dataset.state = "ok";
    physMessage.textContent = "Read from this document's mass. Every unit is SI.";
    const result = document.createElement("strong");
    result.className = "phys-result-value";
    // A full stop after the value keeps the copied/announced text unambiguous:
    // the two lines are block-level, so without it "6 N" and "F = m a" run
    // together as "6 NF = m a".
    result.textContent = `${model.result.label}: ${model.result.text} ${model.result.unit}.`;
    const work = document.createElement("span");
    work.className = "phys-work";
    work.textContent = ` ${model.work}`;
    physResult.replaceChildren(result, work);
    physDiagramDesc.textContent = model.description;
    renderPhysDiagram(model);
    // Pass 296: animate exactly this solved model. The stage resets its
    // clock only when the model itself changed, so typing a new value
    // restarts from rest while re-renders keep the current moment.
    motionStage.setSolution(model);
  }

  physModeForce.addEventListener("change", () => {
    physMode = "force";
    renderPhysStudio();
    const model = physicsStudioFor(state.tree, physMode, physInput.value);
    announce(model.ok ? model.summary : model.message);
  });
  physModeAcceleration.addEventListener("change", () => {
    physMode = "acceleration";
    renderPhysStudio();
    const model = physicsStudioFor(state.tree, physMode, physInput.value);
    announce(model.ok ? model.summary : model.message);
  });
  physInput.addEventListener("input", () => {
    // Live, silent: the readout keeps up with the typing without interrupting
    // the student mid-word. The committed value speaks once.
    renderPhysStudio();
  });
  physInput.addEventListener("change", () => {
    const model = physicsStudioFor(state.tree, physMode, physInput.value);
    announce(model.ok ? model.summary : model.message);
  });
  // The field is not inside a form, so Enter would otherwise do nothing. Commit
  // and speak the current value here: keyboard and screen-reader users can hear
  // the result without leaving the field.
  physInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const model = physicsStudioFor(state.tree, physMode, physInput.value);
    announce(model.ok ? model.summary : model.message);
  });

  // Pass 338: the spoken Ask / Check line above was shipped markup bound to
  // nothing, so the motion stage could be played, stepped and scrubbed but
  // never asked a question in words. This binds it to the same solved
  // studio model the stage animates: an ask may rewrite the document mass
  // (through the one undoable apply path) and/or set the studio force, then
  // seeks the stage and explains the analytic state. Every refusal is
  // validated BEFORE any edit, so "Nothing moved" is always true, and the
  // single announceVisible at the end is the only voice of a successful ask.
  const motionPracticeStatus = el<HTMLElement>("motion-practice-status");
  let motionPractice: SpokenPractice | null = null;

  const refuseMotionAsk = (message: string): void => {
    motionPracticeStatus.textContent = message;
    announceVisible(message);
  };

  // Pass 342: ONE ask runner for both entries. The dedicated Ask field and
  // the main voice field ("push two kilograms with six newtons for two
  // seconds") previously diverged: the dedicated field drove the stage, the
  // main field answered "did not catch". Every refusal is validated before
  // any edit; the optional voice entry may load the mechanics example, but
  // only AFTER the seconds/mass/force value refusals, so a refused voice ask
  // still leaves the document untouched. Returns true only on a seeked ask.
  function runMotionAsk(text: string, fromVoice = false): boolean {
      const request = parseSpokenPhysicsUtterance(text);
      if (!request) {
        refuseMotionAsk(
          "I could not hear a mass, force or time in that. Try \u201Cpush two kilograms with six newtons for two seconds\u201D or \u201Chow far after 2 seconds?\u201D Nothing moved.",
        );
        return false;
      }
      if (request.seconds !== null) {
        const refusal = spokenSecondsRefusal(request.seconds);
        if (refusal) {
          refuseMotionAsk(refusal);
          return false;
        }
      }
      let massNodeId: string | null = null;
      let massCurrentValue = "";
      if (request.mass !== null) {
        if (!Number.isFinite(request.mass) || request.mass <= 0) {
          refuseMotionAsk(
            `A mass of ${formatNumber(request.mass)} kg cannot be pushed: mass must be greater than zero. Nothing moved.`,
          );
          return false;
        }
      }
      if (
        request.force !== null &&
        (!Number.isFinite(request.force) || Math.abs(request.force) > PHYSICS_STUDIO.maxMagnitude)
      ) {
        refuseMotionAsk(
          `A force of ${formatNumber(request.force)} N is outside what this studio accepts (up to ${formatNumber(PHYSICS_STUDIO.maxMagnitude)} N). Nothing moved.`,
        );
        return false;
      }
      // Pass 342: voice entry from another subject loads the mechanics
      // example (the only document with a mass) so the ask can proceed,
      // mirroring ensureMolecule. Refused values above never reach this.
      if (fromVoice && state.pack !== "mech") loadMechanicsExample();
      if (fromVoice) el<HTMLInputElement>("motion-ask-input").value = text;
      if (request.mass !== null) {
        const first = authoredMassQuantities(state.tree)[0];
        if (!first) {
          refuseMotionAsk(
            "This document states no mass to change. Add a number followed by kg, for example 2 kg, then ask again. Nothing moved.",
          );
          return false;
        }
        massNodeId = first.nodeId;
        massCurrentValue = findNode(state.tree, first.nodeId)?.value ?? "";
      }
      if (massNodeId !== null && request.mass !== null) {
        apply({
          type: "set-value",
          nodeId: massNodeId,
          value: massValueForNode(massCurrentValue, request.mass),
        });
      }
      if (request.force !== null) {
        physMode = "acceleration";
        physModeForce.checked = false;
        physModeAcceleration.checked = true;
        physInput.value = String(request.force);
      }
      renderPhysStudio();
      const params = motionStage.snapshot().params;
      if (!params) {
        motionPractice = null;
        const model = physicsStudioFor(state.tree, physMode, physInput.value);
        refuseMotionAsk(
          model.ok
            ? "The motion stage has no solved model yet, so nothing moved. Solve the studio above first."
            : model.message,
        );
        return false;
      }
      const seconds = request.seconds ?? motionStage.snapshot().t;
      const snap = motionStage.seekSilent(seconds);
      if (!snap.params) {
        motionPractice = null;
        refuseMotionAsk("The motion stage has no solved model yet, so nothing moved.");
        return false;
      }
      const practice = buildPracticeQuestion(snap.params, snap.t);
      motionPractice = practice;
      motionPracticeStatus.textContent = practice.prompt;
      announceVisible(`${spokenPhysicsExplanation(snap.params, snap)} ${practice.prompt}`);
    return true;
  }

  // Pass 342: a successful voice ask must be VISIBLE, like revealMolecule.
  // The studio is hidden unless the pack is mech, so loading mechanics (in
  // the runner) unhides it; this scrolls and focuses the stage. Refusals
  // never call it: focus stays on the voice field.
  function revealMotion(): void {
    const canvas = el<HTMLCanvasElement>("motion-canvas");
    canvas.scrollIntoView({ block: "start" });
    canvas.focus({ preventScroll: true });
  }

  bindSpokenPhysicsControls({
    askInput: el<HTMLInputElement>("motion-ask-input") as never,
    askButton: el<HTMLButtonElement>("motion-ask-button") as never,
    answerInput: el<HTMLInputElement>("motion-answer-input") as never,
    checkButton: el<HTMLButtonElement>("motion-answer-button") as never,
    onAsk: (text) => { runMotionAsk(text); },
    onCheck: (text) => {
      if (!motionPractice) {
        const message =
          "Ask a motion question first, then check your answer. I have not marked anything wrong.";
        motionPracticeStatus.textContent = message;
        announceVisible(message);
        return;
      }
      const check = checkPracticeAnswer(text, motionPractice.expectedDisplacement);
      motionPracticeStatus.textContent = check.message;
      announceVisible(check.message);
    },
  });

  // Pass 377: spoken chemistry, mounted in the Tools panel as
  // #spoken-chemistry. One runner for the dedicated Ask field: every
  // refusal is validated before any edit, the single announceVisible at
  // the end is the only voice of a successful ask (the viewer announces
  // its own atom/rotation steps, so those paths only update the visible
  // status line), and focus never moves — the learner stays in the field.
  // The chemistry example is loaded only to reach a reaction to talk
  // about, mirroring the spoken-physics voice entry.
  const chemSpokenStatus = el<HTMLElement>("spoken-chemistry-status");
  let chemSpokenQuiz: SpokenChemistryQuiz | null = null;

  const refuseChemAsk = (message: string): void => {
    chemSpokenStatus.textContent = message;
    announceVisible(message);
  };
  const speakChem = (message: string): void => {
    chemSpokenStatus.textContent = message;
    announceVisible(message);
  };

  function ensureChemStudio(): ReturnType<typeof chemistryStudioFor> {
    let studio = chemistryStudioFor(state.tree);
    if (!studio) {
      loadChemistryExample();
      studio = chemistryStudioFor(state.tree);
    }
    return studio;
  }

  /** Selects a named species silently; speaks the refusal when absent. */
  function selectChemSpecies(formula: string | null): boolean {
    if (!formula) return true;
    if (moleculeViewer.getModel()?.formula === formula) return true;
    if (moleculeViewer.selectFormula(formula, { announce: false })) return true;
    refuseChemAsk(
      `${formula} is not a species in the current reaction, so there is no ${formula} molecule to show. Nothing changed.`,
    );
    return false;
  }

  function runChemAsk(text: string): void {
    const request = parseSpokenChemistryUtterance(text);
    if (!request) {
      refuseChemAsk(
        "I could not hear a chemistry action in that. Try \u201Cshow water\u201D, \u201Cdescribe the shape\u201D, \u201Cnext atom\u201D, \u201Cbalance\u201D, \u201Chint\u201D or \u201Cquiz me\u201D. Nothing changed.",
      );
      return;
    }
    if (request.action === "balance") {
      const model = chemistryStudioFor(state.tree);
      if (!model) {
        refuseChemAsk(`${CHEMISTRY_STUDIO_REFUSAL} Nothing changed.`);
        return;
      }
      const proposal = balanceProposal(model.species);
      if (!proposal.ok) {
        refuseChemAsk(`${proposal.message} Nothing changed.`);
        return;
      }
      if (proposal.unchanged) {
        speakChem(`Already balanced as ${proposal.equation}; no coefficient changed.`);
        return;
      }
      apply({
        type: "set-values",
        edits: proposal.coefficients.map((entry) => ({ nodeId: entry.nodeId, value: entry.value })),
        notice: `Balanced as ${proposal.equation}.`,
      });
      chemSpokenQuiz = null;
      speakChem(`${balanceSentence(chemistryStudioFor(state.tree))} Balanced as ${proposal.equation}.`);
      return;
    }
    const studio = ensureChemStudio();
    if (!studio) {
      refuseChemAsk(`${CHEMISTRY_STUDIO_REFUSAL} Nothing changed.`);
      return;
    }
    if (request.action === "hint") {
      speakChem(hintSentence(studio));
      return;
    }
    if (request.action === "quiz") {
      const quiz = buildChemistryQuiz(studio);
      if (!quiz) {
        refuseChemAsk("No element counts to quiz on in this reaction. Nothing changed.");
        return;
      }
      chemSpokenQuiz = quiz;
      speakChem(quiz.prompt);
      return;
    }
    if (!selectChemSpecies(request.formula)) return;
    const model = moleculeViewer.getModel();
    if (request.action === "show") {
      speakChem(describeSpeciesSentence(studio, request.formula, model));
      return;
    }
    if (request.action === "describe") {
      if (!model) {
        speakChem(describeSpeciesSentence(studio, request.formula, model));
        return;
      }
      speakChem(`${describeShapeSentence(model)} ${describeSpeciesSentence(studio, request.formula, model)}`);
      return;
    }
    if (!model) {
      refuseChemAsk(describeSpeciesSentence(studio, request.formula, model));
      return;
    }
    if (request.action === "next-atom" || request.action === "previous-atom") {
      const delta = request.action === "next-atom" ? 1 : -1;
      const from = moleculeViewer.getView().selected + 1;
      if (!moleculeViewer.stepAtom(delta)) {
        refuseChemAsk("No atom to step to in this molecule. Nothing changed.");
        return;
      }
      const now = moleculeViewer.getView().selected + 1;
      void nextAtomPosition(model, from, delta);
      chemSpokenStatus.textContent = describeAtomAt(model, now);
      return;
    }
    if (request.action === "selected-atom") {
      if (!moleculeViewer.describeSelectedAtom()) {
        refuseChemAsk("No selected atom to describe. Nothing changed.");
        return;
      }
      chemSpokenStatus.textContent = describeAtomAt(model, moleculeViewer.getView().selected + 1);
      return;
    }
    if (request.action === "rotate") {
      const direction = request.direction ?? "right";
      if (!moleculeViewer.rotate(direction)) {
        refuseChemAsk("The molecule could not be rotated. Nothing changed.");
        return;
      }
      chemSpokenStatus.textContent = `Rotated ${direction}. ${describeShapeSentence(model)}`;
    }
  }

  bindSpokenChemistryControls({
    askInput: el<HTMLInputElement>("spoken-chemistry-ask-input") as never,
    askButton: el<HTMLButtonElement>("spoken-chemistry-ask-button") as never,
    answerInput: el<HTMLInputElement>("spoken-chemistry-answer-input") as never,
    checkButton: el<HTMLButtonElement>("spoken-chemistry-check-button") as never,
    onAsk: (text) => { runChemAsk(text); },
    onCheck: (text) => {
      const check = checkChemistryAnswer(text, chemSpokenQuiz);
      chemSpokenStatus.textContent = check.message;
      announceVisible(check.message);
    },
  });

  // Pass 383 (#fluid-speech): corrections interrupt and replace the last
  // spoken line. Every outcome goes through announceVisible — the one path
  // that cancels queued browser speech before the new line — or the shared
  // settings patch, so the correction field can never fork speech routing
  // or double-speak into a screen reader. Focus never moves.
  const fluidSpeechStatus = el<HTMLElement>("fluid-speech-status");
  function runFluidSpeechIntent(intent: FluidSpeechIntent): void {
    switch (intent.kind) {
      case "correction":
        fluidSpeechStatus.textContent = `Corrected — ${intent.text}`;
        announceVisible(intent.text);
        return;
      case "repeat":
        fluidSpeechStatus.textContent = "Repeating the last line.";
        handleShortcut("repeat-announcement");
        return;
      case "slower": {
        const next = resolveSpeechSpeedCommand(
          { kind: "speech-speed", mode: "slower" },
          state.settings.speechSpeed,
        );
        if (next === state.settings.speechSpeed) {
          fluidSpeechStatus.textContent = `Already at the slowest speed, ${speedLabel(next)}.`;
          announceVisible(`Already at the slowest speech speed, ${speedLabel(next)}.`);
          return;
        }
        fluidSpeechStatus.textContent = `Slower — ${speedLabel(next)}.`;
        apply({ type: "settings", patch: { speechSpeed: next } });
        return;
      }
      case "speed": {
        const next = resolveSpeechSpeedCommand(intent.command, state.settings.speechSpeed);
        if (intent.command.mode === "query" || next === state.settings.speechSpeed) {
          fluidSpeechStatus.textContent = `Speech speed ${speedLabel(next)}.`;
          announceVisible(`Speech speed ${speedLabel(next)}.`);
          return;
        }
        fluidSpeechStatus.textContent = `Speech speed ${speedLabel(next)}.`;
        apply({ type: "settings", patch: { speechSpeed: next } });
        return;
      }
      case "stop":
        fluidSpeechStatus.textContent = "Stopped. Nothing is queued.";
        stopAudio();
        return;
      case "unknown":
        fluidSpeechStatus.textContent = intent.message;
        announceVisible(intent.message);
        return;
    }
  }
  bindFluidSpeechControls({
    input: el<HTMLInputElement>("fluid-speech-correction-input") as never,
    useButton: el<HTMLButtonElement>("fluid-speech-use-button") as never,
    repeatButton: el<HTMLButtonElement>("fluid-speech-repeat-button") as never,
    slowerButton: el<HTMLButtonElement>("fluid-speech-slower-button") as never,
    stopButton: el<HTMLButtonElement>("fluid-speech-stop-button") as never,
    onSubmit: (text) => { runFluidSpeechIntent(parseFluidSpeechInput(text)); },
    onAction: (intent) => { runFluidSpeechIntent(intent); },
  });

  function render(): void {
    graphModel = piecewiseMode
      ? piecewiseGraphModel(PIECEWISE_DEMO)
      : buildGraphModel(state.tree);
    // A blank equation and the piecewise example have no quadratic landmarks to
    // compare: the next D explains the command instead of inventing a diff.
    // This also covers C, U/Y back to an empty document and the reset button.
    if (piecewiseMode || equationIsEmpty()) changeWatch.reset(null);
    const selectedId = state.cursor.nodeId;
    const selected = findNode(state.tree, selectedId);

    expression.replaceChildren(
      renderMath(state.tree, {
        selectedId,
        idPrefix: "expr",
        onSelect: (id) => apply({ type: "select", nodeId: id }),
      }),
    );
    // Review 81: the focusable group owns the virtual cursor, so it points at
    // the selected node. Chromium does not expose aria-current on these nodes.
    syncActiveDescendant(expression, selectedId);
    // Pass 77: the caption pair comes from one tested helper. A blank document
    // must not inherit the demo's expression string from the graph fallback.
    const caption = equationCaption({
      expression: graphModel.expression,
      blank: equationIsEmpty(),
      piecewise: piecewiseMode,
      // Pass 172: the caption must not present the graph's demo fallback as the
      // author's equation. `source` is "demo" exactly when the document is not a
      // readable quadratic.
      source: graphModel.source,
    });
    el("expression-summary").textContent = caption.summary;
    el("equation-status").textContent = caption.status;
    if (document.querySelector("#subjects")) {
      const pack = state.tree.nodes[state.tree.root]?.pack || state.pack;
      const science = pack === "chem" || pack === "mech";
      for (const [name, kind] of [["math","algebra"],["chem","chem"],["phys","mech"]]) {
        el("subject-" + name).setAttribute("aria-pressed", String(pack === kind));
      }
      el("science-guide").hidden = !science;
      el("science-guide").textContent = pack === "chem"
        ? "Reaction balance · Select a coefficient or subscript to edit it. Compare the atom counts on both sides. U undoes an edit."
        : "Mechanics · Select the mass or unit to edit it. Try a negative mass and check the feedback. U undoes an edit.";
      for (const id of ["quick-play","quick-stop"]) el(id).hidden = science;
    }
    el("cursor-line").textContent = `Depth ${state.cursor.depth}. ${describeCursor(
      state.tree,
      state.cursor,
      state.settings.register,
    )}`;

    if (document.activeElement !== valueInput) valueInput.value = selected?.value ?? "";
    // The visible label owns the field name (WCAG 2.5.3 Label in Name). The
    // selected node is appended inside that label in a visually hidden span, so
    // speech input hears "Selected node value of exponent 2" — a phrase that
    // starts with the words on screen. A replacing `aria-label` ("Value of
    // exponent 2") used to leave "Selected node value" as unassociated text.
    el("value-node").textContent = selected ? ` of ${nodeLabel(selected)}` : "";
    // Capture before the flags flip: a focused button that switches itself off
    // cannot keep focus, and dropping it to <body> loses the reader's place.
    buttonFocus.capture();
    el<HTMLButtonElement>("remove-button").disabled = !selected || selected.parent === null;
    // The button is a discoverable echo of the U key: it is only enabled when a
    // snapshot exists, so it can never promise an undo the reducer would refuse.
    const undoButton = el<HTMLButtonElement>("undo-button");
    undoButton.disabled = state.history.length === 0;
    undoButton.textContent = state.history.length === 0 ? "Undo" : `Undo (${state.history.length})`;
    // Pass 173: say what U and Y would do before they are pressed. The hint is
    // the aria-describedby target of both buttons, so the pending label reaches
    // a screen reader on focus rather than only after the edit is taken back.
    setTextIfChanged(el("history-hint"), historyPreview(state.history, state.future).speech);
    // Redo is only offered when U has left a branch to return to, so the button
    // can never promise a redo the reducer would refuse.
    const redoButton = el<HTMLButtonElement>("redo-button");
    redoButton.disabled = state.future.length === 0;
    redoButton.textContent = state.future.length === 0 ? "Redo" : `Redo (${state.future.length})`;
    if (buttonFocus.settle() === expression) {
      status.textContent = `${status.textContent} Focus returned to the equation.`.trim();
    }

    packSelect.value = state.pack;
    const pack = PACK_OPTIONS.find((option) => option.value === state.pack);
    el("pack-hint").textContent = `${pack?.hint ?? ""} The palette inserts into the selected node's level.`;
    renderPalette();

    renderGraph(graphModel);
    updateMarker();
    if (piecewiseMode) {
      renderCoordinateRows(
        piecewiseTableRows(PIECEWISE_DEMO),
        "Exact values for the piecewise example. Open branch ends appear twice with the value the function actually takes, so nothing is inferred across a jump.",
      );
    } else if (equationIsEmpty()) {
      renderEmptyGraph();
    } else {
      // A quadratic graph always has coefficients; the fallback keeps the
      // coordinate table exact even if a model omits them.
      renderCoordinates({
        ...graphModel,
        coefficients: graphModel.coefficients ?? QUADRATIC_DEMO.coefficients,
      });
    }
    syncSettingInputs();
    // Order matters: refreshProbeReadout() drops a stale answer when the
    // document stops being a quadratic, so the dot is drawn afterwards and can
    // never outlive the text it belongs to.
    refreshProbeReadout();
    updateProbeMarker();
    // Same rule for the inverse readout: an edit re-solves silently, so the
    // two lines can never describe two different curves.
    refreshHeightReadout();
    // Pass 217: the chemistry studio is rendered after the readouts so its
    // counts never describe an older document than the validator's ledger.
    const studioPack = state.tree.nodes[state.tree.root]?.pack || state.pack;
    chemStudio.hidden = studioPack !== "chem";
    if (studioPack === "chem") renderChemStudio();
    // Pass 246: the force studio is a mechanics view only. It reads the same
    // document as the validator, so hiding it for chemistry/maths keeps one
    // source of truth for the mass.
    physStudio.hidden = studioPack !== "mech";
    // Pass 296: a hidden panel pauses the clock (never auto-resumes), and
    // reduced motion pauses playback while leaving Play an explicit choice.
    motionStage.setVisible(studioPack === "mech");
    motionStage.setReducedMotion(state.settings.reducedMotion);
    if (studioPack === "mech") renderPhysStudio();

    document.documentElement.dataset.reducedMotion = String(state.settings.reducedMotion);
    const support = detectHapticSupport(
      typeof navigator === "undefined" ? null : (navigator as { vibrate?: unknown }),
    );
    el("haptic-support").textContent = support.available
      ? "Vibration is available. Disable haptics to silence the motor while keeping the visual chip."
      : "This device does not expose vibration, so the visible chip is the haptic fallback.";

    const report = reportFor(state);
    el("validation").textContent = validationSummary(report);
    el("validation").dataset.state = validationState(report);
    refreshBalanceLedger();
    refreshExport();
    el("mirror-badge").textContent = mirror.supported ? "local · channel" : "local preview";

    publishMirror();

    if (store) {
      saveState(store, {
        tree: state.tree,
        cursorId: state.cursor.nodeId,
        pack: state.pack,
        settings: state.settings,
      });
    }
  }

  function announce(text: string, haptic: "" | Parameters<Presenter["announce"]>[1] = ""): void {
    if (haptic) lastHaptic = haptic;
    // The mirror's "current speech line" follows every line the instrument
    // speaks, not only tree transitions (docs/STATUS.md A14, review-7).
    state = { ...state, speechLine: text };
    if (voiceLoop.state() !== "idle" && voiceLoop.speaking !== undefined) {
      // While the orb loop owns the microphone/turn, route announcements
      // through its provider router and echo guard so Presenter's browser
      // voice can never talk over the orb's streamed voice.
      try {
        void voiceLoop.say(text);
      } catch {
        presenter.announce(text, haptic || null);
      }
    } else {
      presenter.announce(text, haptic || null);
    }
    publishMirror();
  }

  /**
   * Pass 163: graph lines were spoken and mirrored but never written to the
   * visible status line, unlike every tree command (`apply`) and the summary,
   * change and vertex-cue commands. On a machine with no browser speech voices
   * — headless Chromium, or a Linux box without TTS — `S` and its "Speak
   * coordinates" button therefore changed nothing on screen at all: measured
   * against the built bundle, every visible text node after a click equalled
   * the one before it, so a recording made without usable audio had no evidence
   * for the demo's 0:36 beat. One sentence, two destinations: `#status` is
   * aria-live="off", so the visible copy adds no second announcement to the
   * single screen-reader channel.
   *
   * Pass 166 generalises the rule past the graph. Every command whose whole
   * result *is* a spoken sentence - the graph lines, the named-point steps and
   * the five read-out commands (W, L, I, A, R) - writes that sentence here.
   * Measured against the built bundle before this change, `]`, `[`, W, L, I, A
   * and R left `#status` on the boot sentence or untouched entirely while the
   * speech line and the hidden mirror moved on, so a muted machine showed a
   * marker jump for `]` with no words for the point it reached. Commands that
   * already own a visible result (dialog opening, cursor moves, edits) keep
   * their own wording; this helper is for read-outs, not a blanket redirect.
   */
  function announceVisible(text: string, haptic: "" | Parameters<Presenter["announce"]>[1] = "", components?: unknown[]): void {
    status.textContent = text;
    announce(text, haptic);
    showVisualFor(text);
    // Pass 46 (marker: wire-a2ui-lesson): the visible reply is mirrored into
    // the accessible lesson surface (structured heading/explanation/math,
    // quiz buttons, hint, status). Pure idle lines leave it untouched.
    try {
      const title = typeof lesson?.title === "string" ? lesson.title : null;
      lessonSurface.show(text, { title, silent: true, ...(components && components.length > 0 ? { components } : {}) });
    } catch { /* the surface can never break a reply */ }
  }

  /**
   * Pass 489: the voice agent chooses a provisional visual from the sentence
   * it just spoke. The factory draws it near the orb (data-provisional=true,
   * aria-hidden until confirmed) and erases it on clear / next / got it.
   */
  function showVisualFor(text: string): void {
    const choice = chooseVisual(text, state.pack);
    // Pass 154 (marker: manim-clip-none-path): the cached Manim clip plays for
    // EVERY non-empty reply with a matching clip, independent of the
    // provisional visual choice. Playwright probe pass 150 measured a slope
    // reply ("The slope is rise over run ...") matching the slope clip but
    // drawing no figure[data-manim-clips] in #visual-stage, because the
    // `choice.kind === "none"` early return below ran first.
    try { playManimClipFor(text); } catch { /* the clip never breaks a reply */ }
    if (choice.kind === "none") return;
    const label = visualLabelFor(choice);
    // Pass 500: every visual carries a spoken alternative built from its own
    // data (marker: speech-format-wired) so the eye and the ear agree.
    const alternative = textAlternative(choice.kind, choice.data);
    // pass 147 (marker: visual-factory-illegal-invocation): a visual or render
    // failure must never throw back into announceVisible()/speak(), where the
    // tutor-panel catch would replace a delivered reply with the
    // "I could not reach the tutor" fallback. Each renderer is isolated.
    if (alternative) {
      try {
        visualFactory.show(choice.kind, choice.data, {
          ...(label ? { label } : {}),
          alternative,
        });
      } catch { /* the reply stands even when the figure cannot be drawn */ }
    } else {
      try { visualFactory.show(choice.kind, choice.data, label ? { label } : {}); } catch { /* see above */ }
    }
    // The plot stays visible alongside the clip: playManimClipFor() above
    // never clears plotWiring.
    try { showPlotFor(choice.kind, choice.data); } catch { /* the plot never breaks a reply */ }
  }

  // Pass 60 (marker: wire-manim-clips): play a cached Manim clip when the
  // learner's topic matches one. The manifest is fetched lazily once from
  // same-origin /manim/clips.json and cached; any failure is a quiet no-op so
  // the orb and the other visuals never depend on it.
  let clipsPromise: Promise<ClipManifest | null> | null = null;
  let clipsTimer: number | null = null;
  function loadManimManifest(): Promise<ClipManifest | null> {
    if (!clipsPromise) {
      clipsPromise = loadCachedManimManifest().then((data) => {
        return validateManifest(data).ok ? (data as ClipManifest) : null;
      });
    }
    return clipsPromise;
  }
  function stopManimLoop(): void {
    if (clipsTimer !== null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(clipsTimer);
    clipsTimer = null;
  }
  // Pass 150 (marker: manim-clip-matching): clip selection lives in the pure
  // matcher src/ui/manim-clip-match.ts so it is unit-testable and honest about
  // the real manifest (x-squared-roots, slope-rise-over-run; no fraction clip).
  function manimClipForText(manifest: ClipManifest, text: string): ManimClip | null {
    return matchManimClip(manifest, text);
  }
  function stopManimClip(): void {
    stopManimLoop();
    manimClips.clear();
  }
  function playManimClipFor(text: string): void {
    stopManimLoop();
    void loadManimManifest().then((manifest) => {
      if (!manifest) return;
      const clip = manimClipForText(manifest, text);
      if (!clip) { stopManimClip(); return; }
      manimClips.show(clip);
      if (state.settings.reducedMotion) {
        manimClips.tick(clip.durationMs);
        return;
      }
      const start = typeof performance !== "undefined" ? performance.now() : Date.now();
      const step = (): void => {
        if (!manimClips.playing()) { clipsTimer = null; return; }
        const now = typeof performance !== "undefined" ? performance.now() : Date.now();
        const elapsed = now - start;
        manimClips.tick(elapsed);
        if (elapsed >= manimClips.durationMs()) { clipsTimer = null; return; }
        clipsTimer = requestAnimationFrame(step);
      };
      clipsTimer = requestAnimationFrame(step);
    });
  }

  function apply(action: AppAction): void {
    const result = reduce(state, action);
    state = result.state;
    presenter.setMode(state.settings.announcementMode);
    presenter.setRegister(state.settings.register);
    presenter.setSpeechSpeed(state.settings.speechSpeed);
    presenter.setHaptics(state.settings.haptics);
    if (result.announcement) {
      // BUILD-SPEC-v1 §10: the mirror shows the haptic class of the node the
      // student is on now, so a move to a node with no cue must clear it
      // instead of leaving the previous cue sticky.
      lastHaptic = result.announcement.hapticClass ?? "";
      announce(result.announcement.text, result.announcement.hapticClass ?? "");
      // The visible status line describes the command that just ran. Tree
      // transitions only spoke, so the sighted status kept the previous
      // command's sentence: after C the fresh document said "Empty equation
      // ready" through five successful inserts, contradicting the equation on
      // screen. Mirror the announcement so the line stays true.
      status.textContent = result.announcement.text;
    }
    render();
    // Measured in Chromium: after `U` on a dictate the voice note still offered
    // "U to undo" over the demo document, and after a later edit it still named
    // the replaced apply. Re-sync on every transition, including undo/redo.
    voiceControl?.sync(state.tree, state.history.length > 0, state.future.length > 0);
  }

  /**
   * True when the document is an empty equation (nothing but the root row).
   * The graph, its spoken points and the exact table read coefficients from the
   * tree and fall back to the demo when they find none, so every graph command
   * has to say "nothing yet" instead of describing the demo curve.
   */
  function equationIsEmpty(): boolean {
    return !piecewiseMode && isBlankEquation(state.tree);
  }

  /**
   * Pass 53: the sentence every graph readout prepends when the panel is
   * showing the demo because the document is not a readable quadratic. Empty
   * for the authored quadratic, the empty document and the piecewise example,
   * which each have their own honest state.
   */
  function graphFallbackNotice(): string {
    return !piecewiseMode && graphModel.source === "demo" && !equationIsEmpty()
      ? GRAPH_FALLBACK_NOTICE
      : "";
  }

  /**
   * Pass 170: the quadrant is geometry of the picture frame; the curve's own
   * shape (which side of the turn, which side of the roots) is what a sighted
   * reader takes from the drawn line and had no sentence in speech. Appended to
   * the sentence the point read-out already speaks, so both destinations stay
   * one sentence, and only when the panel holds a curve that has a turning
   * point (the piecewise fallback and a blank document have none).
   */
  function withPointPlace(sentence: string, point: GraphPoint): string {
    const shape = graphModel.coefficients
      ? pointStructure(graphModel.coefficients, point)
      : null;
    return shape ? `${sentence} ${shape.speech}` : sentence;
  }

  function speakCurrentPoint(): void {
    if (equationIsEmpty()) {
      announceVisible("The equation is empty, so there is no graph point yet. Insert a term to begin.");
      return;
    }
    const point = currentPoint();
    if (!point) return;
    const notice = graphFallbackNotice();
    const lead = notice ? `${notice} ` : "";
    // The piecewise sample grid ends each branch at its window edge, so one
    // sample per jump sits on an open end and holds a limit, not a value.
    const openEnd = graphModel.breakpoints ? openEndNote(graphModel.breakpoints, point) : "";
    const tail = openEnd ? ` ${openEnd}` : "";
    const named = currentNamedPoint();
    if (named) {
      const index = graphModel.coordinateRows.indexOf(named);
      announceVisible(
        withPointPlace(
          `${lead}Named point ${index + 1} of ${graphModel.coordinateRows.length}: ${named.label}, ${graphPointSpeech(point)}.${tail}`,
          point,
        ),
      );
      return;
    }
    announceVisible(
      withPointPlace(
        `${lead}Selected graph point ${scrubIndex + 1} of ${graphModel.points.length}. ${graphPointSpeech(point)}.${tail}`,
        point,
      ),
    );
  }

  /** A7: switches the graph panel between the quadratic document and the piecewise fallback. */
  function togglePiecewise(): void {
    // Tones compiled from the quadratic would describe a graph that is no
    // longer on screen, so the switch cancels them instead of letting the
    // panel say "sound withheld" while a sweep keeps playing.
    cancelSweep();
    piecewiseMode = !piecewiseMode;
    scrubIndex = 0;
    namedPointLabel = null;
    const button = el<HTMLButtonElement>("piecewise-button");
    button.textContent = piecewiseMode ? "Back to quadratic graph" : "Piecewise example";
    button.setAttribute("aria-pressed", String(piecewiseMode));
    render();
    if (piecewiseMode) {
      const plan = piecewiseFallback(PIECEWISE_DEMO);
      status.textContent = plan.reason;
      announce(`Piecewise example loaded. ${plan.speech}`);
      return;
    }
    status.textContent = "Quadratic graph restored. Play sweep is available again.";
    announce("Quadratic graph restored. Play sweep is available again.");
  }

  /**
   * Pass 194 (F109-1): the plain sweep is one pass with no fixed pitches, so a
   * teacher could hear the shape but never a value. This plays the two (or
   * three) reference tones the sweep is mapped onto, named with their exact
   * values, and then stops. It is a separate cue on purpose: it does not change
   * the sweep, the sample count or the sample order.
   */
  /**
   * Pass 197: Shift+S reads the pitch map backwards. The scale names the tones
   * the sweep runs between; this names the tone of the sample the student is
   * standing on, using the same map and therefore the same frequency the sweep
   * would use, then sounds it once so the number can be checked by ear rather
   * than believed.
   */
  function speakPointPitch(): void {
    if (piecewiseMode) {
      const plan = piecewiseFallback(PIECEWISE_DEMO);
      status.textContent = plan.reason;
      announce(plan.speech);
      return;
    }
    if (equationIsEmpty()) {
      announceVisible("The equation is empty, so there is no graph point to pitch yet. Insert a term to begin.");
      return;
    }
    if (graphFallbackNotice()) {
      announce(`${GRAPH_FALLBACK_NOTICE} A pitch would belong to the demo curve, not to your document.`);
      status.textContent = "No point pitch: the graph is the demo, not this document.";
      return;
    }
    const point = currentPoint();
    if (!point) {
      announceVisible("No graph point to pitch yet.");
      return;
    }
    const pitch = pitchOfPoint(point, { viewport: graphModel.viewport });
    if (!pitch) {
      announceVisible("No pitch for this sample: its y value is unreadable.");
      return;
    }
    announceVisible(pitch.speech);
    const generation = (sweepGeneration += 1);
    void presenter
      .play([
        {
          index: 0,
          startMs: 0,
          frequencyHz: pitch.frequencyHz,
          pan: 0,
          gain: NO_DELTA_GAIN,
        },
      ])
      .catch(() => {
        if (generation !== sweepGeneration) return;
        status.textContent = "Sonification is unavailable in this browser.";
      });
  }

  function playPitchScale(): void {
    if (piecewiseMode) {
      const plan = piecewiseFallback(PIECEWISE_DEMO);
      cancelSweep();
      status.textContent = plan.reason;
      announce(plan.speech);
      return;
    }
    if (equationIsEmpty()) {
      status.textContent = "No pitch scale: the equation is empty.";
      announce("The equation is empty, so there is no graph to calibrate yet.");
      return;
    }
    if (graphFallbackNotice()) {
      cancelSweep();
      status.textContent = "No pitch scale: the graph is the demo, not this document.";
      announce(`${GRAPH_FALLBACK_NOTICE} The pitch scale is withheld because the curve is not yours.`);
      return;
    }
    const scale = pitchScaleFor(graphModel.points, { viewport: graphModel.viewport });
    if (!scale) {
      cancelSweep();
      status.textContent = "No pitch scale: the graph has no readable samples.";
      announce("The graph has no readable samples, so there is no pitch scale to play.");
      return;
    }
    const count = scale.anchors.length;
    const generation = (sweepGeneration += 1);
    sweepPlaying = true;
    status.textContent = `Pitch scale: ${count} reference ${count === 1 ? "tone" : "tones"}, then Play sweep replays the curve between them.`;
    announce(scale.speech);
    void presenter
      .play(scale.tones)
      .then((started) => {
        if (generation !== sweepGeneration) return;
        status.textContent = `Pitch scale finished: ${started} of ${scale.tones.length} reference tones started. Press P to hear the curve between them.`;
      })
      .catch(() => {
        if (generation !== sweepGeneration) return;
        status.textContent = "Sonification is unavailable in this browser.";
      })
      .finally(() => {
        if (generation !== sweepGeneration) return;
        sweepPlaying = false;
      });
  }

  function playSweep(): void {
    if (piecewiseMode) {
      // A7: a sweep would imply values the function does not have, so the
      // fallback replaces it with exact speech and the coordinate table.
      const plan = piecewiseFallback(PIECEWISE_DEMO);
      cancelSweep();
      status.textContent = plan.reason;
      announce(plan.speech);
      return;
    }
    if (equationIsEmpty()) {
      status.textContent = "No sweep: the equation is empty.";
      announce("The equation is empty, so there is no graph to play yet.");
      return;
    }
    if (graphFallbackNotice()) {
      cancelSweep();
      status.textContent = "No sweep: the graph is the demo, not this document.";
      announce(`${GRAPH_FALLBACK_NOTICE} Playback is withheld because the curve is not yours.`);
      return;
    }
    const tones = compileSeries(graphModel.points, { viewport: graphModel.viewport });
    const generation = (sweepGeneration += 1);
    status.textContent = `Playing ${tones.length} tones left to right.`;
    sweepPlaying = true;
    void presenter
      .play(tones)
      .then((started) => {
        if (generation !== sweepGeneration) return;
        status.textContent = `Sweep finished: ${started} of ${tones.length} tones started.`;
      })
      .catch(() => {
        if (generation !== sweepGeneration) return;
        status.textContent = "Sonification is unavailable in this browser.";
      })
      .finally(() => {
        if (generation !== sweepGeneration) return;
        sweepPlaying = false;
      });
  }

  /**
   * Pass 29 (F013-1, sign-aware half): the plain sweep normalises pitch across
   * the curve's own minimum and maximum, so a curve that dips below zero and
   * one that never does can start on the same pitch. This mode holds pitch as
   * the y channel but anchors y = 0 on a spoken-about reference tone, then
   * keeps every below-zero sample under it and every above-zero sample over
   * it, so "below the x-axis" is audible without consulting the picture.
   */
  function playZeroLineSweep(): void {
    if (piecewiseMode) {
      const plan = piecewiseFallback(PIECEWISE_DEMO);
      cancelSweep();
      status.textContent = plan.reason;
      announce(plan.speech);
      return;
    }
    if (equationIsEmpty()) {
      status.textContent = "No zero-line sweep: the equation is empty.";
      announce("The equation is empty, so there is no graph to play yet.");
      return;
    }
    if (graphFallbackNotice()) {
      cancelSweep();
      status.textContent = "No zero-line sweep: the graph is the demo, not this document.";
      announce(`${GRAPH_FALLBACK_NOTICE} Playback is withheld because the curve is not yours.`);
      return;
    }
    const tones = compileSignAwareSeries(graphModel.points);
    const below = graphModel.points.filter((point) => point.y < 0).length;
    const above = graphModel.points.filter((point) => point.y > 0).length;
    const onAxis = graphModel.points.length - below - above;
    status.textContent =
      `Zero-line sweep: ${below} samples below the x-axis, ${above} above, ${onAxis} on it. ` +
      "The first tone is y equals zero.";
    announce(
      `Zero-line sweep. The first tone is y equals zero. ${below} of ${graphModel.points.length} samples are below the x-axis and sound lower; ${above} are above it and sound higher; ${onAxis} sit exactly on it.`,
    );
    const generation = (sweepGeneration += 1);
    sweepPlaying = true;
    void presenter
      .play(tones)
      .then((started) => {
        if (generation !== sweepGeneration) return;
        status.textContent = `Zero-line sweep finished: ${started} of ${tones.length} tones started.`;
      })
      .catch(() => {
        if (generation !== sweepGeneration) return;
        status.textContent = "Sonification is unavailable in this browser.";
      })
      .finally(() => {
        if (generation !== sweepGeneration) return;
        sweepPlaying = false;
      });
  }

  /**
   * Whole-shape summary. The exact-point shortcuts answer "what is here"; this
   * answers "what does the curve do", in the same speech channel, without
   * depending on a screen reader's graphics mode.
   */
  function speakGraphSummary(): void {
    if (piecewiseMode) {
      status.textContent = "No single shape: piecewise example.";
      announce(
        "The piecewise example has no single quadratic shape. Press T for its exact branch values, or leave the piecewise example to summarize the document.",
      );
      return;
    }
    if (equationIsEmpty()) {
      status.textContent = "No graph: the equation is empty.";
      announce("The equation is empty, so there is no graph shape to describe yet.");
      return;
    }
    const summary = appendGraphFrame(
      summarizeQuadratic(graphModel.coefficients ?? QUADRATIC_DEMO.coefficients),
      graphModel.viewport,
    );
    const fallback = graphFallbackNotice();
    el("graph-summary").textContent = fallback ? `${fallback} ${summary.readout}` : summary.readout;
    status.textContent = fallback ? "Demo graph shape spoken: not your equation." : "Graph shape summary spoken.";
    announce(fallback ? `${fallback} ${summary.speech}` : summary.speech);
  }

  /**
   * Pass 179: the visible atom ledger follows the document.
   *
   * Measured before this helper (built bundle, Chromium): after `B` on the
   * chemistry example the line read "H 4 = 4 · O 2 = 2 · balanced"; changing
   * the product coefficient to H made validation warn "H left 4, right 2; O
   * left 2, right 1" while the ledger still claimed balance. The line is now
   * recomputed from `state.tree` on every render. It is never announced:
   * `#balance-readout` is aria-live="off" and B remains the only spoken cue, so
   * a keyboard author is not narrated twice.
   *
   * A rhythm that is still sounding was compiled from the old counts, so an
   * edit stops the tones (`presenter.stop()` silences tones only, never the
   * speech announcement this render belongs to). Cursor moves do not change the
   * tree key, so walking to another atom does not cut a cue short.
   */
  function refreshBalanceLedger(): void {
    if (!balanceLedgerShown) return;
    el("balance-readout").textContent = balanceReadoutFor(state.tree);
    if (balanceCueKey !== null && balanceCueKey !== mirrorTreeKey(state.tree)) {
      balanceCueKey = null;
      void presenter.stop();
    }
  }

  /**
   * Pass 101 (F053-1 minimal): hear a reaction's atom counts as pulses.
   *
   * Before this, a balanced reaction was only silent: validation speaks when
   * atoms differ and says nothing when they agree, so "no warning" was the
   * whole evidence of balance and each element's two counts had to be read
   * off the tree. B plays one low pulse per reactant atom and one high pulse
   * per product atom for every element, then a high note for balanced or two
   * low notes for not balanced, and speaks the exact numbers so the rhythm is
   * never the only source of a value. Documents that are not a one-arrow
   * reaction refuse with the same rule validation uses.
   *
   * Pass 179: this is now the only writer of the spoken cue; the visible line
   * is kept current by `refreshBalanceLedger()` instead of being a snapshot.
   */
  function speakBalanceCue(): void {
    balanceLedgerShown = true;
    const cue = balanceCueFor(state.tree);
    if (!cue) {
      balanceCueKey = null;
      el("balance-readout").textContent = BALANCE_CUE_UNREADABLE;
      status.textContent = "No atom counts: not a one-arrow reaction.";
      announce(BALANCE_CUE_REFUSAL);
      return;
    }
    el("balance-readout").textContent = cue.readout;
    cancelSweep();
    if (cue.rhythmPlayed) {
      // Remember the document these pulses describe so an edit can stop them.
      balanceCueKey = mirrorTreeKey(state.tree);
      void presenter.play(cue.tones);
      status.textContent = `Atom-count cue: ${cue.balanced ? "balanced" : "not balanced"}, ${
        cue.elements.length
      } element${cue.elements.length === 1 ? "" : "s"} as pulses; low is left, high is right.`;
    } else {
      status.textContent = `Atom counts spoken; the pulse rhythm is skipped because a count is above ${BALANCE_CUE.maxPulses}.`;
    }
    announce(cue.speech);
  }

  /**
   * Pass 47 (reviewed F021-2): reports which named points moved since the last
   * reading, using the same exact rows the accessible table shows. A sighted
   * author watches the picture move; this is the equivalent for an author who
   * cannot, without replaying the whole shape summary.
   */
  function speakGraphChange(): void {
    if (piecewiseMode) {
      status.textContent = "No quadratic landmarks: piecewise example.";
      announce(
        "The piecewise example has no quadratic landmarks to compare. Leave the piecewise example, or press T for its exact branch values.",
      );
      return;
    }
    if (equationIsEmpty()) {
      status.textContent = "No graph: the equation is empty.";
      announce("The equation is empty, so there is no graph change to describe yet.");
      return;
    }
    const coefficients = graphModel.coefficients;
    if (!coefficients) {
      status.textContent = "No quadratic landmarks to compare.";
      announce("This graph has no quadratic landmarks, so there is no change to report.");
      return;
    }
    const reading = changeWatch.read(coefficients);
    const fallback = graphFallbackNotice();
    el("graph-change").textContent = fallback ? `${fallback} ${reading.speech}` : reading.speech;
    status.textContent = fallback
      ? "Demo graph compared: not your equation."
      : reading.kind === "changed"
        ? "Graph change spoken."
        : "Graph change checked.";
    announce(fallback ? `${fallback} ${reading.speech}` : reading.speech);
  }

  /**
   * Cancels any in-flight sweep: increments the generation so late promise
   * callbacks cannot write status or reset the playing flag, then silences the
   * tones. Speech is untouched, so callers can announce their own next step.
   */
  function cancelSweep(): void {
    sweepGeneration += 1;
    sweepPlaying = false;
    void presenter.stop();
  }

  function stopAudio(): void {
    cancelSweep();
    try { if (voiceLoop.state() !== "idle") voiceLoop.stop(); } catch { /* not configured */ }
    presenter.cancelSpeech();
    status.textContent = "Playback stopped.";
    announce("Playback stopped.");
  }

  function vertexCue(): void {
    // A7: the piecewise panel says "sound withheld" and has no quadratic
    // vertex, so the cue refuses instead of firing a minimum earcon.
    if (piecewiseMode) {
      cancelSweep();
      status.textContent = "No vertex cue: piecewise example.";
      announce(PIECEWISE_VERTEX_REFUSAL);
      return;
    }
    if (equationIsEmpty()) {
      announce("The equation is empty, so there is no vertex to cue yet.");
      return;
    }
    if (graphFallbackNotice()) {
      cancelSweep();
      status.textContent = "No vertex cue: the graph is the demo, not this document.";
      announce(`${GRAPH_FALLBACK_NOTICE} The vertex cue is withheld because the curve is not yours.`);
      return;
    }
    // Pass 137: derive the turning direction from the authored coefficients.
    // The old literal sounded a rising minimum for a downward parabola, whose
    // vertex is a maximum, contradicting the coordinate table and [/] stepping.
    const line = vertexCueLine(graphModel.coefficients);
    if (line.earcon) void presenter.play(compileEarcon(line.earcon));
    status.textContent = line.status;
    announce(line.speech);
  }

  function focusTable(): void {
    const table = el<HTMLElement>("coordinate-table");
    toolsDisclosure.revealFor(table);
    table.scrollIntoView({ block: "start" });
    table.focus();
    const rowCount = coordinateBody.children.length;
    announce(
      equationIsEmpty()
        ? "Exact coordinate table opened. The equation is empty, so it has no rows yet."
        : piecewiseMode
        ? `Exact coordinate table opened. ${rowCount} piecewise rows: each branch condition with its start and end value, including both sides of every breakpoint. Values are shown exactly.`
        : "Exact coordinate table opened. Four rows: left root, vertex, right root, y intercept. Whole numbers and short decimals are exact; values shown with the approximate sign are rounded to three decimals.",
    );
  }

  function openMirrorWindow(): void {
    renderMirrorInline();
    mirror.publish(mirrorMessage());
    let opened: Window | null = null;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("mirror", "1");
      opened = window.open(url.toString(), "stave-mirror", "popup=yes,width=900,height=820");
    } catch {
      opened = null;
    }
    if (opened) {
      status.textContent = "Mirror window opened. It is read-only and local to this device.";
      announce("Instructor mirror window opened. It is read-only and local to this device.");
    } else {
      toolsDisclosure.revealFor(el("mirror-panel"));
      el("mirror-panel").hidden = false;
      el("mirror-show").setAttribute("aria-expanded", "true");
      el("mirror-show").textContent = "Hide preview";
      status.textContent =
        "The browser blocked the mirror window. The in-page preview works; allow pop-ups for a second window.";
      announce(
        "The browser blocked the mirror window. Showing the in-page read-only preview instead.",
      );
    }
  }

  function togglePreview(): void {
    const panel = el("mirror-panel");
    const button = el<HTMLButtonElement>("mirror-show");
    const opening = panel.hidden;
    panel.hidden = !opening;
    button.setAttribute("aria-expanded", String(opening));
    button.textContent = opening ? "Hide preview" : "Show preview";
    if (opening) {
      toolsDisclosure.revealFor(panel);
      panel.tabIndex = -1;
      panel.focus();
      announce("Instructor mirror preview shown. It is read-only.");
    } else {
      announce("Instructor mirror preview hidden.");
    }
  }

  /** The element that invoked help, so closing can return there. */
  function focusOrigin(): HTMLElement | null {
    const element = document.activeElement as HTMLElement | null;
    if (!element || element === document.body || element === document.documentElement) return null;
    return typeof element.focus === "function" ? element : null;
  }

  const helpFilter = el<HTMLInputElement>("help-filter");
  const helpFilterStatus = el<HTMLElement>("help-filter-status");

  /**
   * Pass 140: rebuild the shortcut rows for the current query. Only the table
   * body changes, so focus stays in the filter field while typing and the
   * dialog never re-opens. With no match the table keeps one explanatory row
   * instead of becoming an empty grid, and the live status line names the
   * count in words for anyone who is not reading the table itself.
   */
  function renderHelpTable(): void {
    const query = helpFilter.value;
    const rows = filterHelpRows(helpRows(), query);
    const body = el("help-body");
    if (rows.length === 0) {
      const tr = document.createElement("tr");
      const keys = document.createElement("th");
      keys.scope = "row";
      keys.textContent = "No match";
      const action = document.createElement("td");
      action.textContent =
        "No shortcut's keys or action contains this text, and it is not one of the ordinary words the filter knows (sound, mouse, chart, save). Change the filter to see the list again.";
      tr.append(keys, action);
      body.replaceChildren(tr);
    } else {
      body.replaceChildren(
        ...rows.map((row) => {
          const tr = document.createElement("tr");
          const keys = document.createElement("th");
          keys.scope = "row";
          keys.textContent = row.keys;
          const action = document.createElement("td");
          action.textContent = row.action;
          tr.append(keys, action);
          return tr;
        }),
      );
    }
    helpFilterStatus.textContent = helpFilterSummary(query, rows.length, helpRows().length);
  }

  function showHelp(): void {
    if (!helpDialog.open) {
      // Capture the origin before showModal moves focus inside the dialog.
      helpFocus.remember(focusOrigin());
      if (typeof helpDialog.showModal === "function") helpDialog.showModal();
      else helpDialog.setAttribute("open", "");
    }
    // Pass 140: the panel always opens showing the whole list. A filter left
    // over from last time would hide exactly the rows the author came back for,
    // and the field would look empty only to a sighted user.
    if (helpFilter.value !== "") {
      helpFilter.value = "";
      renderHelpTable();
    }
    el("help-close").focus();
  }

  /** Hands focus back to where help was opened; the equation is the fallback. */
  function returnHelpFocus(): void {
    toolsDisclosure.revealFor(helpFocus.peek());
    const target = helpFocus.restore(el<HTMLElement>("expression"));
    if (!target) return;
    if (target === expression) {
      const node = findNode(state.tree, state.cursor.nodeId);
      const label = node ? nodeLabel(node) : "the equation";
      status.textContent = `Help closed. Back at ${label}, depth ${state.cursor.depth}.`;
      announce(`Help closed. Back at ${label}, depth ${state.cursor.depth}.`);
    } else {
      status.textContent = "Help closed. Focus returned to the previous control.";
      announce("Help closed. Focus returned to the previous control.");
    }
  }

  /** One close path so every way out of the dialog restores focus once. */
  function closeHelp(): void {
    if (typeof helpDialog.close === "function") {
      helpDialog.close();
      return;
    }
    helpDialog.removeAttribute("open");
    returnHelpFocus();
  }

  /**
   * Panel quick-jump (Pass 119). The five lower panels sit after the whole
   * expression in the tab order, so reaching one from the equation meant
   * walking every node and control (the graph's Play button was measured at 38
   * Tab presses). J lists the destinations; its printed number goes there, so
   * any panel is two keys away.
   */
  const jumpDialog = el<HTMLDialogElement>("jump-dialog");
  const jumpFocus = createFocusReturn();
  // A jump is not a cancellation: only Escape, Close or the backdrop put focus
  // back where it came from, so the destination keeps focus after choosing it.
  let jumpReturnFocus = true;

  function showJump(): void {
    if (!jumpDialog.open) {
      // Capture the origin before showModal moves focus to the close button.
      jumpFocus.remember(focusOrigin());
      jumpReturnFocus = true;
      if (typeof jumpDialog.showModal === "function") jumpDialog.showModal();
      else jumpDialog.setAttribute("open", "");
    }
    const first = jumpDialog.querySelector<HTMLButtonElement>(".jump-item");
    (first ?? el<HTMLElement>("jump-close")).focus();
  }

  /** The panels a jump can reach, in the order the dialog prints them. */
  const JUMP_DESTINATIONS = [
    { slot: 1, id: "expression", label: "Equation surface" },
    { slot: 2, id: "graph-panel", label: "Graph and playback" },
    { slot: 3, id: "export-panel", label: "Export" },
    { slot: 4, id: "coordinate-table", label: "Exact coordinates" },
    { slot: 5, id: "settings-panel", label: "Reading and feedback" },
    { slot: 6, id: "mirror-section", label: "Instructor mirror" },
  ] as const;

  /** Hands focus back to where J was pressed; the equation is the fallback. */
  function returnJumpFocus(): void {
    toolsDisclosure.revealFor(jumpFocus.peek());
    const target = jumpFocus.restore(el<HTMLElement>("expression"));
    if (!target) return;
    status.textContent =
      target === expression
        ? "Panel list closed. Back at the equation surface."
        : "Panel list closed. Focus returned to the previous control.";
    announce(status.textContent);
  }

  /** One close path, so every way out restores focus exactly once. */
  function closeJump(): void {
    if (typeof jumpDialog.close === "function") {
      jumpDialog.close();
      return;
    }
    jumpDialog.removeAttribute("open");
    if (jumpReturnFocus) returnJumpFocus();
  }

  /**
   * Moves focus to a panel and says which one, so the destination is audible
   * before its contents are read. A section is focused itself (tabindex -1)
   * rather than its first control, so the announcement names the panel and the
   * next Tab enters it; the equation jumps are placed on the cursor instead.
   */
  function jumpToPanel(slot: number): void {
    const destination = JUMP_DESTINATIONS.find((entry) => entry.slot === slot);
    if (!destination) return;
    jumpReturnFocus = false;
    closeJump();
    if (destination.id === "expression") {
      expression.focus({ preventScroll: true });
      expression.scrollIntoView({ block: "nearest" });
      const node = findNode(state.tree, state.cursor.nodeId);
      const label = node ? nodeLabel(node) : "the equation";
      status.textContent = `Equation surface. ${label}, depth ${state.cursor.depth}.`;
    } else {
      const panel = el<HTMLElement>(destination.id);
      toolsDisclosure.revealFor(panel);
      panel.focus({ preventScroll: true });
      panel.scrollIntoView({ block: "nearest" });
      // Pass 506: on a narrow screen the Voice model fieldset sits far below
      // the fold, so jumping to Settings would land on a panel whose masked
      // field is still off-screen. Scroll it too — located structurally, so
      // no key identifier ever enters the client.
      if (destination.id === "settings-panel") {
        panel.querySelector('input[type="password"]')?.closest("fieldset")
          ?.scrollIntoView({ block: "start" });
      }
      status.textContent = `${destination.label}. Tab moves into the panel.`;
    }
    announce(status.textContent);
  }

  /**
   * Feature discovery (Pass 149): find a part by value or plain-language name.
   * Arrow keys bound access by depth and siblings, so locating "the fraction"
   * or "the 6" in a long document meant walking the tree and remembering the
   * path. K opens this list; the query matches only what the reader hears
   * (value, in-place part name including numerator/denominator, and kind), in
   * document order. Enter moves the structural cursor to the first match and
   * the reducer's select announcement names it with its full path. Escape
   * restores the control focus came from; choosing a result deliberately does
   * not, because the cursor is the destination.
   */
  const findDialog = el<HTMLDialogElement>("find-dialog");
  const findInput = el<HTMLInputElement>("find-input");
  const findStatus = el<HTMLElement>("find-status");
  const findResults = el<HTMLElement>("find-results");
  const findFocus = createFocusReturn();
  // A jump is a destination, not a cancellation, so only Escape/Close put
  // focus back where it came from.
  let findReturnFocus = true;

  /** Rebuild the result rows for one query; the field keeps focus while typing. */
  function renderFindResults(query: string): void {
    const matches = findParts(state.tree, query);
    const shown = matches.slice(0, FIND_RESULT_LIMIT);
    findResults.replaceChildren(
      ...shown.map((node, index) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "button jump-item find-item";
        item.dataset.nodeId = node.id;
        const number = document.createElement("kbd");
        number.textContent = String(index + 1);
        const path = document.createElement("span");
        path.className = "find-path";
        path.textContent = findResultPath(state.tree, node);
        item.append(number, path);
        item.addEventListener("click", () => jumpToFoundPart(node.id));
        // The container is an <ol>: only <li> may sit directly inside it, so a
        // bare button here makes the list structure invalid for assistive
        // technology. The static jump list already wraps its rows the same way.
        const row = document.createElement("li");
        row.append(item);
        return row;
      }),
    );
    findStatus.textContent = findSummary(query, matches.length, shown.length);
  }

  function showFind(): void {
    if (!findDialog.open) {
      // Capture the origin before showModal moves focus into the dialog.
      findFocus.remember(focusOrigin());
      findReturnFocus = true;
      findInput.value = "";
      renderFindResults("");
      if (typeof findDialog.showModal === "function") findDialog.showModal();
      else findDialog.setAttribute("open", "");
    }
    findInput.focus({ preventScroll: true });
    findInput.select();
  }

  /** Hands focus back to where K was pressed; the equation is the fallback. */
  function returnFindFocus(): void {
    toolsDisclosure.revealFor(findFocus.peek());
    const target = findFocus.restore(expression);
    if (!target) return;
    if (target === expression) {
      const node = findNode(state.tree, state.cursor.nodeId);
      const label = node ? nodeLabel(node) : "the equation";
      status.textContent = `Find closed. Back at ${label}, depth ${state.cursor.depth}.`;
    } else {
      status.textContent = "Find closed. Focus returned to the previous control.";
    }
    announce(status.textContent);
  }

  /** One close path, so every way out restores focus exactly once. */
  function closeFind(): void {
    if (typeof findDialog.close === "function") {
      findDialog.close();
      return;
    }
    findDialog.removeAttribute("open");
    if (findReturnFocus) returnFindFocus();
  }

  /** The result row owns the destination; the reducer announces the match. */
  function jumpToFoundPart(nodeId: string): void {
    findReturnFocus = false;
    closeFind();
    expression.focus({ preventScroll: true });
    apply({ type: "select", nodeId });
    expression.scrollIntoView({ block: "nearest" });
  }

  /**
   * Feature discovery (Pass 158): a document outline. Find (K) needs a value or
   * a part name before it can help, and reading the whole equation (W) gives one
   * linear sentence, so nothing listed the parts themselves, their depth and the
   * part the cursor was on. O opens this list in document order; a row's number
   * jumps with one activation, and Escape puts focus back where it came from.
   */
  const outlineDialog = el<HTMLDialogElement>("outline-dialog");
  const outlineList = el<HTMLElement>("outline-list");
  const outlineStatus = el<HTMLElement>("outline-status");
  const outlineFocus = createFocusReturn();
  // A jump is a destination, not a cancellation: only Escape, Close or the
  // backdrop put focus back where it came from.
  let outlineReturnFocus = true;
  let outlineCache: OutlineRow[] = [];

  /** Rebuild the rows from the current document and mark the cursor's part. */
  function renderOutline(): void {
    const rows = outlineRows(state.tree, state.cursor, OUTLINE_LIMIT);
    outlineCache = rows;
    outlineList.replaceChildren(
      ...rows.map((row) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "button jump-item outline-item";
        item.dataset.nodeId = row.nodeId;
        // Indentation is a visual cue only, so the name spells the depth out.
        item.setAttribute("aria-label", outlineRowName(row));
        if (row.current) item.setAttribute("aria-current", "true");
        const number = document.createElement("kbd");
        number.textContent = String(row.position);
        const name = document.createElement("span");
        name.className = "find-path";
        name.textContent = `${outlineRowIndent(row.depth)}${outlineRowText(row)}`;
        item.append(number, name);
        item.addEventListener("click", () => jumpToOutlinePart(row.nodeId));
        // The container is an <ol>: only <li> may sit directly inside it.
        const li = document.createElement("li");
        li.append(item);
        return li;
      }),
    );
    const current = rows.find((row) => row.current) ?? null;
    outlineStatus.textContent = outlineSummary(outlineTotal(state.tree), rows.length, current);
  }

  function showOutline(): void {
    if (!outlineDialog.open) {
      outlineFocus.remember(focusOrigin());
      outlineReturnFocus = true;
      if (typeof outlineDialog.showModal === "function") outlineDialog.showModal();
      else outlineDialog.setAttribute("open", "");
    }
    renderOutline();
    const first = outlineDialog.querySelector<HTMLButtonElement>(".outline-item");
    (first ?? el<HTMLElement>("outline-close")).focus({ preventScroll: true });
  }

  /** Hands focus back to where O was pressed; the equation is the fallback. */
  function returnOutlineFocus(): void {
    toolsDisclosure.revealFor(outlineFocus.peek());
    const target = outlineFocus.restore(expression);
    if (!target) return;
    if (target === expression) {
      const node = findNode(state.tree, state.cursor.nodeId);
      const label = node ? nodeLabel(node) : "the equation";
      status.textContent = `Outline closed. Back at ${label}, depth ${state.cursor.depth}.`;
    } else {
      status.textContent = "Outline closed. Focus returned to the previous control.";
    }
    announce(status.textContent);
  }

  function closeOutline(): void {
    if (typeof outlineDialog.close === "function") {
      outlineDialog.close();
      return;
    }
    outlineDialog.removeAttribute("open");
    if (outlineReturnFocus) returnOutlineFocus();
  }

  /** The row owns the destination; the reducer announces the part and path. */
  function jumpToOutlinePart(nodeId: string): void {
    outlineReturnFocus = false;
    closeOutline();
    expression.focus({ preventScroll: true });
    apply({ type: "select", nodeId });
    expression.scrollIntoView({ block: "nearest" });
  }

  /**
   * Feature discovery (Pass 182, hypothesis F103-1): the palette is a flat run
   * of buttons and its digits stop at the tenth symbol, so in the 18-symbol
   * chemistry lexicon the last eight could only be reached by Tab-walking the
   * whole editor panel — measured 34 presses from the equation to sodium.
   * Find (K) searches the document and Outline (O) lists its parts, so nothing
   * searched the lexicon itself. X opens this picker: typing filters the
   * current pack's symbols by glyph or spoken name, the highlight follows the
   * arrows in the combobox pattern, Enter inserts it through the same reducer
   * action as a palette click, and Escape closes and restores focus. Focus
   * stays in the field, so there is no Tab trap and no second focus model.
   */
  type PickerMode = "symbol" | "part";
  const symbolDialog = el<HTMLDialogElement>("symbol-dialog");
  const symbolHeading = el<HTMLElement>("symbol-heading");
  const symbolHint = el<HTMLElement>("symbol-hint");
  const symbolFieldLabel = el<HTMLElement>("symbol-field-label");
  const symbolInput = el<HTMLInputElement>("symbol-input");
  const symbolStatus = el<HTMLElement>("symbol-status");
  const symbolList = el<HTMLElement>("symbol-list");
  const symbolFocus = createFocusReturn();
  // An insert is a completion, not a cancellation: the equation, not the X
  // button, is where the next keystroke should land.
  let symbolReturnFocus = true;
  // Pass 185: the same combobox also lists structural parts. X opens it on the
  // lexicon, Shift+I opens it on the Insert node kinds; the interaction, focus
  // return and Enter path stay identical, so there is still one picker model.
  let pickerMode: PickerMode = "symbol";
  let symbolMatches: PaletteSymbol[] = [];
  let partMatches: InsertPart[] = [];
  let symbolActive = 0;

  // The dialog's static copy in index.html describes the symbol mode. Switching
  // modes rewrites the heading, hint, field label and list name so a
  // screen-reader user hears what the open list actually contains; the strings
  // are literal so the default load is unchanged.
  const PICKER_COPY: Record<PickerMode, { heading: string; hint: string; label: string; list: string }> = {
    symbol: {
      heading: "Insert a symbol",
      hint:
        "Type part of a symbol's name or its glyph, such as sod, hyd or arrow. Every word must match and capitalisation is ignored. Enter inserts the highlighted symbol into the selected part's level, the up and down arrows move through the matches, and Escape closes this list and puts focus back where it was.",
      label: "Symbol name or glyph",
      list: "Matching symbols",
    },
    part: {
      heading: "Insert a part",
      hint:
        "Type part of a part name, such as fraction, root or exponent. Every word must match and capitalisation is ignored. Enter inserts the highlighted part into the equation, the up and down arrows move through the matches, and Escape closes this list and puts focus back where it was.",
      label: "Part name",
      list: "Matching parts",
    },
  };

  function applyPickerCopy(): void {
    const copy = PICKER_COPY[pickerMode];
    symbolHeading.textContent = copy.heading;
    symbolHint.textContent = copy.hint;
    symbolFieldLabel.textContent = copy.label;
    symbolList.setAttribute("aria-label", copy.list);
  }

  function renderPickerOptions(query: string): void {
    const rows: { label: string; detail: string; pick: () => void }[] = [];
    let summary: string;
    if (pickerMode === "part") {
      const all = searchParts(query);
      partMatches = all.slice(0, SYMBOL_RESULT_LIMIT);
      for (const part of partMatches) {
        rows.push({
          label: part.label,
          detail: "structural part",
          pick: () => insertPart(part),
        });
      }
      summary = partSearchSummary(query, all.length, INSERT_PARTS.length);
    } else {
      const symbols = searchableSymbolsFor(state.pack);
      const all = searchSymbols(symbols, query);
      symbolMatches = visibleSymbols(symbols, query);
      for (const symbol of symbolMatches) {
        rows.push({
          label: symbol.token,
          detail: `${symbol.speech}, ${symbol.kind}`,
          pick: () => insertPaletteSymbol(symbol),
        });
      }
      summary = symbolSearchSummary(query, all.length, symbols.length);
    }
    symbolActive = 0;
    symbolList.replaceChildren(
      ...rows.map((row, index) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "button jump-item symbol-item";
        item.id = `symbol-option-${index}`;
        // The row is an option in the listbox the field controls; the glyph or
        // part name is part of the visible label and of the name, so what is
        // read matches what is shown (WCAG 2.5.3).
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", index === 0 ? "true" : "false");
        item.setAttribute("tabindex", "-1");
        const token = document.createElement("span");
        token.className = "symbol-token";
        token.textContent = row.label;
        const speech = document.createElement("span");
        speech.className = "find-path";
        speech.textContent = ` ${row.detail}`;
        item.append(token, speech);
        item.addEventListener("click", row.pick);
        // The container is a <ul>: only <li> may sit directly inside it.
        const li = document.createElement("li");
        li.setAttribute("role", "none");
        li.append(item);
        return li;
      }),
    );
    symbolInput.setAttribute(
      "aria-activedescendant",
      rows.length > 0 ? "symbol-option-0" : "",
    );
    symbolInput.setAttribute("aria-expanded", rows.length > 0 ? "true" : "false");
    symbolStatus.textContent = summary;
  }

  /** Moves the highlight without moving focus out of the query field. */
  function highlightSymbol(index: number): void {
    const options = [...symbolList.querySelectorAll<HTMLButtonElement>(".symbol-item")];
    if (options.length === 0) return;
    const next = Math.max(0, Math.min(options.length - 1, index));
    symbolActive = next;
    options.forEach((option, position) => {
      option.setAttribute("aria-selected", position === next ? "true" : "false");
    });
    const active = options[next];
    symbolInput.setAttribute("aria-activedescendant", active.id);
    active.scrollIntoView({ block: "nearest" });
  }

  /** The highlighted option, or null when the query matched nothing. */
  function activePart(): InsertPart | null {
    return partMatches[symbolActive] ?? null;
  }

  /** The highlighted symbol, or null when the query matched nothing. */
  function activeSymbol(): PaletteSymbol | null {
    return symbolMatches[symbolActive] ?? null;
  }

  /** One insert path, so a click and Enter behave identically. */
  function insertPaletteSymbol(symbol: PaletteSymbol): void {
    symbolReturnFocus = false;
    closeSymbolPicker();
    expression.focus({ preventScroll: true });
    apply({ type: "insert", kind: symbol.kind, value: symbol.token, pack: state.pack });
    expression.scrollIntoView({ block: "nearest" });
  }

  /**
   * Pass 185: same completion path as a symbol insert, through the same reducer
   * action as the Insert button, so validation, history and the announcement
   * are the ones the author already knows.
   */
  function insertPart(part: InsertPart): void {
    symbolReturnFocus = false;
    closeSymbolPicker();
    expression.focus({ preventScroll: true });
    apply({ type: "insert", kind: part.kind });
    expression.scrollIntoView({ block: "nearest" });
  }

  function showSymbolPicker(mode: PickerMode): void {
    const switched = mode !== pickerMode;
    pickerMode = mode;
    applyPickerCopy();
    if (!symbolDialog.open) {
      symbolFocus.remember(focusOrigin());
      symbolReturnFocus = true;
      symbolInput.value = "";
      renderPickerOptions("");
      if (typeof symbolDialog.showModal === "function") symbolDialog.showModal();
      else symbolDialog.setAttribute("open", "");
    } else {
      // A mode switch starts a fresh query: the old one searched a different
      // vocabulary and would look like a false empty result.
      if (switched) symbolInput.value = "";
      renderPickerOptions(symbolInput.value);
    }
    symbolInput.focus({ preventScroll: true });
    symbolInput.select();
  }

  /** Hands focus back to where the picker was pressed; the equation is the fallback. */
  function returnSymbolFocus(): void {
    toolsDisclosure.revealFor(symbolFocus.peek());
    const target = symbolFocus.restore(expression);
    if (!target) return;
    const name = pickerMode === "part" ? "Part list" : "Symbol list";
    if (target === expression) {
      const node = findNode(state.tree, state.cursor.nodeId);
      const label = node ? nodeLabel(node) : "the equation";
      status.textContent = `${name} closed. Back at ${label}, depth ${state.cursor.depth}.`;
    } else {
      status.textContent = `${name} closed. Focus returned to the previous control.`;
    }
    announce(status.textContent);
  }

  function closeSymbolPicker(): void {
    if (typeof symbolDialog.close === "function") {
      symbolDialog.close();
      return;
    }
    symbolDialog.removeAttribute("open");
    if (symbolReturnFocus) returnSymbolFocus();
  }

  /**
   * Pass 17: validation said what was wrong but never where. E (and the
   * "Go to next issue" button) land the structural cursor on the node behind
   * the next issue and speak the problem with its path, so revision needs no
   * arrow-key hunting. Focus follows the cursor so the next arrow key edits
   * the node that was just announced.
   */
  function goToNextIssue(): void {
    expression.focus({ preventScroll: true });
    apply({ type: "go-to-issue", direction: "next" });
  }

  /**
   * Feature discovery (Pass 26): one action, from C or the button, to an empty
   * equation in the current lexicon. Reset restores the quadratic demo, which
   * is not a starting point for chemistry or mechanics, and the root row
   * cannot be removed, so authoring anything but a quadratic meant deleting
   * twelve demo nodes one at a time.
   */
  function startNewDocument(): void {
    // The graph is about to be replaced, so tones from the old curve are stale.
    cancelSweep();
    piecewiseMode = false;
    scrubIndex = 0;
    namedPointLabel = null;
    const piecewiseButton = el<HTMLButtonElement>("piecewise-button");
    piecewiseButton.textContent = "Piecewise example";
    piecewiseButton.setAttribute("aria-pressed", "false");
    expression.focus({ preventScroll: true });
    apply({ type: "new-document", pack: state.pack });
    status.textContent = "Empty equation ready. Insert a term or palette symbol; U undoes this.";
  }

  /**
   * Feature discovery (Pass 98): the chemistry lexicon was reachable but had no
   * example of its own. The button (and the reducer action behind it) loads a
   * balanced reaction so the pack's feedback has something to talk about on the
   * first click. Every other panel state reset here mirrors startNewDocument,
   * because the graph is about to describe a different document.
   */
  function loadChemistryExample(): void {
    cancelSweep();
    piecewiseMode = false;
    scrubIndex = 0;
    namedPointLabel = null;
    const piecewiseButton = el<HTMLButtonElement>("piecewise-button");
    piecewiseButton.textContent = "Piecewise example";
    piecewiseButton.setAttribute("aria-pressed", "false");
    expression.focus({ preventScroll: true });
    apply({ type: "load-example", example: "chemistry" });
  }

  /**
   * Pass 107 feature discovery: mechanics was the only lexicon with no
   * document of its own, so the pack's mass guard (A15) could not be
   * demonstrated without authoring "0 kg" by hand in the algebra demo. Same
   * reset path as the chemistry example because the graph is about to describe
   * a different document; the reducer owns the tree and the announcement.
   */
  function loadMechanicsExample(): void {
    cancelSweep();
    piecewiseMode = false;
    scrubIndex = 0;
    namedPointLabel = null;
    const piecewiseButton = el<HTMLButtonElement>("piecewise-button");
    piecewiseButton.textContent = "Piecewise example";
    piecewiseButton.setAttribute("aria-pressed", "false");
    expression.focus({ preventScroll: true });
    apply({ type: "load-example", example: "mechanics" });
  }

  // Digit shortcuts carry the palette position the key addressed; every other
  // command ignores it, so the handler keeps its single-argument call shape.
  let digitSlot: number | null = null;

  function handleShortcut(shortcut: Shortcut): void {
    switch (shortcut) {
      case "left":
        apply({ type: "move", command: "left" });
        return;
      case "right":
        apply({ type: "move", command: "right" });
        return;
      case "up":
        apply({ type: "move", command: "up" });
        return;
      case "down":
        apply({ type: "move", command: "down" });
        return;
      case "enter":
        apply({ type: "move", command: "enter" });
        return;
      case "deepest":
        // Shift+Enter: the structural counterpart of the N operand scan.
        apply({ type: "deepest" });
        return;
      case "go-to-root":
        // One key back to the top from any depth: the documented recovery for a
        // reader who has lost the nesting while walking a long formula.
        expression.focus({ preventScroll: true });
        apply({ type: "select", nodeId: state.tree.root });
        return;
      case "escape": {
        // The help table promises Escape stops playback as well as leveling up.
        // Route through cancelSweep so the cancelled sweep's own callbacks
        // cannot rewrite the status with a "Sweep finished" line afterwards.
        const wasSweeping = sweepPlaying;
        cancelSweep();
        if (wasSweeping) {
          status.textContent = "Playback stopped.";
          announce("Playback stopped.");
        }
        apply({ type: "move", command: "escape" });
        return;
      }
      case "tab":
        apply({ type: "move", command: "tab" });
        return;
      case "shiftTab":
        apply({ type: "move", command: "shiftTab" });
        return;
      case "next-operand":
        apply({ type: "scan-operand", direction: "next" });
        return;
      case "previous-operand":
        apply({ type: "scan-operand", direction: "previous" });
        return;
      case "next-named-point":
        moveNamedPoint(1);
        return;
      case "previous-named-point":
        moveNamedPoint(-1);
        return;
      case "speak-coordinates":
        speakCurrentPoint();
        return;
      case "graph-summary":
        speakGraphSummary();
        return;
      case "graph-change":
        speakGraphChange();
        return;
      case "balance-cue":
        speakBalanceCue();
        return;
      case "play-graph":
        playSweep();
        return;
      case "pitch-scale":
        playPitchScale();
        return;
      case "point-pitch":
        speakPointPitch();
        return;
      case "zero-line-sweep":
        playZeroLineSweep();
        return;
      // Space on the focused graph scrub, exactly as the help table says.
      case "toggle-graph-audio":
        if (sweepPlaying) stopAudio();
        else playSweep();
        return;
      case "stop-audio":
        stopAudio();
        return;
      case "next-issue":
        goToNextIssue();
        return;
      case "edit-value": {
        // F: the value field is the only place a value can change, and it sits
        // after the whole expression in the tab order, so reaching it from a
        // nested part meant Tab-walking to the last node and off the end
        // (measured: 6 presses from the demo numerator, 13 from the root).
        // This moves focus to the field for the selected part instead and
        // preselects what it holds, so typing replaces the old value. The
        // status line and the speech line carry the same sentence: which part,
        // which value, and the two keys that leave the field.
        const selected = findNode(state.tree, state.cursor.nodeId);
        valueInput.value = selected?.value ?? "";
        toolsDisclosure.revealFor(valueInput);
        valueInput.focus({ preventScroll: true });
        // Pass 344: opening Tools grows the page by ~560px, so the field the
        // shortcut just focused can sit >1000px below the fold (measured:
        // top 950px at 1280x800, 3054px at 320x700) while its caret blinks
        // unseen. Reveal-then-focus must end visible, as coordinate-table
        // already does with scrollIntoView. "nearest" only scrolls when the
        // field is off-screen, so an already-visible field never jumps.
        valueInput.scrollIntoView({ block: "nearest" });
        valueInput.select();
        const prompt = valueEditorPrompt(state.tree, state.cursor);
        status.textContent = prompt;
        announce(prompt);
        return;
      }
      case "solve-height": {
        toolsDisclosure.revealFor(heightInput);
        // Q: the inverse of F. The height field sits below the plot and the
        // probe, so reaching it by Tab crosses the whole graph panel.
        heightInput.focus({ preventScroll: true });
        // Pass 344: same reveal-then-visible rule as F above — measured
        // focused at top 1897px in an 800px viewport before this scroll.
        heightInput.scrollIntoView({ block: "nearest" });
        heightInput.select();
        status.textContent = HEIGHT_PROMPT;
        announce(HEIGHT_PROMPT);
        return;
      }
      case "remove-part":
        // Delete on the equation surface: the same reducer as the Remove
        // button, so the required-operand refusal, the announcement and the
        // undo entry are identical. The guard above keeps focus in the editor.
        apply({ type: "remove" });
        return;
      case "nudge-up":
      case "nudge-down": {
        // Pass 155: = and - step the selected number by one through the same
        // set-value reducer as the value field, so the one-voice announcement,
        // the undo entry, the resaved exports and the rebuilt graph are exactly
        // the ones a typed value already gets. A part that holds no single
        // number is refused with the reason instead of being reinterpreted.
        const node = findNode(state.tree, state.cursor.nodeId);
        const direction = shortcut === "nudge-up" ? 1 : -1;
        const stepped = nudgeValue(node?.value, direction);
        if (!stepped.ok) {
          const label = node ? nodeLabel(node) : "the selected part";
          const reason =
            stepped.reason === "empty"
              ? "has no number to step"
              : stepped.reason === "too-large"
                ? "is too large to step by one exactly"
                : stepped.reason === "too-many-decimals"
                  ? "has too many decimal places to step by one"
                  : "is not a single number, so it was not stepped";
          const message = `${label} ${reason}. Press F to type a value.`;
          status.textContent = message;
          announce(message);
          return;
        }
        apply({ type: "set-value", value: stepped.value });
        return;
      }
      case "move-earlier":
      case "move-later":
        // Pass 122: same reducer path as every other edit, so the sibling swap
        // is undoable, spoken with both part names and announced in the mirror.
        apply({ type: "reorder", direction: shortcut === "move-earlier" ? "earlier" : "later" });
        return;
      case "undo":
        apply({ type: "undo" });
        return;
      case "redo":
        apply({ type: "redo" });
        return;
      case "new-document":
        startNewDocument();
        return;
      // Digits address the palette by position so a keyboard user can reach
      // plus, equals and the fraction bar, which no letter is bound to.
      case "quick-symbol": {
        const slot = digitSlot;
        if (slot === null) return;
        const symbols: PaletteSymbol[] = symbolsFor(state.pack);
        const symbol = symbolAtSlot(state.pack, slot);
        if (!symbol) {
          announce(
            `Slot ${slot} is empty: this lexicon has ${symbols.length} symbols, so digits 1 to ${Math.min(
              symbols.length,
              10,
            )} insert here.`,
          );
          return;
        }
        apply({ type: "insert", kind: symbol.kind, value: symbol.token, pack: state.pack });
        return;
      }
      // Pass 110: V cycles the speech register from the equation surface. The
      // register already existed in settings and in the speech engine, but a
      // keyboard user inside the equation had no way to compare the three
      // wordings on one node without tabbing out to the radio group and losing
      // the cursor. The announcement names the new register and re-reads the
      // node in it, so the change is audible rather than a silent stored flag.
      case "cycle-register": {
        const register = nextRegister(state.settings.register);
        // Pass 112: the cycle sentence travels *with* the settings action
        // instead of being announced after it. Two utterances per keypress made
        // the six-fact readout ("Reading register verbose. Announcements ...
        // Haptics ...") race the cycle line, and the visible status kept the
        // readout while the speech line and the mirror showed the cycle
        // sentence. One action, one line, one source of truth.
        apply({
          type: "settings",
          patch: { register },
          notice: registerCycleAnnouncement(state.tree, state.cursor, register),
        });
        return;
      }
      case "repeat-announcement":
        // Pass 166: repeating the last line is a read-out, so the visible
        // transcript repeats with it instead of keeping an older sentence.
        announceVisible(
          state.speechLine || describeCursor(state.tree, state.cursor, state.settings.register),
          "",
        );
        return;
      case "read-equation": {
        const reading = readWholeEquation(state.tree, state.cursor, exportOptions());
        announceVisible(reading.speech);
        return;
      }
      case "read-part": {
        // Same tree and pack as W and the export; only the scope shrinks to the
        // selected subtree, so the two readings cannot describe different maths.
        const part = readFocusedPart(state.tree, state.cursor, exportOptions());
        announceVisible(part.speech);
        return;
      }
      case "part-complexity": {
        // Counts come from the tree itself, so a repaired or stale cursor
        // cannot report a subtree that is no longer there.
        announceVisible(partComplexity(state.tree, state.cursor).speech);
        return;
      }
      case "position": {
        // Position counts come from the tree itself, so a repaired or stale
        // cursor path cannot report a sibling that is no longer there.
        announceVisible(positionChain(state.tree, state.cursor));
        return;
      }
      case "surroundings": {
        // Names the neighbours without moving the cursor, so hearing the part
        // on the other side no longer costs a move out and a move back.
        announceVisible(describeSurroundings(state.tree, state.cursor).speech);
        return;
      }
      case "toggle-mirror":
        if (!el("mirror-panel").hidden) togglePreview();
        else openMirrorWindow();
        return;
      case "coordinate-table":
        focusTable();
        return;
      case "help":
        showHelp();
        return;
      case "jump-panel":
        showJump();
        return;
      case "find-part":
        showFind();
        return;
      case "outline-document":
        showOutline();
        return;
      case "insert-symbol":
        showSymbolPicker("symbol");
        return;
      case "insert-part":
        showSymbolPicker("part");
        return;
      default:
        return;
    }
  }

  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.isComposing) return;
    const shortcut = shortcutForEvent(event);
    if (!shortcut) return;

    // The jump list owns its digits while it is open: 1-6 are destinations,
    // not palette slots, and any other shortcut is ignored so J cannot reopen
    // the dialog or an arrow key move the equation cursor behind it.
    // The find dialog owns its query while it is open. Letters are text, not
    // shortcuts, and no structural key may act on the equation behind the
    // modal; Enter and the arrows are handled by the field and result list.
    if (findDialog.open) {
      if (shortcut === "escape") {
        event.preventDefault();
        closeFind();
      }
      return;
    }

    // The outline owns its digits and arrows while it is open: 1-9 are rows to
    // jump to, not palette slots, and no structural key may act on the equation
    // behind the modal.
    if (outlineDialog.open) {
      if (shortcut === "escape" || shortcut === "outline-document") {
        event.preventDefault();
        closeOutline();
        return;
      }
      const slot = quickSymbolSlot(event.key);
      if (slot !== null && slot <= 9) {
        event.preventDefault();
        outlineCache[slot - 1] && jumpToOutlinePart(outlineCache[slot - 1].nodeId);
      }
      return;
    }

    // The symbol picker owns its letters: they are the query, so no shortcut
    // may fire while it is open. Escape closes it and puts focus back.
    if (symbolDialog.open) {
      if (
        shortcut === "escape" ||
        shortcut === "insert-symbol" ||
        shortcut === "insert-part"
      ) {
        event.preventDefault();
        closeSymbolPicker();
      }
      return;
    }

    if (jumpDialog.open) {
      if (shortcut === "escape" || shortcut === "jump-panel") {
        event.preventDefault();
        closeJump();
        return;
      }
      const slot = quickSymbolSlot(event.key);
      if (slot !== null) {
        event.preventDefault();
        jumpToPanel(slot);
      }
      return;
    }

    if (helpDialog.open) {
      if (shortcut === "escape" || shortcut === "help") {
        event.preventDefault();
        closeHelp();
      }
      return;
    }

    // Text fields swallow named shortcuts entirely; a slider or checkbox is a
    // form control but not text entry, so it only borrows the Escape exit and
    // lets letters and Space reach the shared router above.
    if (
      isTextEntryTarget(event.target) ||
      (shortcut === "escape" && isFormControlTarget(event.target))
    ) {
      if (shortcut === "escape") {
        event.preventDefault();
        const field = event.target as HTMLElement;
        field.blur();
        expression.focus();
        // Pass 22: leaving the field used to keep whatever had been typed, so
        // the visible field and the equation could disagree and a later commit
        // would write a value the author never chose. The field now shows
        // exactly what the document holds, and a real discard is announced.
        const selected = findNode(state.tree, state.cursor.nodeId);
        const leaving =
          field === valueInput
            ? leaveValueField(
                valueInput.value,
                selected?.value,
                selected ? nodeLabel(selected) : "the selected node",
              )
            : null;
        // Pass 223: the refusal for a required operand says to select the
        // whole fraction, but the first Escape out of the field only leaves the
        // field. Measured before this change: after that Escape the active
        // descendant was still the numerator and the status was the generic
        // "Left the value field..." line, so the recovery route vanished at
        // the step where it was needed. Keep prompting for the second Escape
        // (and repeat it after a refused Remove, where focus sits on a button).
        const stillRequired = operandSlot(state.tree, state.cursor.nodeId);
        const recovery = stillRequired
          ? ` ${requiredSlotRecovery(stillRequired, "left-field")}`
          : "";
        if (field === valueInput) {
          if (leaving) valueInput.value = leaving.field;
          status.textContent = leaving?.message
            ? `${leaving.message} Left the value field and returned to the equation.${recovery}`
            : `Left the value field and returned to the equation.${recovery}`;
        } else {
          // A slider or checkbox is not a value field: say what actually happened.
          status.textContent = `Left the control and returned to the equation.${recovery}`;
        }
        announce(status.textContent);
      }
      return;
    }

    const target = event.target instanceof Element ? event.target : null;
    const inExpression = Boolean(target?.closest("#expression"));
    const control = target?.closest("button, a[href], select, input, textarea, summary");
    // Pass 508: on the orb stage, Escape twice is the voice loop's stop key.
    // The legacy equation walker must not also move the cursor and speak a
    // tree diagnostic ("Path: row. Already at the edge of this level.") over
    // the learner's lesson. Dialogs and fields above keep their own Escape
    // handling and the equation surface keeps its own, so only the orb owns
    // Escape here.
    // Pass 547: Escape leaves the voice turn (marker: escape-exits-listening)
    // instead of only cancelling speech. Pressing it on the orb stage (or
    // anywhere outside a dialog, the Tools panel or the equation while the
    // loop is live) stops the loop: #orb-stage goes back to data-state="idle",
    // the state line to "Your turn.", aria-pressed false, --orb-level 0.
    if (
      shortcut === "escape" &&
      orbVoiceReady &&
      !inExpression &&
      (Boolean(target?.closest("#orb-stage")) || voiceLoop.state() !== "idle")
    ) {
      escapeStopsVoiceLoop(
        { key: "Escape", target, preventDefault: () => event.preventDefault() },
        voiceLoop,
      );
      return;
    }
    if ((shortcut === "tab" || shortcut === "shiftTab") && !inExpression) return;
    // Destructive keys act only where the cursor is visible. Outside the
    // equation, Delete and Backspace keep whatever the focused control or the
    // browser does with them.
    if (shortcut === "remove-part" && !inExpression) return;
    // The reorder keys edit the document as well, so they act on the same
    // surface-only promise as Delete: a comma typed at a graph control or a
    // settings field can never reshuffle the equation behind the author.
    if ((shortcut === "move-earlier" || shortcut === "move-later") && !inExpression) return;
    // Stepping a value is an edit too, so it answers to the same surface-only
    // promise: "-" typed at a graph or settings control can never change the
    // equation behind the author.
    if ((shortcut === "nudge-up" || shortcut === "nudge-down") && !inExpression) return;
    // Buttons, links and fields keep their native Enter/Shift+Enter/Tab, so the
    // structural drill never steals activation from a focused control.
    if (
      control &&
      (shortcut === "enter" ||
        shortcut === "deepest" ||
        shortcut === "tab" ||
        shortcut === "shiftTab")
    )
      return;

    if (shortcut === "tab" || shortcut === "shiftTab") {
      // Tab walks nodes inside the surface, so the traversal edges must hand the
      // key back to the browser or the editor becomes a keyboard trap. No
      // preventDefault here: the browser moves focus to the adjacent control.
      const order = traversalOrder(state.tree);
      const index = order.indexOf(state.cursor.nodeId);
      const exit = expressionExit(shortcut, index <= 0, index === order.length - 1);
      if (exit) {
        status.textContent =
          exit === "forward"
            ? "Left the equation surface forwards; the next control has focus."
            : "Left the equation surface backwards; the previous control has focus.";
        return;
      }
    }

    event.preventDefault();
    digitSlot = quickSymbolSlot(event.key);
    handleShortcut(shortcut);
  });

  valueForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const committed = valueInput.value;
    apply({ type: "set-value", value: committed });
    // Pass 127 taught the field to resync after an *empty* refused commit, on
    // the belief that only an empty commit could be refused. Pass 199 measured
    // the other refusals: a value on the fraction, or on any other glyph
    // container, is refused whole, so entering `9` on the quadratic's fraction
    // left the field reading 9 while the document still held nothing -- the
    // phantom draft pass 22 removed from the Escape path. Every commit now
    // ends the same way: the field shows exactly what the document holds.
    const held = state.tree.nodes[state.cursor.nodeId]?.value ?? "";
    const resynced = commitValueField(committed, held);
    if (resynced !== null) valueInput.value = resynced;
    // A pointer press on the Commit button focuses the button, so the next
    // Escape would be read as a structural shortcut and level the cursor up
    // (the demo's 1:13 beat then edits the fraction instead of the numerator).
    // Both commit routes leave the caret in the value field, as DEMO.md says.
    toolsDisclosure.revealFor(valueInput);
    valueInput.focus({ preventScroll: true });
  });
  el("insert-button").addEventListener("click", () => {
    apply({ type: "insert", kind: kindSelect.value as (typeof INSERTABLE_KINDS)[number]["value"] });
  });
  el("remove-button").addEventListener("click", () => apply({ type: "remove" }));
  el("undo-button").addEventListener("click", () => apply({ type: "undo" }));
  el("redo-button").addEventListener("click", () => apply({ type: "redo" }));
  packSelect.addEventListener("change", () => {
    apply({ type: "set-pack", pack: packSelect.value as AppState["pack"] });
  });
  const speedInput = el<HTMLInputElement>("speech-speed");
  // `input` previews while dragging or arrow-stepping without a spoken line per
  // step; `change` commits the chosen speed and announces it at that speed, so
  // the confirmation is itself the audible sample.
  speedInput.addEventListener("input", () => {
    const value = Number(speedInput.value);
    presenter.setSpeechSpeed(value);
    const label = speedLabel(Number.isFinite(value) ? value : SPEECH_SPEED.default);
    speedInput.setAttribute("aria-valuetext", label);
    el<HTMLOutputElement>("speech-speed-value").textContent = label;
  });
  speedInput.addEventListener("change", () => {
    apply({ type: "settings", patch: { speechSpeed: Number(speedInput.value) } });
  });
  const scaleInput = el<HTMLInputElement>("equation-scale");
  // `input` resizes the sheet immediately while dragging or arrow-stepping, so
  // the author sees the effect before committing; `change` stores and speaks it
  // once, rather than announcing every step of a drag.
  scaleInput.addEventListener("input", () => {
    const value = clampEquationScale(Number(scaleInput.value));
    const label = equationScaleLabel(value);
    publishEquationScale(value);
    scaleInput.setAttribute("aria-valuetext", label);
    el<HTMLOutputElement>("equation-scale-value").textContent = label;
  });
  scaleInput.addEventListener("change", () => {
    apply({
      type: "settings",
      patch: { equationScale: clampEquationScale(Number(scaleInput.value)) },
    });
  });
  el<HTMLInputElement>("haptics-toggle").addEventListener("change", (event) => {
    apply({ type: "settings", patch: { haptics: (event.target as HTMLInputElement).checked } });
  });
  el<HTMLInputElement>("reduced-motion-toggle").addEventListener("change", (event) => {
    apply({ type: "settings", patch: { reducedMotion: (event.target as HTMLInputElement).checked } });
  });
  el<HTMLInputElement>("contrast-toggle").addEventListener("change", (event) => {
    apply({ type: "settings", patch: { highContrast: (event.target as HTMLInputElement).checked } });
  });
  el("play-button").addEventListener("click", playSweep);
  el("zero-sweep-button").addEventListener("click", playZeroLineSweep);
  el("pitch-scale-button").addEventListener("click", playPitchScale);
  el("stop-button").addEventListener("click", stopAudio);
  el("coords-button").addEventListener("click", speakCurrentPoint);
  el("summary-button").addEventListener("click", speakGraphSummary);
  el("vertex-cue-button").addEventListener("click", vertexCue);
  el("named-prev-button").addEventListener("click", () => moveNamedPoint(-1));
  el("named-next-button").addEventListener("click", () => moveNamedPoint(1));
  el("piecewise-button").addEventListener("click", togglePiecewise);
  el("mirror-open").addEventListener("click", openMirrorWindow);
  el("mirror-show").addEventListener("click", togglePreview);
  el("help-open").addEventListener("click", showHelp);
  el("help-close").addEventListener("click", closeHelp);
  helpDialog.addEventListener("click", (event) => {
    if (event.target === helpDialog) closeHelp();
  });
  helpDialog.addEventListener("close", returnHelpFocus);
  el("jump-close").addEventListener("click", closeJump);
  jumpDialog.addEventListener("click", (event) => {
    if (event.target === jumpDialog) closeJump();
  });
  jumpDialog.addEventListener("close", () => {
    if (jumpReturnFocus) returnJumpFocus();
  });
  el("outline-open").addEventListener("click", showOutline);
  el("outline-close").addEventListener("click", closeOutline);
  outlineDialog.addEventListener("click", (event) => {
    if (event.target === outlineDialog) closeOutline();
  });
  outlineDialog.addEventListener("close", () => {
    if (outlineReturnFocus) returnOutlineFocus();
  });
  // Arrow keys walk the rows so a twenty-part document can be surveyed without
  // leaving the list; the ends wrap into the list rather than out of the modal.
  outlineList.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = [...outlineList.querySelectorAll<HTMLButtonElement>(".outline-item")];
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    if (current < 0) return;
    event.preventDefault();
    const next = event.key === "ArrowDown" ? current + 1 : current - 1;
    if (next >= 0 && next < items.length) items[next].focus();
    else el<HTMLElement>("outline-close").focus();
  });
  el("symbol-open").addEventListener("click", () => showSymbolPicker("symbol"));
  el("symbol-close").addEventListener("click", closeSymbolPicker);
  symbolDialog.addEventListener("click", (event) => {
    if (event.target === symbolDialog) closeSymbolPicker();
  });
  symbolDialog.addEventListener("close", () => {
    if (symbolReturnFocus) returnSymbolFocus();
  });

  /**
   * Pass 190: keep Tab inside the open modal.
   *
   * Measured in the shipped Chromium build, the browser's own Tab cycle for an
   * open <dialog> runs through `body` and then the <dialog> element after the
   * last control. From the picker's query field one Tab landed on `body` — no
   * visible focus and the next letters were dropped — and the second landed on
   * the dialog before Close was reached second-to-last. The same two invisible
   * stops appear in the help, find, jump and outline dialogs (help: help-filter,
   * body, help-dialog, help-close). Every modal now wraps the cycle over its own
   * controls, which is also what the ARIA modal pattern expects; the decision
   * itself lives in focus-return.ts so it can be tested without a browser.
   */
  const TAB_STOP_SELECTOR = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';
  function wrapTabInsideModal(dialog: HTMLDialogElement): void {
    dialog.addEventListener("keydown", (event) => {
      if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return;
      if (!dialog.open) return;
      const stops = [...dialog.querySelectorAll<HTMLElement>(TAB_STOP_SELECTOR)].filter((item) =>
        isTabStop(item),
      );
      const next = modalTabTarget({
        count: stops.length,
        current: stops.indexOf(document.activeElement as HTMLElement),
        shift: event.shiftKey === true,
      });
      if (next === null) return;
      event.preventDefault();
      stops[next].focus();
    });
  }
  for (const dialog of [helpDialog, jumpDialog, findDialog, outlineDialog, symbolDialog]) {
    wrapTabInsideModal(dialog);
  }
  symbolInput.addEventListener("input", () => renderPickerOptions(symbolInput.value));
  symbolInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (pickerMode === "part") {
        const part = activePart();
        if (part) insertPart(part);
        else announce(symbolStatus.textContent ?? "No part matches. Nothing was inserted.");
      } else {
        const symbol = activeSymbol();
        if (symbol) insertPaletteSymbol(symbol);
        else announce(symbolStatus.textContent ?? "No symbol matches. Nothing was inserted.");
      }
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      highlightSymbol(symbolActive + 1);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      highlightSymbol(symbolActive - 1);
    }
  });
  // A click on a row leaves the field, so the options are reachable by pointer
  // as well as by the arrows; clicking one inserts it like Enter does.
  symbolList.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const option = (event.target as Element | null)?.closest<HTMLButtonElement>(".symbol-item");
    if (!option) return;
    event.preventDefault();
    option.click();
  });
  el("find-open").addEventListener("click", showFind);
  el("find-close").addEventListener("click", closeFind);
  findDialog.addEventListener("click", (event) => {
    if (event.target === findDialog) closeFind();
  });
  findDialog.addEventListener("close", () => {
    if (findReturnFocus) returnFindFocus();
  });
  findInput.addEventListener("input", () => renderFindResults(findInput.value));
  findInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      const first = findResults.querySelector<HTMLButtonElement>(".find-item");
      if (first) first.click();
      else announce(findStatus.textContent ?? "No match. The cursor has not moved.");
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      findResults.querySelector<HTMLButtonElement>(".find-item")?.focus();
    }
  });
  findResults.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = [...findResults.querySelectorAll<HTMLButtonElement>(".find-item")];
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    if (current < 0) return;
    event.preventDefault();
    const next = event.key === "ArrowDown" ? current + 1 : current - 1;
    if (next >= 0 && next < items.length) items[next].focus();
    else findInput.focus();
  });
  for (const item of jumpDialog.querySelectorAll<HTMLButtonElement>(".jump-item")) {
    item.addEventListener("click", () => {
      jumpToPanel(Number(item.dataset.jump));
    });
  }
  el("new-button").addEventListener("click", startNewDocument);
  el("chemistry-example-button").addEventListener("click", loadChemistryExample);
  if (document.querySelector("#subjects")) {
    el("subject-chem").onclick = loadChemistryExample;
    el("subject-phys").onclick = loadMechanicsExample;
    el("subject-math").onclick = () => {
      cancelSweep(); piecewiseMode = false; scrubIndex = 0; namedPointLabel = null;
      el("piecewise-button").textContent = "Piecewise example";
      el("piecewise-button").setAttribute("aria-pressed", "false");
      apply({type:"reset"});
      expression.focus({preventScroll:true});
    };
  }
  el("mechanics-example-button").addEventListener("click", loadMechanicsExample);
  el("balance-cue-button").addEventListener("click", speakBalanceCue);
  el("reset-button").addEventListener("click", () => {
    cancelSweep();
    const fresh = resetState(store);
    scrubIndex = 0;
    namedPointLabel = null;
    piecewiseMode = false;
    const piecewiseButton = el<HTMLButtonElement>("piecewise-button");
    piecewiseButton.textContent = "Piecewise example";
    piecewiseButton.setAttribute("aria-pressed", "false");
    apply({
      type: "replace-tree",
      tree: fresh.tree,
      pack: fresh.pack,
      settings: fresh.settings,
      cursorId: fresh.cursorId,
      // Pass 109: the speech line (and therefore the instructor mirror) must
      // name the reset itself. "row. at the root. Path: row. Press U to undo."
      // told a listener nothing about the document that just came back.
      notice: "Storage cleared and the quadratic demo restored.",
    });
    status.textContent = "Storage cleared and the quadratic demo restored. Press U to undo.";
  });

  el<HTMLInputElement>("export-scope-document").addEventListener("change", () => {
    if (el<HTMLInputElement>("export-scope-document").checked) setExportScope("document");
  });
  el<HTMLInputElement>("export-scope-part").addEventListener("change", () => {
    if (el<HTMLInputElement>("export-scope-part").checked) setExportScope("part");
  });
  el("export-mathml-button").addEventListener("click", () => showExport("mathml"));
  el("export-latex-button").addEventListener("click", () => showExport("latex"));
  el("export-alt-button").addEventListener("click", () => showExport("altText"));
  el("export-copy-button").addEventListener("click", () => void copyExport());
  el("graph-change-button").addEventListener("click", () => {
    // A pointer user gets the same reading, and focus stays on the button.
    speakGraphChange();
  });
  el("issue-next-button").addEventListener("click", goToNextIssue);
  el("validation-speak").addEventListener("click", () => {
    const summary = validationSummary(reportFor(state));
    status.textContent = summary;
    announce(summary);
  });

  /**
   * Pass 44 / F020-1: value at a typed x. Before this, the graph only spoke
   * values it had computed itself — named points and 61 evenly spaced samples —
   * so "what is y at 4" had no path even though the curve passes through it.
   * The probe reads the coefficients the curve is drawn from; it never edits the
   * tree, so it cannot corrupt the equation it is reading.
   */
  function probeAt(x: number): ProbeResult {
    return probeQuadratic(
      // A quadratic graph always has coefficients; the fallback mirrors the
      // coordinate table so the probe and the drawn curve cannot disagree.
      graphModel.coefficients ?? QUADRATIC_DEMO.coefficients,
      x,
      graphModel.viewport,
    );
  }

  function refreshProbeReadout(): void {
    if (!lastProbe) return;
    if (piecewiseMode || equationIsEmpty()) {
      // The document is no longer a quadratic, so the stored answer would lie.
      lastProbe = null;
      probeOutput.textContent = PROBE_HINT;
      return;
    }
    // Silent refresh: an edit must not re-announce an answer nobody asked for.
    lastProbe = probeAt(lastProbe.x);
    const notice = graphFallbackNotice();
    probeOutput.textContent = notice ? `${notice} ${lastProbe.readout}` : lastProbe.readout;
  }

  probeForm.addEventListener("submit", (event) => {
    // The form stays local: submitting must never reload or rewrite the URL.
    event.preventDefault();
    if (sweepPlaying) cancelSweep();
    const refuse = (message: string): void => {
      lastProbe = null;
      updateProbeMarker();
      probeInput.removeAttribute("aria-invalid");
      probeOutput.textContent = message;
      announce(message);
    };
    if (piecewiseMode) {
      refuse(PROBE_PIECEWISE);
      return;
    }
    if (equationIsEmpty()) {
      refuse(PROBE_EMPTY);
      return;
    }
    const parsed = parseProbeX(probeInput.value);
    if (!parsed.ok) {
      // No live region gathers focus, so the refusal is spoken and marked.
      lastProbe = null;
      updateProbeMarker();
      probeInput.setAttribute("aria-invalid", "true");
      probeOutput.textContent = parsed.message;
      announce(parsed.message);
      return;
    }
    probeInput.removeAttribute("aria-invalid");
    const result = probeAt(parsed.x);
    lastProbe = result;
    const notice = graphFallbackNotice();
    probeOutput.textContent = notice ? `${notice} ${result.readout}` : result.readout;
    // The dot answers the same question as the text, so it appears with it.
    updateProbeMarker();
    announce(notice ? `${notice} ${result.speech}` : result.speech);
  });

  /**
   * Pass 206: the inverse of the probe. Homework almost always hands over a
   * height ("when is it 30 feet up?") and asks for x, while every control took
   * an x. A sighted reader draws a horizontal line and reads the crossings;
   * speech had no route to those numbers short of guessing along the table.
   */
  function solveHeightAt(height: number): HeightSolution {
    return solveForHeight(
      // The coefficients the curve is drawn from, so text, table and plot agree.
      graphModel.coefficients ?? QUADRATIC_DEMO.coefficients,
      height,
    );
  }

  function refreshHeightReadout(): void {
    if (lastHeight === null) return;
    if (piecewiseMode || equationIsEmpty()) {
      // The stored height belongs to a curve that is no longer plotted.
      lastHeight = null;
      heightInput.removeAttribute("aria-invalid");
      heightOutput.textContent = HEIGHT_HINT;
      return;
    }
    // Silent refresh: an edit must not speak an answer nobody asked for.
    const solution = solveHeightAt(lastHeight);
    const notice = graphFallbackNotice();
    heightOutput.textContent = notice ? `${notice} ${solution.readout}` : solution.readout;
  }

  heightForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (sweepPlaying) cancelSweep();
    const refuse = (message: string): void => {
      lastHeight = null;
      heightInput.removeAttribute("aria-invalid");
      heightOutput.textContent = message;
      announce(message);
    };
    if (piecewiseMode) {
      refuse(HEIGHT_PIECEWISE);
      return;
    }
    if (equationIsEmpty()) {
      refuse(HEIGHT_EMPTY);
      return;
    }
    const parsed = parseHeight(heightInput.value);
    if (!parsed.ok) {
      refuse(parsed.message);
      heightInput.setAttribute("aria-invalid", "true");
      return;
    }
    heightInput.removeAttribute("aria-invalid");
    const solution = solveHeightAt(parsed.height);
    lastHeight = parsed.height;
    const notice = graphFallbackNotice();
    heightOutput.textContent = notice ? `${notice} ${solution.readout}` : solution.readout;
    announce(notice ? `${notice} ${solution.speech}` : solution.speech);
  });

  // Pass 43 (marker: wire-jsxgraph-plot): a quadratic plot also gets the
  // interactive JSXGraph board inside the visual layer; the SVG/label visual
  // stays in place as the text alternative if the board cannot load.
  const plotWiring = createPlotWiring();
  function showPlotFor(kind: string, data: unknown): void {
    if (kind !== "plot") { plotWiring.clear(); return; }
    void plotWiring.plot((data ?? null) as Parameters<typeof plotWiring.plot>[0]);
  }

  scrub.addEventListener("input", () => {
    const next = Number(scrub.value);
    // Audible scrubbing: a sweep running from an earlier position would keep
    // sounding pitches that no longer match the marker, so scrubbing cancels it.
    if (sweepPlaying) {
      cancelSweep();
      status.textContent = "Sweep stopped for scrubbing. Release to hear this point.";
    }
    namedPointLabel = null;
    if (Number.isFinite(next)) scrubIndex = Math.max(0, Math.min(next, graphModel.points.length - 1));
    updateMarker();
  });
  scrub.addEventListener("change", speakCurrentPoint);

  /**
   * Pass 125: pointing at the curve names the sample under the pointer. Until
   * now the graph could only be inspected by dragging the scrub slider or by
   * the arrow keys, so a sighted colleague looking at a shape had no way to ask
   * "what is this point" without hunting for the slider handle. The click only
   * moves the existing scrub position and then reuses speakCurrentPoint(), so
   * there is exactly one announcement path (A1) and no second readout to drift.
   * A click within half a sample of an exact landmark parks on that landmark, so
   * pointing at a root still speaks x equals 2 and not x equals 2.05.
   */
  const graphSvg = el("graph") as unknown as SVGSVGElement;
  graphSvg.addEventListener("click", (event) => {
    if (equationIsEmpty()) {
      announce("The equation is empty, so there is no graph point yet. Insert a term to begin.");
      return;
    }
    if (graphModel.points.length === 0) {
      announce("This graph has no plotted points to point at yet.");
      return;
    }
    const rect = graphSvg.getBoundingClientRect();
    if (rect.width <= 0) return;
    // The viewBox is fixed and the CSS width is fluid, so client pixels have to
    // be scaled back into viewBox units before the inverse projection.
    const localX = ((event.clientX - rect.left) / rect.width) * graphModel.size.width;
    const x = xAtPlotPixel(localX, graphModel.viewport, graphModel.size);
    if (sweepPlaying) {
      cancelSweep();
      status.textContent = "Sweep stopped for pointing. Point at the curve to hear a point.";
    }
    const picked = pickGraphSample(graphModel.points, graphModel.coordinateRows, x);
    namedPointLabel = picked.row ? picked.row.label : null;
    if (picked.index >= 0) scrubIndex = picked.index;
    updateMarker();
    toolsDisclosure.revealFor(scrub);
    scrub.focus();
    speakCurrentPoint();
  });

  renderHelpTable();
  helpFilter.addEventListener("input", renderHelpTable);
  // No keydown trap is installed here: `shortcutForEvent` already reports
  // Escape (and nothing else) while a text field has focus, so the shared
  // router keeps closing the panel from the filter and every other letter
  // reaches the field as typing.

  buildSettingsControls();
  const vertex = graphModel.coordinateRows.find((row) => row.label === "Vertex");
  if (vertex) {
    let best = 0;
    graphModel.points.forEach((point, index) => {
      if (Math.abs(point.x - vertex.x) < Math.abs(graphModel.points[best].x - vertex.x)) best = index;
    });
    scrubIndex = best;
  }
  toolsDisclosure.bind();
  // Pass 632: the pass-630 focus speech was dead code (never imported), so a
  // focused control was silent. Bind the delegated focusin listener to the
  // single speaking channel.
  // Focus speech stays available while the orb is at rest. During an orb turn
  // the loop owns the speaking channel, so focusing the orb or another control
  // must not launch a second browser voice over the answer.
  bindControlSpeech(document, (text) => {
    if (voiceLoop.state() !== "idle") return;
    announceVisible(text);
  });
  render();
  /**
   * Pass 341: a successful molecule command must be VISIBLE. Measured live
   * before this helper: from the Math subject, "rotate the molecule" spun a
   * canvas inside the hidden #chem-studio (pack !== "chem") and "show a
   * water molecule" loaded the reaction but left focus on #voice-text with
   * the canvas ~1400px below the fold — the rotation changed nothing the
   * learner could see. The studio is hidden by pack (sync sets
   * `chemStudio.hidden = pack !== "chem"`), not by the Tools disclosure, so
   * revealing it means loading the chemistry example when another pack is
   * active, then scroll + focus the canvas — the same reveal-then-focus the
   * [data-go] jump uses. Refusals never call this: focus stays put.
   */
  function revealMolecule(): void {
    if (state.pack !== "chem") loadChemistryExample();
    const canvas = el<HTMLCanvasElement>("molecule-canvas");
    canvas.scrollIntoView({ block: "start" });
    canvas.focus({ preventScroll: true });
  }

  /**
   * Pass 62 (marker: wire-excalidraw-panel): the whiteboard is opt-in. The
   * host starts hidden and empty in index.html so the cold resting stage is
   * untouched; opening lazily imports the Excalidraw chunk (its CSS travels
   * inside that chunk, never as an external asset) and unmounts on close,
   * clear or got-it. The equal text alternative from sketchToText is shown
   * next to the canvas and announced in the one polite live region.
   */
  type SketchModule = typeof import("./ui/excalidraw-visual");
  let sketchModule: SketchModule | null = null;
  let sketchUnmount: (() => void) | null = null;
  let sketchOpen = false;

  function sketchHost(): HTMLElement {
    return el<HTMLElement>("sketch-host");
  }

  /**
   * Pass 158 (marker: whiteboard-polish): an empty sketch used to be spoken as
   * "Whiteboard, read-only. 1 element: The sketch is empty.." because
   * openSketch("") handed sketchToText([]) -> ["The sketch is empty."] to this
   * counter, which counted the placeholder line as one element and appended a
   * period to a sentence that already had one. Empty (no lines, or the single
   * placeholder line) now short-circuits to exactly "Whiteboard, read-only. The
   * sketch is empty."; non-empty sketches keep the counted format.
   */
  function sketchTextLine(lines: string[]): string {
    const empty =
      lines.length === 0 || (lines.length === 1 && lines[0] === "The sketch is empty.");
    if (empty) return "Whiteboard, read-only. The sketch is empty.";
    // each sentence already ends in a single period; join without doubling it
    const body = lines.map((line) => line.replace(/\.+$/, "")).join("; ");
    return `Whiteboard, read-only. ${lines.length} element${lines.length === 1 ? "" : "s"}: ${body}`;
  }

  function closeSketch(announceClose: boolean): void {
    if (!sketchOpen && !sketchUnmount) return;
    sketchOpen = false;
    const unmount = sketchUnmount;
    sketchUnmount = null;
    if (unmount) unmount();
    const host = sketchHost();
    host.hidden = true;
    // Pass 152 (marker: whiteboard-open-fix): #sketch-text and #sketch-close
    // live in the static .sketch-bar inside #sketch-host, so only the
    // .sketch-canvas mount node may be removed here. Clearing host.innerHTML
    // destroyed the bar the boot-time #sketch-close listener is bound to.
    host.querySelector(".sketch-canvas")?.remove();
    const textNode = el<HTMLElement>("sketch-text");
    if (textNode) textNode.textContent = "The sketch is empty.";
    if (announceClose) announce("Whiteboard closed.");
  }

  async function openSketch(figure: string): Promise<void> {
    const host = sketchHost();
    const mod = sketchModule ?? (await import("./ui/excalidraw-visual"));
    sketchModule = mod;
    const [{ createElement }, { createRoot }] = await Promise.all([
      import("react"),
      import("react-dom/client"),
    ]);
    const result = figure ? mod.autoFigureSketch(figure) : { sketch: [], lines: [] as string[] };
    const sketch = figure ? result.sketch : [];
    if (sketchUnmount) {
      sketchUnmount();
      sketchUnmount = null;
    }
    host.hidden = false;
    // Pass 152 (marker: whiteboard-open-fix): keep the static .sketch-bar
    // (#sketch-text + #sketch-close) and drop only a stale mount node, so
    // open -> close -> open keeps the close button alive and reachable.
    host.querySelector(".sketch-canvas")?.remove();
    const bar = el<HTMLElement>("sketch-close").parentElement;
    const textNode = el<HTMLElement>("sketch-text");
    const mount = document.createElement("div");
    mount.className = "sketch-canvas";
    mount.tabIndex = -1;
    host.insertBefore(mount, bar ?? null);
    sketchOpen = true;
    const root = createRoot(mount);
    root.render(
      createElement(mod.ExcalidrawVisual, {
        open: true,
        readOnly: mod.isReadOnlyByDefault(),
        sketch,
        label: figure ? `Whiteboard sketch of ${figure}` : "Whiteboard",
      }),
    );
    sketchUnmount = () => root.unmount();
    const text = mod.sketchToText(sketch);
    const sentence = sketchTextLine(text);
    if (textNode) textNode.textContent = sentence;
    announce(sentence);
    mount.focus?.({ preventScroll: true });
  }

  /**
   * Pass 62 (marker: wire-excalidraw-panel): explicit voice phrases only —
   * "whiteboard", "sketch" or "draw me a <figure>". Anything else returns
   * null so the ordinary lesson path keeps it.
   */
  function voiceSketchFigure(utterance: string): string | null {
    const parsed = sketchModule ? sketchModule.parseVoiceSketchRequest(utterance) : null;
    if (parsed !== null) return parsed;
    const raw = utterance.trim().toLowerCase();
    if (!raw) return null;
    if (/^(open|show|close)?\s*(the\s+)?(whiteboard|sketch)\b/.test(raw)) return "";
    return null;
  }

  function runVoiceCommand(command: VoiceCommand): void {
    switch (command.kind) {
      case "subject":
        if (command.subject === "math") {
          cancelSweep(); piecewiseMode = false; scrubIndex = 0; namedPointLabel = null;
          el("piecewise-button").textContent = "Piecewise example";
          el("piecewise-button").setAttribute("aria-pressed", "false");
          apply({type:"reset"});
          expression.focus({preventScroll:true});
        } else if (command.subject === "chem") loadChemistryExample();
        else loadMechanicsExample();
        return;
      case "plot":
        if (command.expression) {
          cancelSweep();
          piecewiseMode = false;
          apply({ type: "dictate", tree: command.expression.tree });
        }
        speakGraphSummary();
        return;
      case "read":
        handleShortcut(command.scope === "equation" ? "read-equation" : "read-part");
        return;
      case "explain":
        handleShortcut(command.scope === "graph" ? "graph-summary" : "surroundings");
        return;
      case "repeat":
        handleShortcut("repeat-announcement");
        return;
      case "stop":
        stopAudio();
        return;
      case "help":
        showHelp();
        return;
      case "undo":
        handleShortcut("undo");
        return;
      case "clear":
        visualFactory.clear();
        stopManimClip();
        closeSketch(false);
        plotWiring.clear();
        lessonSurface.clear();
        lesson.reset();
        syncTopicLine();
        return;
      case "next":
        visualFactory.next();
        stopManimLoop();
        manimClips.next();
        plotWiring.clear();
        return;
      case "got-it":
        visualFactory.gotIt();
        stopManimClip();
        closeSketch(false);
        plotWiring.clear();
        lessonSurface.clear();
        lesson.reset();
        syncTopicLine();
        return;
      case "molecule": {
        // Pass 317: spoken/typed control of the Chemistry 3D viewer. Every
        // phrase first makes sure a molecule is loaded (the chemistry
        // example is the only document with species), then reuses the
        // viewer's own actions so voice, buttons and keyboard stay identical.
        const ensureMolecule = (): boolean => {
          if (moleculeViewer.getModel()) return true;
          loadChemistryExample();
          return moleculeViewer.getModel() !== null;
        };
        const refuseMolecule = (verb: string) => {
          const text = `No molecule is loaded, so I could not ${verb}. Nothing changed.`;
          status.textContent = text;
          announce(text);
        };
        const speciesMissing = (formula: string) => {
          const text = `${formula} is not a species in the current reaction, so there is no ${formula} molecule to show. Nothing changed.`;
          status.textContent = text;
          announce(text);
        };
        let handled = false;
        if (command.action === "show") {
          if (!ensureMolecule()) refuseMolecule("show a molecule");
          else if (command.formula && !moleculeViewer.selectFormula(command.formula)) speciesMissing(command.formula);
          else handled = true;
        } else if (command.action === "describe") {
          if (!ensureMolecule()) refuseMolecule("describe a molecule");
          else if (command.formula && moleculeViewer.getModel()?.formula !== command.formula && !moleculeViewer.selectFormula(command.formula, { announce: false })) speciesMissing(command.formula);
          else if (moleculeViewer.describeCurrent()) handled = true;
        } else if (command.action === "rotate") {
          if (!ensureMolecule() || !moleculeViewer.rotate(command.direction ?? "right")) refuseMolecule("rotate the molecule");
          else handled = true;
        } else if (command.action === "zoom-in") {
          if (!ensureMolecule() || !moleculeViewer.zoom("in")) refuseMolecule("zoom the molecule");
          else handled = true;
        } else if (command.action === "zoom-out") {
          if (!ensureMolecule() || !moleculeViewer.zoom("out")) refuseMolecule("zoom the molecule");
          else handled = true;
        } else if (command.action === "reset") {
          if (!ensureMolecule() || !moleculeViewer.reset()) refuseMolecule("reset the molecule view");
          else handled = true;
        } else if (command.action === "next-atom") {
          if (!ensureMolecule() || !moleculeViewer.stepAtom(1)) refuseMolecule("inspect the next atom");
          else handled = true;
        } else if (command.action === "previous-atom") {
          if (!ensureMolecule() || !moleculeViewer.stepAtom(-1)) refuseMolecule("inspect the previous atom");
          else handled = true;
        } else if (command.action === "selected-atom") {
          if (!ensureMolecule() || !moleculeViewer.describeSelectedAtom()) refuseMolecule("describe the selected atom");
          else handled = true;
        }
        if (handled) revealMolecule();
        return;
      }
      case "physics": {
        // Pass 342: the golden-path spoken physics ask. Delegates to the
        // same runner as the dedicated Ask field (which validates before
        // editing and speaks once via announceVisible), loading mechanics
        // only after value refusals; on success the stage is revealed and
        // focused. Refusals announce through the runner and move nothing.
        if (runMotionAsk(command.text, true)) revealMotion();
        return;
      }
      case "tools": {
        if (toolsDisclosure.isOpen()) {
          toolsDisclosure.close();
          status.textContent = "Tools collapsed. Say “tools” to open them again.";
          announce("Tools collapsed. Say tools to open them again.");
        } else {
          toolsDisclosure.open();
          status.textContent = "Tools expanded. Graph, edit, export, preferences and mirror are available. Tab moves into Tools; Escape closes it.";
          announce("Tools expanded. Graph, edit, export, preferences and mirror are available.");
        }
        return;
      }
      case "speech-speed": {
        // Pass 339: reuse the exact settings patch the slider commits, so
        // the announcement ("Speech speed ..."), slider position and
        // persisted value stay identical across voice, typing and slider.
        // At a bound (or on a query) nothing changes and the current value
        // is read back instead of claiming a change that did not happen.
        const next = resolveSpeechSpeedCommand(command, state.settings.speechSpeed);
        if (next === state.settings.speechSpeed) {
          const text = `Speech speed ${speedLabel(next)}.`;
          status.textContent = text;
          announceVisible(text);
        } else {
          apply({ type: "settings", patch: { speechSpeed: next } });
        }
        return;
      }
      case "voice-status": {
        // Pass 319: reveal Settings (opens Tools only) and read the existing
        // unconnected notice exactly once. Deliberately no panel focus:
        // voice.ts refocuses the command field on submit, so moving focus
        // here would be overridden and would strand keyboard learners.
        // Pass 327: reveal alone leaves that fieldset thousands of pixels
        // below the viewport on narrow screens — a sighted learner sees
        // nothing change. The fieldset is located structurally (the sole
        // masked key field inside Settings), never by its key identifiers,
        // so no client secret path is introduced.
        toolsDisclosure.revealFor(el<HTMLElement>("settings-panel"));
        el<HTMLElement>("settings-panel")
          .querySelector('input[type="password"]')
          ?.closest("fieldset")
          ?.scrollIntoView({ block: "start" });
        announceVisible("Not connected — no voice model is configured. Typed commands and browser speech remain available.");
        return;
      }
    }
  }
  // Pass 389: the tutor panel is LLM-backed. The router uses the same-origin
  // model proxy when it is healthy and the deterministic teacher otherwise,
  // so a dead provider is invisible to the learner.
  const modelRouter = createStaveRouter();
  const tutorBrain = createTutorBrain({ router: modelRouter });
  const tutorContext = () => ({
    display: (expression.textContent ?? "").trim(),
    summary: (el<HTMLElement>("expression-summary").textContent ?? "").trim(),
    subject: state.pack,
  });
  const tutorPanel = bindTutorPanel({
    brain: tutorBrain,
    context: tutorContext,
    speak: (line) => announceVisible(line),
  });
  el("stop-button").addEventListener("click", () => {
    modelRouter.cancelAll();
    tutorPanel?.controller.cancel();
  });
  // Pass 512 (marker: teaching-loop): the free-text path is a lesson loop, not
  // a one-shot question. A learner who names a topic gets a diagnosis, an
  // explanation, and a quiz; "got it" clears the visual and the topic. The
  // loop speaks through announceVisible so the eye, the ear and the mirror
  // hear one sentence, and it draws through the same visual factory.
  // Pass 497: the orb is the product loop. A spoken turn routes through the
  // same teaching loop as a typed question, but the voice loop owns speech
  // and the live region for that turn so a reply is never spoken twice.
  // Pass 30 + Pass 38 (marker: release-verify): notation goes through the
  // local formatter synchronously so the mirror line is never empty; MathML
  // prefers the MathCAT server (cached) and upgrades the line when it answers.
  // `spokenLine`/`spokenLineSync` in speech-format.ts are the single seam, and
  // `speakMathPreferred` is now awaited below instead of being dead code.
  const speakMathSync = spokenLineSync;
  const speakMathPreferred = spokenLine;
  // Counted rather than boolean: overlapping lesson/voice turns can finish out
  // of order, and the first turn ending must not hand the second turn's
  // onSpeech back to Presenter.
  let voiceTurns = 0;
  // A structured lesson card belongs to the spoken line it was produced with;
  // `onSpeech` runs inside `lesson.handle` before the loop hands the same line
  // to `onReply`, so stash it here and forward it once.
  let voiceCard: { line: string; components: unknown[] } | null = null;
  const lesson = createTeachingLoop({
    onSpeech: (line) => {
      // Pass 500 (marker: speech-format-wired): the teaching loop speaks
      // notation ("x^2", "a/b", "H2O"); plainText strips Markdown and
      // speakMath/speakFormula turn the notation into words the ear can use.
      const spoken = plainText(speakMathSync(line.say));
      if (voiceTurns > 0) {
        status.textContent = spoken;
        voiceCard = line.card && line.card.length > 0 ? { line: spoken, components: line.card } : null;
        try { showVisualFor(spoken); } catch { /* the spoken reply stands */ }
        return;
      }
      announceVisible(spoken, "", line.card);
    },
    onVisual: (visual) => {
      if (!visual) { stopManimLoop(); visualFactory.clear(); plotWiring.clear(); return; }
      const choice = chooseVisual(visual.topic, state.pack);
      if (choice.kind === "none") return;
      const label = visualLabelFor(choice);
      const alternative = textAlternative(choice.kind, choice.data);
      // pass 147 (marker: visual-factory-illegal-invocation): isolate the
      // visual render so a failure never escapes the teaching loop's onVisual.
      try {
        visualFactory.show(choice.kind, choice.data, {
          ...(label ? { label } : {}),
          ...(alternative ? { alternative } : {}),
        });
      } catch { /* the lesson stands even when the figure cannot be drawn */ }
    },
  });
  // Pass 508: Directive v9 gives the learner one small topic line, and it
  // appears only once a topic has been named. It mirrors the lesson loop's
  // own title ("Fractions"), so the eye, the ear and the live region agree.
  const topicLine = document.querySelector<HTMLElement>("#topic-line");
  const syncTopicLine = (): void => {
    if (!topicLine) return;
    topicLine.textContent = lesson.title ?? "";
  };
  syncTopicLine();
  // Voice loop: the crystal orb listens, thinks and speaks. The resting
  // stage stays "Your turn"; the first tap / Space / Enter on the orb opens
  // the microphone (a user gesture, so the browser allows it), and from then
  // on the loop owns the turn, the state line and the orb level.
  const orbStage = document.querySelector<HTMLElement>("#orb-stage");
  const stateLine = document.querySelector<HTMLElement>("#state-line");
  // Pass 508: true once the orb loop is configured, so the shared Escape
  // route knows the orb owns Escape while the learner is in a voice turn.
  let orbVoiceReady = false;
  if (orbStage && stateLine) {
    // Pass 550 (marker: orb-island): the official orb-ui <Orb> (theme
    // "circle") is mounted as a React 19 island inside #orb-stage and the
    // hand-drawn canvas crystal is replaced by it. The voice loop keeps
    // owning state and level; onState/onLevel re-render the island, and the
    // stage keeps the root contract (single control, data-state, 120px+).
    let orbIslandState: string = orbStage.getAttribute("data-state") ?? "idle";
    let orbIslandLevel = 0;
    let orbIslandRender: ((state: string, level: number) => void) | null = null;
    // PASS 125 (marker: design-missing-alt-text-on-orb): selector for the
    // orb-ui paint slots (content/glow/surface/bars), resolved when the island
    // module loads, so the relay below can aria-hide them without hiding the
    // named control.
    let orbDecorativeSelector = '[data-orb-ui-slot="content"]';
    const mountOrbIsland = async (): Promise<void> => {
      if (orbIslandRender) return;
      try {
        const [{ createRoot }, islandModule] = await Promise.all([
          import("react-dom/client"),
          import("./ui/orb-island"),
        ]);
        const renderIsland = islandModule.orbIsland ?? islandModule.default;
        orbDecorativeSelector = islandModule.ORB_DECORATIVE_SELECTOR;
        const host = document.createElement("div");
        host.id = "orb-island-host";
        orbStage.replaceChildren(host);
        const root = createRoot(host);
        orbIslandRender = (state, level) => {
          root.render(
            renderIsland({
              state,
              level,
              onActivate: () => {
                if (voiceLoop.state() === "idle") void voiceLoop.start();
              },
            }) as never,
          );
        };
        orbIslandRender(orbIslandState, orbIslandLevel);
      } catch {
        // A failed island mount leaves the shipped markup in place: the
        // stage is still the single labelled control.
        orbIslandRender = null;
      }
    };
    void mountOrbIsland();
    // PASS 125 (marker: design-missing-alt-text-on-orb): orb-ui hides its
    // glow/surface rings but leaves the `.orb-ui__content` / bar paint
    // wrappers in the accessibility tree, so the orb's single named control
    // read as an unlabeled group on the mobile build. Silence every
    // non-focusable orb-ui slot (never the control) so the orb's AX subtree is
    // exactly one named button described by #state-line.
    const silenceOrbDecorativeLayers = (root: ParentNode): void => {
      const slots = root.querySelectorAll<HTMLElement>(orbDecorativeSelector);
      slots.forEach((slot) => {
        slot.setAttribute("aria-hidden", "true");
      });
    };

    // Pass 97 (marker: a11y-audit-1): the voice loop writes aria-pressed and
    // the live aria-label onto #orb-stage, but #orb-stage is a role="group"
    // wrapper (review 560 nested-interactive) and the node that actually takes
    // focus / is read by the accessibility tree is the island's
    // <button data-orb-ui-slot="control">. Measured before this relay: the
    // control kept aria-pressed=null and the resting label while the state
    // line said "Listening". Relay the loop's state onto that one control and
    // drop the stage's duplicate aria-pressed so the announced control and the
    // visible state line never disagree.
    const relayOrbState = (): void => {
      const control = orbStage.querySelector(ORB_ISLAND_CONTROL_SELECTOR);
      silenceOrbDecorativeLayers(orbStage);
      relayOrbA11y(orbStage, control ?? null);
    };
    new MutationObserver(relayOrbState).observe(orbStage, {
      attributes: true,
      attributeFilter: ["aria-pressed", "aria-label", "data-state"],
      childList: true,
      subtree: true,
    });
    relayOrbState();
    voiceLoop.configure({
      orb: orbStage as unknown as VoiceLoopDeps["orb"],
      stateLine,
      liveRegion: announcer,
      onState: (state) => {
        orbIslandState = state;
        orbIslandRender?.(orbIslandState, orbIslandLevel);
        // The orb loop is the one speaking channel during a turn: silence any
        // presenter browser speech or queued live-region write as soon as the
        // loop leaves idle (listening included), so a focus announcement made
        // just before the tap can never talk over the turn or its reply.
        if (state !== "idle") {
          try {
            presenter.cancelSpeech();
          } catch { /* presenter speech is best effort */ }
        }
      },
      onLevel: (level) => {
        orbIslandLevel = level;
        orbIslandRender?.(orbIslandState, orbIslandLevel);
      },
      onIntent: async (text) => {
        voiceTurns += 1;
        try {
          // Pass 168 (marker: voice-llm-turn): a spoken question is a real
          // tutor turn, not a lesson-bank command. Before this, every spoken
          // sentence went to the offline teaching loop; anything outside its
          // small topic list answered "Name a topic in Math, Chemistry, or
          // Physics to begin." and never reached the LLM. Explicit lesson
          // controls keep the structured bank; every free-form question goes
          // to the same brain as the typed tutor panel.
          const lower = text.trim().toLowerCase().replace(/[.!?]+$/g, "").replace(/\s+/g, " ");
          const lessonCommand = /^(?:(?:can i (?:have|get)|give me|ask me|show me)\s+)?(?:a\s+)?(?:hint|quiz|quiz me|test me|worked example|example|worked problem|another example|one more example|next question|next one|next practice|repeat(?: that| it| the question| the lesson)?|say (?:that|it) again|slower|slow down|go slower|more slowly|got it|i got it|i understand|clear(?: the)? lesson|clear this|clear it|move on)$/.test(lower);
          voiceCard = null;
          if (lesson.phase !== "idle" && lessonCommand) {
            const reply = await lesson.handle(text);
            return reply.say;
          }
          const answer = await tutorBrain.ask("question", text, tutorContext());
          return answer.say;
        } finally {
          voiceTurns = Math.max(0, voiceTurns - 1);
          syncTopicLine();
        }
      },
      onReply: (text) => {
        // Pass 500 (marker: speech-format-wired): the visible status line and
        // the spoken reply stay one sentence, with notation spelled out.
        const spoken = plainText(speakMathSync(text));
        status.textContent = spoken;
        // Pass 168 (marker: voice-llm-turn): a spoken answer is also a lesson
        // turn for the eye, the A2UI surface and the mirror, not only audio.
        // `silent` because voiceLoop already wrote the live region and owns TTS.
        try { showVisualFor(spoken); } catch { /* the reply stands */ }
        const card = voiceCard && voiceCard.line === spoken ? voiceCard.components : undefined;
        voiceCard = null;
        try { lessonSurface.show(spoken, { title: lesson.title, silent: true, ...(card ? { components: card } : {}) }); } catch { /* optional surface */ }
        try {
          state = { ...state, speechLine: spoken };
          publishMirror();
        } catch { /* mirror is best effort */ }
      },
      // Server voice: Gemini 4 Live / Gemini TTS / Magpie speech streams real
      // PCM audio with a live loudness envelope; Groq Whisper / Riva / fallbacks
      // transcribe the captured VAD segment. Web Speech stays the fallback.
      providers: [
        {
          ...createServerTtsProvider(serverSpeak),
          available: () => serverVoiceReady("tts"),
        },
      ],
      transcribe: serverTranscribe,
      transcribeReady: () => serverVoiceReady("stt"),
    });
    const startListening = (): void => {
      if (voiceLoop.state() === "idle") void voiceLoop.start();
    };
    orbStage.addEventListener("click", startListening);
    orbStage.addEventListener("keydown", (event) => {
      if (event.key === " " || event.key === "Enter" || event.key === "Spacebar") startListening();
    });
    orbVoiceReady = true;
  }
  if (document.querySelector("#earth")) voiceControl = setupVoice(tree => {
    cancelSweep();
    piecewiseMode = false;
    apply({ type: "dictate", tree });
  }, runVoiceCommand, (text) => {
    const figure = voiceSketchFigure(text);
    if (figure !== null) { void openSketch(figure); return; }
    // Free-form typed or dictated speech uses the exact same tutor brain and
    // single TTS channel as the orb. The lesson bank is never started by an
    // arbitrary sentence, so it cannot lecture unasked.
    void voiceLoop.submitText(text).then(syncTopicLine, syncTopicLine);
  }, {
    // The main voice loop owns the crystal orb: its real-time level (mic RMS
    // while listening, TTS envelope while speaking) drives the orb visual.
    level: () => voiceLoop.level(),
    active: () => voiceLoop.state() !== "idle",
    stop: () => {
      // Hand the microphone to the legacy form: one recognizer at a time.
      try {
        if (voiceLoop.state() !== "idle") voiceLoop.dispose();
      } catch { /* not configured yet */ }
    },
  });
  el<HTMLButtonElement>("open-sketch").addEventListener("click", () => { void openSketch(""); });
  el<HTMLButtonElement>("sketch-close").addEventListener("click", () => closeSketch(true));
  status.textContent = loaded
    ? "Saved document restored from this browser."
    : (unreadableNotice ?? "Ready when you are. Name a topic to begin.");

  // Pass 157: the heartbeat used to skip while `document.hidden`, which is
  // exactly the state the student window is in whenever the instructor is
  // reading the mirror in front (measured in Chromium: mirror flipped to
  // "No updates from the student window for 3 seconds..." at 3160 ms while the
  // student page was alive and responsive). Silence must mean the student is
  // gone, not that it is behind the mirror, so the beat continues while hidden.
  window.setInterval(() => {
    mirror.publish(mirrorMessage());
  }, 800);
  window.addEventListener("pagehide", () => mirror.close());
}

function boot(): void {
  if (isMirrorWindow()) bootMirrorWindow();
  else bootStudentWindow();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
}
