import { describe, expect, test } from "vitest";
import { commandLabel, parseVoiceInput, type VoiceCommand } from "../src/ui/commands";

function commandOf(text: string): VoiceCommand {
  const parsed = parseVoiceInput(text);
  expect(parsed.status, `${text} -> ${JSON.stringify(parsed)}`).toBe("command");
  return parsed.status === "command" ? parsed.command : ({ kind: "stop" } as VoiceCommand);
}

/**
 * Pass 317: the Chemistry 3D viewer already worked by drag, buttons and
 * keyboard, but its own vocabulary ("show hydrogen", "rotate molecule",
 * "what atom is selected") dead-ended as unknown in the shared typed/spoken
 * dispatcher. These phrases now route to molecule actions on the viewer,
 * while generic subject phrases keep their existing chem routing.
 */
describe("pass 317 molecule voice commands", () => {
  test.each([
    ["show hydrogen", "H2"],
    ["show me oxygen", "O2"],
    ["show water in 3d", "H2O"],
    ["display hydrogen gas", "H2"],
    ["select oxygen molecule", "O2"],
    ["hydrogen", "H2"],
    ["oxygen gas", "O2"],
    ["h2o", "H2O"],
  ])("show species: %s", (text, formula) => {
    expect(commandOf(text)).toEqual({ kind: "molecule", action: "show", formula });
  });

  test.each([
    ["describe molecule", { kind: "molecule", action: "describe" }],
    ["describe the current model", { kind: "molecule", action: "describe" }],
    ["what molecule is shown", { kind: "molecule", action: "describe" }],
    ["describe hydrogen", { kind: "molecule", action: "describe", formula: "H2" }],
    ["tell me about oxygen", { kind: "molecule", action: "describe", formula: "O2" }],
    ["explain water molecule", { kind: "molecule", action: "describe", formula: "H2O" }],
  ])("describe: %s", (text, expected) => {
    expect(commandOf(text)).toEqual(expected);
  });

  test.each([
    ["rotate molecule", { kind: "molecule", action: "rotate", direction: "right" }],
    ["rotate left", { kind: "molecule", action: "rotate", direction: "left" }],
    ["turn the molecule up", { kind: "molecule", action: "rotate", direction: "up" }],
    ["spin molecule down", { kind: "molecule", action: "rotate", direction: "down" }],
    ["zoom in", { kind: "molecule", action: "zoom-in" }],
    ["zoom the molecule out", { kind: "molecule", action: "zoom-out" }],
    ["reset view", { kind: "molecule", action: "reset" }],
    ["reset the molecule", { kind: "molecule", action: "reset" }],
    ["next atom", { kind: "molecule", action: "next-atom" }],
    ["previous atom", { kind: "molecule", action: "previous-atom" }],
    ["what atom is selected", { kind: "molecule", action: "selected-atom" }],
    ["describe the selected atom", { kind: "molecule", action: "selected-atom" }],
  ])("view action: %s", (text, expected) => {
    expect(commandOf(text)).toEqual(expected);
  });

  test("generic subject routing is preserved, not captured by the viewer", () => {
    expect(commandOf("water molecule")).toEqual({ kind: "subject", subject: "chem" });
    expect(commandOf("make a water molecule")).toEqual({ kind: "subject", subject: "chem" });
    expect(commandOf("switch to chemistry")).toEqual({ kind: "subject", subject: "chem" });
  });

  test("equations still dictate and plots still plot", () => {
    const plot = commandOf("draw x squared plus one") as { kind: string; expression?: { display: string } };
    expect(plot.kind).toBe("plot");
    expect(plot.expression?.display).toBe("x² + 1 = 0");
    const equation = parseVoiceInput("x squared minus four equals zero");
    expect(equation.status).toBe("dictate");
    if (equation.status === "dictate") expect(equation.display).toBe("x² − 4 = 0");
  });

  test("labels name the learner action and unknown guidance teaches the phrases", () => {
    expect(commandLabel({ kind: "molecule", action: "show", formula: "H2" })).toBe("Show hydrogen (H2) molecule in 3D");
    expect(commandLabel({ kind: "molecule", action: "rotate", direction: "left" })).toBe("Rotate molecule left");
    expect(commandLabel({ kind: "molecule", action: "selected-atom" })).toBe("Describe selected atom");
    const unknown = parseVoiceInput("make it better");
    expect(unknown.status).toBe("unknown");
    if (unknown.status === "unknown") expect(unknown.message).toMatch(/show hydrogen.*rotate molecule/);
  });
});
