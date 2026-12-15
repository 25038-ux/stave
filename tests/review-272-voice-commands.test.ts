import { describe, expect, test } from "vitest";
import {
  canExecutePreviewed,
  commandLabel,
  parseVoiceInput,
  type VoiceParse,
  type VoicePreview,
} from "../src/ui/commands";

function commandOf(text: string) {
  const parsed = parseVoiceInput(text);
  expect(parsed.status, `${text} -> ${JSON.stringify(parsed)}`).toBe("command");
  return parsed.status === "command" ? parsed.command : null;
}

describe("pass 272 spoken intent coverage and preview gate", () => {
  test.each([
    ["change the subject to physics", "phys"],
    ["switch the subject to chemistry", "chem"],
    ["change subject to math", "math"],
    ["STAVE, switch the subject to physics please", "phys"],
    ["back to chemistry", "chem"],
  ])("natural subject-switch transcript: %s", (text, subject) => {
    expect(commandOf(text)).toEqual({ kind: "subject", subject });
  });

  test.each(["why", "why?", "why so", "Why is that?", "why does the graph look like that"])(
    "golden-path why asks the graph explanation: %s",
    (text) => {
      expect(commandOf(text)).toEqual({ kind: "explain", scope: "graph" });
    },
  );

  test.each([
    ["stop the speech", { kind: "stop" }],
    ["silence", { kind: "stop" }],
    ["what commands are there", { kind: "help" }],
    ["what did you say", { kind: "repeat" }],
    ["revert that", { kind: "undo" }],
    ["explain the shape", { kind: "explain", scope: "graph" }],
    ["read everything out loud", { kind: "read", scope: "equation" }],
  ])("varied transcript: %s", (text, expected) => {
    expect(commandOf(text)).toEqual(expected);
  });

  test("bare read/explain previews carry an accurate confirm instruction", () => {
    for (const text of ["read", "explain"]) {
      const parsed = parseVoiceInput(text);
      expect(parsed.status).toBe("confirm");
      if (parsed.status === "confirm") {
        expect(parsed.preview).toContain("Press Enter to confirm");
        expect(parsed.preview).not.toContain("again");
      }
    }
  });

  test("an unprompted, changed or mismatched interpretation cannot run", () => {
    const parsed = parseVoiceInput("read");
    expect(parsed.status).toBe("confirm");
    const preview: VoicePreview = {
      text: "read",
      command: { kind: "read", scope: "equation" },
    };
    expect(canExecutePreviewed(parsed, "read", preview)).toBe(true);
    expect(canExecutePreviewed(parsed, "read", null)).toBe(false);
    expect(canExecutePreviewed(parsed, "read ", preview)).toBe(false);
    expect(canExecutePreviewed(parsed, "explain", preview)).toBe(false);

    const otherPreview: VoicePreview = {
      text: "explain",
      command: { kind: "explain", scope: "part" },
    };
    expect(canExecutePreviewed(parseVoiceInput("explain"), "explain", otherPreview)).toBe(true);
    // A preview for one interpretation does not authorise the other.
    expect(canExecutePreviewed(parseVoiceInput("read"), "explain", otherPreview)).toBe(false);
  });

  test.each(["", "   ", "plot hello", "x plus two", "make it better", "why not"])(
    "error path stays non-mutating and explains recovery: %s",
    (text) => {
      const parsed: VoiceParse = parseVoiceInput(text);
      expect(parsed.status).toBe("unknown");
      if (parsed.status === "unknown") {
        expect(parsed.message.length).toBeGreaterThan(12);
        expect(parsed.message).toMatch(/Nothing changed|Try|command|quadratic/i);
      }
    },
  );

  test("all dispatcher labels route to learner-facing actions", () => {
    expect(commandLabel({ kind: "subject", subject: "phys" })).toBe("Switch to physics");
    expect(commandLabel({ kind: "explain", scope: "graph" })).toBe("Explain the graph");
    expect(commandLabel({ kind: "undo" })).toBe("Undo the last edit");
  });
});
