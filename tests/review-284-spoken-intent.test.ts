import { describe, expect, test } from "vitest";
import {
  canExecutePreviewed,
  commandLabel,
  parseVoiceInput,
  type VoiceCommand,
  type VoicePreview,
} from "../src/ui/commands";

function commandOf(text: string): VoiceCommand {
  const parsed = parseVoiceInput(text);
  expect(parsed.status, `${text} -> ${JSON.stringify(parsed)}`).toBe("command");
  return parsed.status === "command" ? parsed.command : ({ kind: "stop" } as VoiceCommand);
}

/**
 * Pass 284: pass 283 shipped the shared parser, but a probe of 80 natural
 * transcripts showed common spoken wording dead-ending as "unknown":
 * "read aloud", "read the whole thing", "explain why", "say again", "pause",
 * "cancel", "show commands", "oops undo that", "tell me the shape",
 * "make a water molecule". Each is now routed to the existing action it names,
 * and anything genuinely ambiguous still previews instead of executing.
 */
describe("pass 284 spoken intent: natural transcripts reach existing actions", () => {
  test.each([
    ["read the whole thing", { kind: "read", scope: "equation" }],
    ["read it all out loud", { kind: "read", scope: "equation" }],
    ["read everything out loud please", { kind: "read", scope: "equation" }],
    ["read the current node", { kind: "read", scope: "part" }],
    ["read this out loud", { kind: "read", scope: "part" }],
    ["read the focused element", { kind: "read", scope: "part" }],
  ])(("read phrasing: %s"), (text, expected) => {
    expect(commandOf(text)).toEqual(expected);
  });

  test.each([
    ["explain why", { kind: "explain", scope: "graph" }],
    ["explain why to me", { kind: "explain", scope: "graph" }],
    ["how come", { kind: "explain", scope: "graph" }],
    ["why does it look like that", { kind: "explain", scope: "graph" }],
    ["what does this graph show", { kind: "explain", scope: "graph" }],
  ])("explanation phrasing: %s", (text, expected) => {
    expect(commandOf(text)).toEqual(expected);
  });

  test.each([
    ["say again", { kind: "repeat" }],
    ["what did you say again", { kind: "repeat" }],
    ["pardon", { kind: "repeat" }],
    ["repeat the announcement", { kind: "repeat" }],
    ["pause", { kind: "stop" }],
    ["pause the audio", { kind: "stop" }],
    ["pause the speech please", { kind: "stop" }],
    ["cancel", { kind: "stop" }],
    ["cancel that", { kind: "stop" }],
    ["stop speech", { kind: "stop" }],
    ["shut up", { kind: "stop" }],
    ["show commands", { kind: "help" }],
    ["list the commands", { kind: "help" }],
    ["voice help", { kind: "help" }],
    ["oops undo that", { kind: "undo" }],
    ["wait undo the last thing", { kind: "undo" }],
  ])("control phrasing: %s", (text, expected) => {
    expect(commandOf(text)).toEqual(expected);
  });

  test.each([
    ["tell me the shape", { kind: "plot" }],
    ["what is the shape", { kind: "plot" }],
  ])("graph summary phrasing: %s", (text, expected) => {
    expect(commandOf(text)).toEqual(expected);
  });

  test.each([
    ["water molecule", "chem"],
    ["make a water molecule", "chem"],
    ["draw a water molecule", "chem"],
    ["create the chemistry example", "chem"],
    ["build the mechanics example", "phys"],
    ["get me a quadratic", "math"],
  ])("subject phrasing: %s", (text, subject) => {
    expect(commandOf(text)).toEqual({ kind: "subject", subject });
  });

  test("the new subject verbs never swallow a plot or a dictation", () => {
    const plot = commandOf("draw x squared plus one") as {
      kind: string;
      expression?: { display: string };
    };
    expect(plot.kind).toBe("plot");
    expect(plot.expression?.display).toBe("x² + 1 = 0");

    const equation = parseVoiceInput("x squared minus four equals zero");
    expect(equation.status).toBe("dictate");
    if (equation.status === "dictate") expect(equation.display).toBe("x² − 4 = 0");

    // A wake word, politeness and punctuation still leave a clean command.
    expect(commandOf("Hey STAVE, say again.")).toEqual({ kind: "repeat" });
    expect(commandOf("Okay STAVE, pause the audio please.")).toEqual({ kind: "stop" });
  });
});

describe("pass 284 spoken intent: uncertain wording still previews, errors still refuse", () => {
  test("bare read-like wording asks before speaking", () => {
    for (const text of ["read aloud", "read out loud", "read", "speak"]) {
      const parsed = parseVoiceInput(text);
      expect(parsed.status, text).toBe("confirm");
      if (parsed.status === "confirm") {
        expect(parsed.command).toEqual({ kind: "read", scope: "equation" });
        expect(parsed.preview).toMatch(/whole equation/i);
        expect(commandLabel(parsed.command)).toBe("Read the whole equation");
      }
    }
  });

  test("an unpreviewed or changed read-aloud interpretation cannot run", () => {
    const parsed = parseVoiceInput("read aloud");
    expect(parsed.status).toBe("confirm");
    // Nothing shown yet.
    expect(canExecutePreviewed(parsed, "read aloud", null)).toBe(false);
    const preview: VoicePreview = {
      text: "read aloud",
      command: { kind: "read", scope: "equation" },
    };
    expect(canExecutePreviewed(parsed, "read aloud", preview)).toBe(true);
    // The learner edited the field after the preview: ask again.
    expect(canExecutePreviewed(parsed, "read aloud now", preview)).toBe(false);
    // A different uncertain command cannot reuse this preview.
    const explain = parseVoiceInput("explain");
    expect(canExecutePreviewed(explain, explain.status === "confirm" ? "explain" : "", preview)).toBe(
      false,
    );
  });

  test("unrelated or unsupported speech stays a safe unknown with guidance", () => {
    for (const bad of [
      "",
      "   ",
      "?",
      "plot hello",
      "switch to biology",
      "explain quantum",
      "read the book",
      "undo everything",
      "never mind",
      "give me a hint",
      "quiz me",
      "make it better",
      "cancel x squared minus four",
      "stop x squared minus four equals zero",
    ]) {
      const parsed = parseVoiceInput(bad);
      expect(parsed.status, `${bad} -> ${JSON.stringify(parsed)}`).toBe("unknown");
      if (parsed.status === "unknown") {
        expect(parsed.message.length).toBeGreaterThan(10);
        expect(parsed.message).toMatch(/Try|Type or say a command|Nothing changed/);
      }
    }
  });

  test("plot errors name the quadratic shapes the app can actually plot", () => {
    const plot = parseVoiceInput("plot a triangle");
    expect(plot.status).toBe("unknown");
    if (plot.status === "unknown") expect(plot.message).toMatch(/quadratic in x/i);

    const good = parseVoiceInput("plot 2 x squared minus eight equals zero");
    expect(good.status).toBe("command");
    if (good.status === "command" && good.command.kind === "plot") {
      expect(good.command.expression?.display).toBe("2x² − 8 = 0");
    }
  });
});
