import { dictate } from "./dictation";
import type { StaveTree } from "../core/types";

/**
 * Shared typed/spoken intent layer for the one voice field.
 *
 * Typed Enter and a final speech transcript both go through `parseVoiceInput`,
 * so a command cannot work in one channel and silently fail in the other. The
 * parser is pure: it never mutates the document, and anything uncertain comes
 * back as a preview/clarifying question rather than as an executed action.
 */
export type VoiceSubject = "math" | "chem" | "phys";

export type VoiceCommand =
  | { kind: "subject"; subject: VoiceSubject }
  | { kind: "plot"; expression?: { tree: StaveTree; display: string } }
  | { kind: "read"; scope: "equation" | "part" }
  | { kind: "explain"; scope: "graph" | "part" }
  | { kind: "repeat" }
  | { kind: "stop" }
  | { kind: "help" }
  | { kind: "undo" };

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
    case "repeat":
      return "Repeat the last announcement";
    case "stop":
      return "Stop audio";
    case "help":
      return "Open help";
    case "undo":
      return "Undo the last edit";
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
    /^(?:back\s+to\s+|return\s+to\s+|go\s+back\s+to\s+|switch\s+(?:back\s+)?to\s+|switch\s+(?:the\s+)?subject\s+to\s+|change\s+(?:back\s+)?to\s+|change\s+(?:the\s+)?subject\s+to\s+|go\s+to\s+|move\s+to\s+|take\s+me\s+(?:back\s+)?to\s+|load\s+|open\s+|show\s+(?:me\s+)?|start\s+|use\s+|give\s+me\s+)(?:the\s+|a\s+)?(.+)$/.exec(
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
  return subjectOf(bare);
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

  // Plotting without an expression describes the existing graph. Expression
  // forms ("plot x squared minus four") are tried after exact graph phrases.
  const graphSummary =
    /^(?:plot|graph|curve|shape)(?:\s+(?:it|this|that|the\s+(?:equation|quadratic|function|curve|graph)))?$/.exec(
      s,
    );
  const graphPhrase =
    /^(?:show|draw|describe|summarize|summarise|speak|read|tell\s+me\s+about)(?:\s+me)?\s+(?:the\s+|a\s+)?(?:graph|plot|curve|shape)(?:\s+(?:summary|shape))?$/.exec(
      s,
    );
  if (graphSummary || graphPhrase) {
    return {
      status: "command",
      command: { kind: "plot" },
      label: commandLabel({ kind: "plot" }),
    };
  }
  if (/^(?:what\s+does\s+the\s+(?:graph|plot|curve)\s+look\s+like|graph\s+shape|plot\s+shape)$/.test(s)) {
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
    /^(?:read|speak|say)(?:\s+me)?\s+(?:just\s+)?(?:the\s+)?(?:selected\s+part|selected|selection|this\s+part|that\s+part|the\s+part|current\s+part|focused\s+part|the\s+focused\s+part|this\s+term|the\s+term|this\s+node|the\s+node|this|that|it)$/.test(
      s,
    )
  ) {
    return {
      status: "command",
      command: { kind: "read", scope: "part" },
      label: commandLabel({ kind: "read", scope: "part" }),
    };
  }
  if (/^(?:read|speak|say)(?:\s+me)?$/.test(s)) {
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
    /^(?:why\s+does\s+the\s+(?:graph|plot|curve)\s+look\s+like\s+that|what\s+does\s+the\s+(?:graph|plot|curve)\s+show)$/.test(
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
    /^(?:repeat|repeat\s+(?:that|it|the\s+last\s+(?:announcement|sentence|line))|say\s+(?:that|it)\s+again|read\s+(?:that|it)\s+again|come\s+again|again|what\s+did\s+you\s+say)$/.test(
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
    /^stop(?:\s+(?:audio|playback|speaking|talking|reading|the\s+audio|the\s+playback|the\s+sound|the\s+sweep|the\s+speech|it|that|now))?$/.test(
      s,
    ) ||
    /^(?:quiet|silence|be\s+quiet|hush)$/.test(s)
  ) {
    return {
      status: "command",
      command: { kind: "stop" },
      label: commandLabel({ kind: "stop" }),
    };
  }

  if (
    /^(?:help|help\s+me|show\s+help|open\s+help|what\s+can\s+i\s+(?:say|do)|what\s+commands(?:\s+are\s+there)?|commands|list\s+commands|how\s+do\s+i\s+use\s+this)$/.test(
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
    /^undo(?:\s+(?:that|this|it|the\s+last\s+(?:edit|change|action)|last\s+edit|last\s+change|my\s+last\s+edit))?$/.test(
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

  // Not a command: fall through to the existing strict whole-quadratic parser.
  // A spoken equation is previewed, never applied without confirmation.
  const draft = dictate(original);
  if (draft) {
    return { status: "dictate", tree: draft.tree, display: draft.display };
  }
  return {
    status: "unknown",
    message:
      "I did not catch a command or a quadratic. Try “read equation”, “switch to chemistry”, or “plot x squared minus four”. Nothing changed.",
  };
}
