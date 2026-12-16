import { dictate } from "./dictation";
import type { StaveTree } from "../core/types";
import { parseSpokenPhysicsUtterance, type SpokenPhysicsRequest } from "./spoken-physics";
import { clampSpeechSpeed, SPEECH_SPEED } from "../core/speech";

/**
 * Shared typed/spoken intent layer for the one voice field.
 *
 * Typed Enter and a final speech transcript both go through `parseVoiceInput`,
 * so a command cannot work in one channel and silently fail in the other. The
 * parser is pure: it never mutates the document, and anything uncertain comes
 * back as a preview/clarifying question rather than as an executed action.
 */
export type VoiceSubject = "math" | "chem" | "phys";

export type MoleculeFormulaWord = "H2" | "O2" | "H2O";

export type MoleculeVoiceAction =
  | "show"
  | "describe"
  | "rotate"
  | "zoom-in"
  | "zoom-out"
  | "reset"
  | "next-atom"
  | "previous-atom"
  | "selected-atom";

export type VoiceCommand =
  | { kind: "subject"; subject: VoiceSubject }
  | {
      kind: "molecule";
      action: MoleculeVoiceAction;
      formula?: MoleculeFormulaWord;
      direction?: "left" | "right" | "up" | "down";
    }
  | { kind: "physics"; text: string; request: SpokenPhysicsRequest }
  | { kind: "plot"; expression?: { tree: StaveTree; display: string } }
  | { kind: "read"; scope: "equation" | "part" }
  | { kind: "explain"; scope: "graph" | "part" }
  | { kind: "tutor"; action: "explain" | "why" | "hint" | "quiz" }
  | { kind: "repeat" }
  | { kind: "stop" }
  | { kind: "help" }
  | { kind: "undo" }
  | { kind: "clear" }
  | { kind: "next" }
  | { kind: "got-it" }
  | { kind: "tools" }
  | { kind: "speech-speed"; mode: "faster" | "slower" | "normal" | "set" | "query"; value?: number }
  | { kind: "voice-status" };

export type VoiceParse =
  | { status: "command"; command: VoiceCommand; label: string }
  | {
      status: "confirm";
      command: VoiceCommand;
      label: string;
      preview: string;
    }
  | { status: "clarify"; preview: string }
  | { status: "dictate"; tree: StaveTree; display: string }
  | { status: "unknown"; message: string };

const SUBJECT_NAMES: Record<VoiceSubject, string> = {
  math: "math",
  chem: "chemistry",
  phys: "physics",
};

/** The exact text and command last shown to the learner as a preview. */
export type VoicePreview = { text: string; command: VoiceCommand };

/**
 * A bare "read" or "explain" may only run when the learner has been shown the
 * exact interpretation. Voice and typed input both use this gate: an
 * uncertain command that was never previewed, or whose field text changed
 * after the preview, is previewed again instead of silently executing.
 */
export function canExecutePreviewed(
  parsed: VoiceParse,
  text: string,
  previewed: VoicePreview | null,
): boolean {
  return (
    parsed.status === "confirm" &&
    previewed !== null &&
    previewed.text === text &&
    JSON.stringify(previewed.command) === JSON.stringify(parsed.command)
  );
}

