import { describe, expect, test } from "vitest";
import { commandLabel, parseVoiceInput, type VoiceParse } from "../src/ui/commands";

function parse(text: string): VoiceParse {
  return parseVoiceInput(text);
}

function commandOf(text: string) {
  const result = parse(text);
  expect(result.status, `${text} -> ${JSON.stringify(result)}`).toBe("command");
  return result.status === "command" ? result.command : null;
}

describe("pass 266 shared typed/spoken command dispatcher", () => {
  test.each([
    ["switch to chemistry", "chem"],
    ["Chemistry please", "chem"],
    ["open the chemistry example", "chem"],
    ["go back to math", "math"],
    ["show me the algebra demo", "math"],
    ["switch to physics", "phys"],
    ["load the mechanics example", "phys"],
    ["hey STAVE, change to physics", "phys"],
  ])("subject switch: %s", (text, subject) => {
    expect(commandOf(text)).toEqual({ kind: "subject", subject });
  });

  test.each([
    ["plot", undefined],
    ["graph it", undefined],
    ["show the graph", undefined],
    ["what does the graph look like", undefined],
    ["plot x squared minus four", "x² − 4 = 0"],
    ["graph 2x squared minus eight equals zero", "2x² − 8 = 0"],
    ["draw negative x squared plus nine", "− x² + 9 = 0"],
  ])("plot command: %s", (text, display) => {
    const command = commandOf(text) as { kind: string; expression?: { display: string } };
    expect(command.kind).toBe("plot");
    expect(command.expression?.display).toBe(display);
  });

  test.each([
    ["read the whole equation", "equation"],
    ["read equation out loud", "equation"],
    ["speak everything", "equation"],
    ["read selected part", "part"],
    ["read just this part", "part"],
    ["say the current part", "part"],
    ["read this", "part"],
  ])("read command: %s", (text, scope) => {
    expect(commandOf(text)).toEqual({ kind: "read", scope });
  });

  test.each([
    ["explain the graph", "graph"],
    ["why does the curve look like that", "graph"],
    ["explain the selected part", "part"],
    ["explain this term", "part"],
    ["what is around", "part"],
  ])("explain command: %s", (text, scope) => {
    expect(commandOf(text)).toEqual({ kind: "explain", scope });
  });

  test.each([
    ["repeat", { kind: "repeat" }],
    ["repeat that", { kind: "repeat" }],
    ["say that again", { kind: "repeat" }],
    ["again", { kind: "repeat" }],
    ["stop", { kind: "stop" }],
    ["stop audio", { kind: "stop" }],
    ["quiet", { kind: "stop" }],
    ["help", { kind: "help" }],
    ["what can I say", { kind: "help" }],
    ["list commands please", { kind: "help" }],
    ["undo", { kind: "undo" }],
    ["undo that", { kind: "undo" }],
    ["take that back", { kind: "undo" }],
  ])("single-intent command: %s", (text, expected) => {
    expect(commandOf(text)).toEqual(expected);
  });

  test("uncertain commands preview and never become direct commands", () => {
    const read = parse("read");
    expect(read.status).toBe("confirm");
    if (read.status === "confirm") {
      expect(read.command).toEqual({ kind: "read", scope: "equation" });
      expect(read.preview).toMatch(/whole equation/i);
    }
    const explain = parse("explain");
    expect(explain.status).toBe("confirm");
    if (explain.status === "confirm") {
      expect(explain.command).toEqual({ kind: "explain", scope: "part" });
      expect(explain.preview).toMatch(/selected part/i);
    }
    const subject = parse("switch subject");
    expect(subject.status).toBe("clarify");
    if (subject.status === "clarify") expect(subject.preview).toMatch(/math, chemistry, or physics/i);
  });

  test("equations still dictate, and malformed input fails safely with no mutation", () => {
    const equation = parse("x squared minus four equals zero");
    expect(equation.status).toBe("dictate");
    if (equation.status === "dictate") expect(equation.display).toBe("x² − 4 = 0");

    for (const bad of ["", "   ", "plot hello", "x plus two", "make it better"]) {
      const result = parse(bad);
      expect(result.status, bad).toBe("unknown");
      if (result.status === "unknown") expect(result.message.length).toBeGreaterThan(10);
    }
  });

  test("labels are human-readable and never claim an edit was applied", () => {
    const labels = [
      commandLabel({ kind: "subject", subject: "chem" }),
      commandLabel({ kind: "read", scope: "part" }),
      commandLabel({ kind: "explain", scope: "graph" }),
      commandLabel({ kind: "repeat" }),
      commandLabel({ kind: "stop" }),
      commandLabel({ kind: "help" }),
      commandLabel({ kind: "undo" }),
    ];
    for (const label of labels) {
      expect(label.length).toBeGreaterThan(3);
      expect(label).not.toMatch(/^Applied/);
    }
  });
});