export function commandLabel(command: VoiceCommand): string {
  switch (command.kind) {
    case "subject":
      return `Switch to ${SUBJECT_NAMES[command.subject]}`;
    case "plot":
      return command.expression
        ? `Plot ${command.expression.display} and describe its roots`
        : "Describe the graph";
    case "read":
      return command.scope === "equation" ? "Read the whole equation" : "Read the selected part";
    case "explain":
      return command.scope === "graph" ? "Explain the graph" : "Explain the selected part";
    case "tutor":
      return command.action === "why" ? "Explain why (tutor)" : command.action === "hint" ? "Show the next tutor hint" : command.action === "quiz" ? "Start the tutor quiz" : "Explain with the tutor";
    case "repeat":
      return "Repeat the last announcement";
    case "stop":
      return "Stop audio";
    case "help":
      return "Open help";
    case "undo":
      return "Undo the last edit";
    case "clear":
      return "Clear the visual";
    case "next":
      return "Next visual";
    case "got-it":
      return "Got it, erase the visual";
    case "molecule": {
      const formulaLabel: Partial<Record<MoleculeFormulaWord, string>> = {
        H2: "hydrogen (H2)",
        O2: "oxygen (O2)",
        H2O: "water (H2O)",
      };
      const named = command.formula ? ` ${formulaLabel[command.formula]}` : "";
      switch (command.action) {
        case "show":
          return `Show${named} molecule in 3D`;
        case "describe":
          return command.formula ? `Describe${named} molecule` : "Describe the molecule";
        case "rotate":
          return command.direction ? `Rotate molecule ${command.direction}` : "Rotate molecule";
        case "zoom-in":
          return "Zoom molecule in";
        case "zoom-out":
          return "Zoom molecule out";
        case "reset":
          return "Reset molecule view";
        case "next-atom":
          return "Next molecule atom";
        case "previous-atom":
          return "Previous molecule atom";
        case "selected-atom":
          return "Describe selected atom";
      }
    }
    case "physics":
      return "Ask the motion stage";
    case "tools":
      return "Toggle the Tools panel";
    case "speech-speed":
      switch (command.mode) {
        case "faster":
          return "Speak faster";
        case "slower":
          return "Speak slower";
        case "normal":
          return "Set speech speed to normal";
        case "set":
          return `Set speech speed to ${speechSpeedWords(command.value ?? SPEECH_SPEED.default)}`;
        case "query":
          return "Check speech speed";
      }
    case "voice-status":
      return "Check voice model status";
  }
}

/** Spoken/written label for one clamped speed multiplier ("normal" at 1x). */
function speechSpeedWords(value: number): string {
  const v = clampSpeechSpeed(value);
  return v === SPEECH_SPEED.default ? "normal" : `${v.toFixed(1)} times`;
}

/**
 * Resolve a pace command against the current setting, using the same clamp
 * and 0.1 step as the Settings slider, so voice, typed input and the slider
 * can never disagree about the outcome.
 */
export function resolveSpeechSpeedCommand(
  command: Extract<VoiceCommand, { kind: "speech-speed" }>,
  current: number,
): number {
  const cur = clampSpeechSpeed(current);
  switch (command.mode) {
    case "faster":
      return clampSpeechSpeed(cur + SPEECH_SPEED.step);
    case "slower":
      return clampSpeechSpeed(cur - SPEECH_SPEED.step);
    case "normal":
      return SPEECH_SPEED.default;
    case "set":
      return clampSpeechSpeed(command.value);
    case "query":
      return cur;
  }
}

/** Lower-case, strip wake/politeness words and punctuation without touching maths text. */
function plainWords(raw: string): string {
  let s = raw
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[–—−]/g, "-")
    .replace(/[.,!?;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  // "Hey STAVE, ..." / "Okay STAVE ..." are common recognizer prefixes.
  s = s.replace(/^(?:(?:hey|ok|okay)\s+)?stave(?:,\s*|\s+)/, "").trim();
  s = s.replace(/^(?:please\s+)+/, "").replace(/\s+please$/, "").trim();
  return s;
}

function cleanedForExpression(raw: string): string {
  let s = raw
    .normalize("NFKC")
    .trim()
    .replace(/[.?!]+$/, "")
    .trim();
  s = s.replace(/^(?:(?:hey|ok|okay)\s+)?stave(?:,\s*|\s+)/i, "").trim();
  s = s.replace(/^(?:please\s+)+/i, "").replace(/\s+please$/i, "").trim();
  return s;
}

function subjectOf(word: string): VoiceSubject | null {
  const w = word.toLowerCase();
  if (/^(?:math|maths|mathematics|algebra|quadratic)$/.test(w)) return "math";
  if (/^(?:chem|chemistry|reaction|molecule|water)$/.test(w)) return "chem";
  if (/^(?:phys|physics|mechanics|mechanical|force|motion)$/.test(w)) return "phys";
  return null;
}

function parseSubject(s: string): VoiceSubject | null {
  const direct =
    /^(?:back\s+to\s+|return\s+to\s+|go\s+back\s+to\s+|switch\s+(?:back\s+)?to\s+|switch\s+(?:the\s+)?subject\s+to\s+|change\s+(?:back\s+)?to\s+|change\s+(?:the\s+)?subject\s+to\s+|go\s+to\s+|move\s+to\s+|take\s+me\s+(?:back\s+)?to\s+|load\s+|open\s+|show\s+(?:me\s+)?|start\s+|use\s+|give\s+me\s+|get\s+me\s+|fetch\s+|make\s+|create\s+|draw\s+|build\s+)(?:the\s+|a\s+)?(.+)$/.exec(
      s,
    );
  if (direct) {
    let target = direct[1]
      .replace(/^(?:the\s+|a\s+)?/, "")
      .replace(/\s+(?:example|subject|mode|demo|world|lesson|page)$/, "")
      .trim();
    target = target.replace(/^quadratic\s+/, "").trim();
    const subject = subjectOf(target);
    if (subject) return subject;
    if (/^(?:water molecule|water|reaction example)$/.test(target)) return "chem";
    if (/^(?:force example|mechanics example|motion example)$/.test(target)) return "phys";
  }
  // Bare subject names and the two named lesson nouns are unambiguous.
  const bare = s.replace(/\s+(?:example|subject|mode|demo|world|lesson|page)$/, "").trim();
  if (/^(?:quadratic demo|algebra demo)$/.test(bare)) return "math";
  if (/^(?:water molecule)$/.test(bare)) return "chem";
  return subjectOf(bare);
}

const MOLECULE_FORMULA_WORDS: ReadonlyArray<{ formula: MoleculeFormulaWord; pattern: string }> = [
  { formula: "H2", pattern: "(?:hydrogen(?:\\s+gas|\\s+molecule)?|h2)" },
  { formula: "O2", pattern: "(?:oxygen(?:\\s+gas|\\s+molecule)?|o2)" },
  { formula: "H2O", pattern: "(?:water(?:\\s+molecule)?|h2o)" },
];

/**
 * Spoken control for the Chemistry 3D viewer (pass 317). Runs after subject
 * switching, so generic "water molecule" / "show chemistry" still load the
 * chemistry example exactly as before; this only claims phrases that name a
 * species for the viewer ("show hydrogen"), a view action ("rotate
 * molecule", "zoom in", "reset view"), or atom inspection ("next atom",
 * "what atom is selected"). Whole-string anchored like every other command,
 * so a dictated equation is never captured.
 */
function parseMolecule(s: string): VoiceParse | null {
  const molecule = (
    action: MoleculeVoiceAction,
    extra: { formula?: MoleculeFormulaWord; direction?: "left" | "right" | "up" | "down" } = {},
  ): VoiceParse => ({
    status: "command",
    command: { kind: "molecule", action, ...extra },
    label: commandLabel({ kind: "molecule", action, ...extra }),
  });

  // Atom inspection first: "next atom" must not be read as a view rotation.
  if (/^(?:what|which)\s+(?:atom\s+is\s+|is\s+)(?:the\s+)?selected(?:\s+atom)?$/.test(s) || /^(?:describe|read|speak|name)\s+(?:the\s+)?selected\s+atom$/.test(s) || /^selected\s+atom$/.test(s)) {
    return molecule("selected-atom");
  }
  if (/^(?:next|following)\s+(?:molecule\s+)?atom$/.test(s) || /^(?:show|inspect|describe|go\s+to|move\s+to)\s+(?:the\s+)?(?:next|following)\s+(?:molecule\s+)?atom$/.test(s)) {
    return molecule("next-atom");
  }
  if (/^(?:previous|last)\s+(?:molecule\s+)?atom$/.test(s) || /^(?:show|inspect|describe|go\s+to|move\s+to)\s+(?:the\s+)?(?:previous|last)\s+(?:molecule\s+)?atom$/.test(s)) {
    return molecule("previous-atom");
  }

  // Reset the view (not the document).
  if (/^(?:reset|restore|recenter|centre|center)(?:\s+the)?\s+(?:molecule(?:\s+view)?|3d(?:\s+(?:view|molecule|model))?|view|orientation|model)?$/.test(s)) {
    return molecule("reset");
  }

  // Zoom.
  if (/^(?:zoom|magnify)\s+(?:the\s+)?(?:molecule\s+|model\s+|view\s+)?in$/.test(s) || /^make\s+(?:the\s+)?(?:molecule|model)\s+(?:bigger|larger)$/.test(s)) {
    return molecule("zoom-in");
  }
  if (/^(?:zoom|shrink)\s+(?:the\s+)?(?:molecule\s+|model\s+|view\s+)?out$/.test(s) || /^make\s+(?:the\s+)?(?:molecule|model)\s+(?:smaller|tinier)$/.test(s)) {
    return molecule("zoom-out");
  }

  // Rotation, with an optional direction; a bare "rotate molecule" turns
  // right by the viewer's spoken step.
  const rotateRe = /^(?:rotate|turn|spin|tilt)(?:\s+(?:the\s+)?(?:molecule|model|3d\s+molecule|it))?(?:\s+(left|right|up|down))?$/;
  const rotateDirRe = /^(?:rotate|turn|spin|tilt)\s+(left|right|up|down)(?:\s+(?:the\s+)?(?:molecule|model|view))?$/;
  const rotateMatch = rotateDirRe.exec(s) ?? rotateRe.exec(s);
  if (rotateMatch && /^(?:rotate|turn|spin|tilt)\b/.test(s)) {
    const direction = (rotateMatch[1] as "left" | "right" | "up" | "down" | undefined) ?? "right";
    return molecule("rotate", { direction });
  }

  // A named species for the viewer, or a description of the current one.
  for (const { formula, pattern } of MOLECULE_FORMULA_WORDS) {
    const describeRe = new RegExp(`^(?:describe|explain|tell me about)(?:\\s+me)?\\s+(?:the\\s+|a\\s+)?(?:3d\\s+)?${pattern}(?:\\s+(?:in\\s+)?3d|\\s+model)?$`);
    if (describeRe.test(s)) return molecule("describe", { formula });
    const showRe = new RegExp(`^(?:show|display|load|open|select|look at)(?:\\s+me)?\\s+(?:the\\s+|a\\s+)?(?:3d\\s+)?${pattern}(?:\\s+(?:in\\s+)?3d|\\s+model)?$`);
    if (showRe.test(s)) return molecule("show", { formula });
  }
  if (/^(?:describe|explain|tell me about|read|say)(?:\s+me)?\s+(?:the\s+)?(?:current\s+)?(?:3d\s+)?(?:molecule|model)$/.test(s) || /^what\s+(?:molecule|model)(?:\s+is\s+(?:shown|displayed|selected))?$/.test(s)) {
    return molecule("describe");
  }
  // Bare species nouns that subject switching does not claim.
  if (/^(?:hydrogen|oxygen)(?:\s+(?:gas|molecule))?$/.test(s)) {
    return molecule("show", { formula: s.startsWith("hydrogen") ? "H2" : "O2" });
  }
  if (/^(?:h2|o2|h2o)$/.test(s)) {
    return molecule("show", { formula: s.toUpperCase() as MoleculeFormulaWord });
  }

  return null;
}

function parsePlotExpression(raw: string): VoiceParse | null {
  const cleaned = cleanedForExpression(raw);
  const m =
    /^(?:please\s+)?(?:plot|graph|draw)\s+(?:me\s+)?(?:a\s+|the\s+)?(?:graph\s+of\s+|equation\s+|function\s+|quadratic\s+|curve\s+)?(.+)$/i.exec(
      cleaned,
    );
  if (!m) return null;
  const rest = m[1].trim();
  if (!rest) return null;
  const draft = dictate(rest);
  if (draft) {
    return {
      status: "command",
      command: { kind: "plot", expression: draft },
      label: commandLabel({ kind: "plot", expression: draft }),
    };
  }
  return {
    status: "unknown",
    message:
      "I can plot a quadratic in x. Try “plot x squared minus four” or “plot 2 x squared minus eight equals zero”. Nothing changed.",
  };
}

/**
 * Turn one utterance or typed field value into a command, a dictation, or a
 * safe clarifying preview. Exact command shapes are deliberately whole-string
 * anchored so a dictated equation containing "is" or "four" is never captured.
 */
export function parseVoiceInput(raw: string): VoiceParse {
  const original = raw.trim();
  if (!original) {
    return {
      status: "unknown",
      message: "Type or say a command, or a quadratic such as x² − 4 = 0.",
    };
  }

  const s = plainWords(original);
  if (!s) {
    return {
      status: "unknown",
      message: "I did not catch that. Try “read equation”, “switch to chemistry”, or “plot x squared minus four”.",
    };
  }

  // Pass 320: a show/describe phrase naming a species selects that molecule
  // ("show a water molecule" -> H2O viewer), instead of the generic subject
  // switch that unhid Chemistry but left "No molecule selected". Bare/generic
  // phrases ("water molecule", "make a water molecule", "draw ...") do not
  // match parseMolecule and still route to the subject below.
  const moleculePreview = parseMolecule(s);
  const previewCmd = (moleculePreview && moleculePreview.status === "command" ? moleculePreview.command : {}) as { kind?: string; action?: string; formula?: string };
  if (moleculePreview && previewCmd.kind === "molecule" && previewCmd.formula && (previewCmd.action === "show" || previewCmd.action === "describe")) {
    return moleculePreview;
  }
  // Subject switching first: it is the only command that changes vocabularies.
  const subject = parseSubject(s);
  if (subject) {
    return {
      status: "command",
      command: { kind: "subject", subject },
      label: commandLabel({ kind: "subject", subject }),
    };
  }
  if (/^(?:switch|change|go|move)(?: to)?(?: a)? subject$/.test(s)) {
    return {
      status: "clarify",
      preview: "Which subject: math, chemistry, or physics? Nothing changed.",
    };
  }

  // Molecule viewer control (pass 317): "show hydrogen", "rotate molecule",
  // "next atom" and friends. Subject switching above keeps first claim on
  // generic phrases such as "water molecule", so existing routing is intact.
  const moleculeCommand = moleculePreview;
  if (moleculeCommand) return moleculeCommand;

  // Plotting without an expression describes the existing graph. Expression
  // forms ("plot x squared minus four") are tried after exact graph phrases.
  const graphSummary =
    /^(?:plot|graph|curve|shape)(?:\s+(?:it|this|that|the\s+(?:equation|quadratic|function|curve|graph)))?$/.exec(
      s,
    );
  const graphPhrase =
    /^(?:show|draw|describe|summarize|summarise|speak|read|tell\s+me(?:\s+about)?)(?:\s+me)?\s+(?:the\s+|a\s+)?(?:graph|plot|curve|shape)(?:\s+(?:summary|shape))?$/.exec(
      s,
    );
  if (graphSummary || graphPhrase) {
    return {
      status: "command",
      command: { kind: "plot" },
      label: commandLabel({ kind: "plot" }),
    };
  }
  if (/^(?:what\s+does\s+the\s+(?:graph|plot|curve)\s+look\s+like|what\s+is\s+the\s+shape|graph\s+shape|plot\s+shape)$/.test(s)) {
    return {
      status: "command",
      command: { kind: "plot" },
      label: commandLabel({ kind: "plot" }),
    };
  }
  const plotted = parsePlotExpression(original);
  if (plotted) return plotted;

  // Read: whole equation vs selected part.
  if (
    /^(?:read|speak|say)(?:\s+me)?\s+(?:the\s+)?(?:it\s+all|all\s+of\s+it|whole\s+thing|entire\s+thing|thing)(?:\s+(?:out\s+loud|aloud))?$/.test(s) ||
    /^(?:read|speak|say)(?:\s+me)?\s+(?:the\s+)?(?:whole\s+|entire\s+|full\s+|all\s+)?(?:equation|document|expression|formula|everything|all)(?:\s+out)?(?:\s+loud)?$/.test(
      s,
    )
  ) {
    return {
      status: "command",
      command: { kind: "read", scope: "equation" },
      label: commandLabel({ kind: "read", scope: "equation" }),
    };
  }
  if (
    /^(?:read|speak|say)(?:\s+me)?\s+(?:just\s+)?(?:the\s+)?(?:selected\s+part|selected|selection|this\s+part|that\s+part|the\s+part|current\s+part|focused\s+part|the\s+focused\s+part|this\s+term|the\s+term|this\s+node|the\s+node|current\s+node|the\s+current\s+node|focused\s+node|the\s+focused\s+node|focused\s+element|this\s+element|the\s+element|the\s+current\s+element|this|that|it)(?:\s+(?:out\s+loud|aloud))?$/.test(
      s,
    )
  ) {
    return {
      status: "command",
      command: { kind: "read", scope: "part" },
      label: commandLabel({ kind: "read", scope: "part" }),
    };
  }
  if (/^(?:read|speak|say)(?:\s+me)?(?:\s+(?:out\s+loud|aloud))?$/.test(s)) {
    const command: VoiceCommand = { kind: "read", scope: "equation" };
    return {
      status: "confirm",
      command,
      label: commandLabel(command),
      preview:
        "Did you mean read the whole equation? Press Enter to confirm, or type “read selected part”.",
    };
  }

  // Explain: graph shape or the selected node's place and contents.
  if (
    /^explain(?:\s+to\s+me)?\s+(?:the\s+|this\s+|that\s+)?(?:graph|plot|curve|shape)$/.test(s) ||
    /^why(?:\s+(?:is\s+that|so))?$/.test(s) ||
    /^(?:why\s+does\s+(?:the|this|that)\s+(?:graph|plot|curve|shape)\s+look\s+like\s+that|why\s+does\s+it\s+look\s+like\s+that|what\s+does\s+(?:the|this|that)\s+(?:graph|plot|curve)\s+show|explain(?:\s+to\s+me)?\s+why(?:\s+to\s+me)?|how\s+come)$/.test(
      s,
    )
  ) {
    return {
      status: "command",
      command: { kind: "explain", scope: "graph" },
      label: commandLabel({ kind: "explain", scope: "graph" }),
    };
  }
  if (
    /^explain(?:\s+to\s+me)?\s+(?:the\s+|this\s+|that\s+|my\s+)?(?:selected\s+part|selected|selection|part|term|node|fraction|numerator|denominator|this|that|it)$/.test(
      s,
    ) ||
    /^(?:what\s+is\s+around|what\s+is\s+this\s+part)$/.test(s)
  ) {
    return {
      status: "command",
      command: { kind: "explain", scope: "part" },
      label: commandLabel({ kind: "explain", scope: "part" }),
    };
  }
  if (/^explain$/.test(s)) {
    const command: VoiceCommand = { kind: "explain", scope: "part" };
    return {
      status: "confirm",
      command,
      label: commandLabel(command),
      preview:
        "Did you mean explain the selected part? Press Enter to confirm, or type “explain the graph”.",
    };
  }

  if (
    /^(?:repeat|repeat\s+(?:that|it|the\s+last\s+(?:announcement|sentence|line|thing)|the\s+(?:announcement|sentence|line))|say\s+(?:that|it)?\s*again|say\s+again|read\s+(?:that|it)\s+again|come\s+again|again|what\s+did\s+you\s+say(?:\s+again)?|pardon(?:\s+me)?)$/.test(
      s,
    )
  ) {
    return {
      status: "command",
      command: { kind: "repeat" },
      label: commandLabel({ kind: "repeat" }),
    };
  }

  if (
    /^stop(?:\s+(?:audio|playback|speaking|talking|reading|speech|the\s+audio|the\s+playback|the\s+sound|the\s+sweep|the\s+speech|the\s+voice|it|that|now))?$/.test(
      s,
    ) ||
    /^(?:quiet|silence|be\s+quiet|hush|shut\s+up|pause|pause\s+(?:audio|speech|playback|sound|voice|speaking|reading|talking|the\s+audio|the\s+speech|the\s+playback|the\s+sound|the\s+voice)|cancel|cancel\s+(?:that|this|it))$/.test(s)
  ) {
    return {
      status: "command",
      command: { kind: "stop" },
      label: commandLabel({ kind: "stop" }),
    };
  }

  if (
    /^(?:help|help\s+me|show\s+help|open\s+help|what\s+can\s+i\s+(?:say|do)(?:\s+here)?|what\s+commands(?:\s+are\s+there)?|commands|list\s+(?:the\s+)?commands|show\s+(?:me\s+)?(?:the\s+)?commands?|voice\s+help|how\s+do\s+i\s+use\s+this(?:\s+app)?)$/.test(
      s,
    )
  ) {
    return {
      status: "command",
      command: { kind: "help" },
      label: commandLabel({ kind: "help" }),
    };
  }

  if (
    /^(?:(?:oops|sorry|wait|no)\s+)?undo(?:\s+(?:that|this|it|the\s+last\s+(?:edit|change|action|thing|one)|last\s+edit|last\s+change|my\s+last\s+edit))?$/.test(
      s,
    ) ||
    /^(?:take\s+(?:that|it)\s+back|revert(?:\s+that|\s+this)?)$/.test(s)
  ) {
    return {
      status: "command",
      command: { kind: "undo" },
      label: commandLabel({ kind: "undo" }),
    };
  }

  // Pass 489: the learner can dismiss or step the provisional visual by voice.
  if (/^(?:clear|clear\s+(?:the\s+)?(?:visual|screen|stage|picture|diagram)|hide\s+(?:the\s+)?(?:visual|picture|diagram)|erase(?:\s+it)?)$/.test(s)) {
    return { status: "command", command: { kind: "clear" }, label: commandLabel({ kind: "clear" }) };
  }
  if (/^(?:next|next\s+(?:visual|picture|diagram)|show\s+(?:me\s+)?(?:the\s+)?next\s+(?:visual|picture|diagram))$/.test(s)) {
    return { status: "command", command: { kind: "next" }, label: commandLabel({ kind: "next" }) };
  }
  if (/^(?:got\s+it|gotcha|i\s+got\s+it|ok(?:ay)?\s+got\s+it|understood)$/.test(s)) {
    return { status: "command", command: { kind: "got-it" }, label: commandLabel({ kind: "got-it" }) };
  }

  if (
    /^(?:tools|toolbox|tool\s+panel|open\s+tools|show\s+tools|toggle\s+tools|expand\s+tools|collapse\s+tools|close\s+tools)$/.test(
      s,
    )
  ) {
    return {
      status: "command",
      command: { kind: "tools" },
      label: commandLabel({ kind: "tools" }),
    };
  }

  // Pass 319: the disconnected voice status notice is plain text inside
  // collapsed Tools, so a learner who cannot see Settings had no route to
  // it. Whole-string query only: it opens Settings and reads that same
  // notice aloud; it never enables a field or stores anything.
  // Natural status questions ("is my voice model connected?", "tell me
  // about the voice model") map to the same whole-string query.
  if (
    /^(?:(?:(?:the|my|a)\s+)?voice\s+model(?:\s+(?:status|connected|configured|settings))?|voice\s+status|status\s+of\s+(?:(?:the|my)\s+)?voice\s+model|is\s+(?:(?:the|my|a)\s+)?voice\s+model\s+(?:connected|configured)|are\s+you\s+connected\s+to\s+(?:(?:a|the)\s+)?voice\s+model|is\s+there\s+(?:(?:a|the|any)\s+)?voice\s+model\s+(?:connected|configured)|(?:what\s+is|what's|whats)\s+(?:(?:the|my)\s+)?voice\s+model\s+status|(?:check|show|tell)(?:\s+me)?(?:\s+about)?\s+(?:(?:the|my|a)\s+)?voice\s+model(?:\s+(?:status|settings))?|(?:check|tell\s+me)\s+if\s+(?:(?:the|my)\s+)?voice\s+model\s+is\s+(?:connected|configured)|(?:open|connect)\s+(?:(?:the|a)\s+)?voice\s+model(?:\s+settings)?)$/.test(
      s,
    )
  ) {
    return {
      status: "command",
      command: { kind: "voice-status" },
      label: commandLabel({ kind: "voice-status" }),
    };
  }

  // Pass 347: a live Chromium probe (1280x800, 390x844, 320x700) found
  // 23 further natural ways of asking for this same notice still fell
  // through to "I did not catch ..." in the voice-note, even though the
  // disabled Settings > Voice model fields, the scroll-into-view and the
  // exact unconnected announcement already worked end to end. These
  // whole-string forms map to the identical voice-status command: they
  // reveal Settings and read the not-connected notice; they never enable
  // a field, store a key or call a network.
  if (
    /^(?:(?:(?:the|my|a)\s+)?voice\s+(?:settings|setup|api\s+key)|(?:(?:the|my|a)\s+)?voice\s+model\s+(?:setup|configuration|api\s+key|not\s+connected)|(?:configure|enable|setup|set\s+up|connect\s+to)\s+(?:(?:the|a|my)\s+)?voice\s+model|(?:open|show|check)(?:\s+me)?\s+(?:(?:the|my)\s+)?voice\s+settings|(?:what\s+is|what's|whats)\s+(?:(?:the|my|a)\s+)?voice\s+model|is\s+(?:(?:the|my|a)\s+)?voice(?:\s+model\s+(?:connected|configured|on)|\s+(?:connected|configured))|how\s+do\s+i\s+(?:configure|set\s+up|setup|enable)\s+(?:(?:the|a|my)\s+)?voice\s+model|where\s+(?:are|is)\s+(?:(?:the|my)\s+)?voice\s+(?:settings|model\s+settings))$/.test(
      s,
    )
  ) {
    return {
      status: "command",
      command: { kind: "voice-status" },
      label: commandLabel({ kind: "voice-status" }),
    };
  }

  // Pass 339: pace is already adjustable in Settings, but the shared
  // typed/spoken field could not reach it (live probe: every pace phrasing
  // fell through to "did not catch" at 1280x800, 390x844 and 320x700). These
  // whole-string forms reuse the existing speed setting/slider step; they do
  // not compress sentences or change wording. plainWords turns "1.5" into
  // "1 5", so absolute values also accept that spaced fractional digit.
  const paceAbsolute =
    /^(?:(?:set|change)(?: the)? (?:speech )?speed (?:to|at)|speak (?:at|with)|speech speed(?: (?:to|at))?|speed (?:to|at)) (\d+)(?: (\d+))?(?: times)?$/.exec(s);
  if (paceAbsolute) {
    const value = paceAbsolute[2] ? Number(`${paceAbsolute[1]}.${paceAbsolute[2]}`) : Number(paceAbsolute[1]);
    const command: VoiceCommand = { kind: "speech-speed", mode: "set", value };
    return { status: "command", command, label: commandLabel(command) };
  }
  if (
    /^(?:faster|speed up|increase (?:the )?(?:speech )?speed|(?:make|let|speak|talk|read|say|go)(?: it| this| that| the speech| the voice)? (?:a (?:little|bit) |much )?faster)$/.test(s)
  ) {
    const command: VoiceCommand = { kind: "speech-speed", mode: "faster" };
    return { status: "command", command, label: commandLabel(command) };
  }
  if (
    /^(?:slower|slow down|slow (?:it|this|that|the speech|the voice)(?: down)?|decrease (?:the )?(?:speech )?speed|(?:make|let|speak|talk|read|say|go)(?: it| this| that| the speech| the voice)? (?:a (?:little|bit) |much )?slower)$/.test(s)
  ) {
    const command: VoiceCommand = { kind: "speech-speed", mode: "slower" };
    return { status: "command", command, label: commandLabel(command) };
  }
  if (
    /^(?:normal speed|reset (?:the )?(?:speech )?speed|(?:set|change)(?: the)? (?:speech )?speed to normal|back to normal(?: speed)?)$/.test(s)
  ) {
    const command: VoiceCommand = { kind: "speech-speed", mode: "normal" };
    return { status: "command", command, label: commandLabel(command) };
  }
  if (/^(?:speech speed|current speech speed|what is (?:the )?speech speed)$/.test(s)) {
    const command: VoiceCommand = { kind: "speech-speed", mode: "query" };
    return { status: "command", command, label: commandLabel(command) };
  }

  // Pass 342: spoken physics from the main voice field. This parses the
  // ORIGINAL text, not `s`: plainWords replaces "." with a space ("2.5 kg"
  // becomes "2 5 kg"), which would corrupt decimals, while the spoken-physics
  // tokeniser protects them. It sits after every exact command above and
  // before dictation below, and claims only utterances the physics parser
  // recognises (a mass/force/time quantity or a how-far cue), so dictated
  // equations are never captured. main.ts re-validates before any edit.
  const physicsRequest = parseSpokenPhysicsUtterance(original);
  if (physicsRequest) {
    const command: VoiceCommand = { kind: "physics", text: original, request: physicsRequest };
    return { status: "command", command, label: commandLabel(command) };
  }

  // Not a command: fall through to the existing strict whole-quadratic parser.
  // A spoken equation is previewed, never applied without confirmation.
  const draft = dictate(original);
  if (draft) {
    return { status: "dictate", tree: draft.tree, display: draft.display };
  }
  return {
    status: "unknown",
    message:
      "I did not catch a command or a quadratic. Try “read equation”, “switch to chemistry”, “show hydrogen”, “rotate molecule”, “voice model status”, or “plot x squared minus four”. Nothing changed.",
  };
}
