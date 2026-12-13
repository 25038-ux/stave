/// <reference types="vite/client" />
// Vitest 4 stubs CSS/TS imports; read the stylesheet from disk as C-surface does.
// @ts-expect-error node built-in is available at test time but untyped here
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import mainSource from "../src/main.ts?raw";
import { validationState, validationSummary } from "../src/ui/describe";
import { createTree, insertChild } from "../src/core/tree";
import { validateDocument } from "../src/core/validate";
import type { Node, StaveTree } from "../src/core/types";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/** Clean algebra row: no errors, no warnings. */
function clean(): StaveTree {
  let t = createTree({ id: "r", kind: "Row", pack: "algebra" });
  t = insertChild(t, "r", { id: "x", kind: "Term", pack: "algebra", value: "x" });
  return t;
}

/** A chain deep enough to trip the published depth bound (warning only). */
function tooDeep(): StaveTree {
  let t = createTree({ id: "r", kind: "Row", pack: "algebra" });
  let parent = "r";
  for (let i = 0; i < 6; i += 1) {
    const id = `n${i}`;
    t = insertChild(t, parent, { id, kind: "Group", pack: "algebra" });
    parent = id;
  }
  return t;
}

/** Tampered shape: the validator reports a structural error, not just a warning. */
function broken(): StaveTree {
  const tree = createTree({ id: "r", kind: "Row", pack: "algebra" });
  return {
    root: "r",
    nodes: {
      r: { ...tree.nodes.r, children: ["ghost"] },
      x: { id: "x", kind: "Term", parent: "nope", children: [], pack: "algebra" } as Node,
    },
  };
}

describe("validation cue maps real reports to ok / warning / error", () => {
  it("keeps a clean report neutral", () => {
    const report = validateDocument(clean());
    expect(report.issues).toEqual([]);
    expect(validationState(report)).toBe("ok");
  });

  it("flags an advisory warning without claiming an error", () => {
    const report = validateDocument(tooDeep());
    expect(report.ok).toBe(true);
    expect(report.issues.every((i) => i.severity === "warning")).toBe(true);
    expect(validationState(report)).toBe("warning");
  });

  it("flags a structural error that blocks export", () => {
    const report = validateDocument(broken());
    expect(report.ok).toBe(false);
    expect(validationState(report)).toBe("error");
  });

  it("lets an error outrank warnings when both are present", () => {
    const tampered = broken();
    const withDeep = tooDeep();
    const mixed: StaveTree = {
      root: "r",
      nodes: { ...tampered.nodes, ...withDeep.nodes },
    };
    const report = validateDocument(mixed);
    const severities = new Set(report.issues.map((i) => i.severity));
    expect(severities.has("error")).toBe(true);
    expect(severities.has("warning")).toBe(true);
    expect(validationState(report)).toBe("error");
  });

  it("never relies on colour alone: the text names the severity", () => {
    expect(validationSummary(validateDocument(clean()))).toContain("No warnings");
    expect(validationSummary(validateDocument(tooDeep()))).toMatch(/warning/);
    expect(validationSummary(validateDocument(broken()))).toMatch(/structural error/);
  });
});

describe("validation cue is wired into the surface", () => {
  it("sets data-state from the pure helper", () => {
    expect(mainSource).toContain("dataset.state = validationState(report)");
  });

  it("uses the previously dead --danger token for errors and --accent for warnings", () => {
    const errorRule = css.match(/#validation\[data-state="error"\]\s*\{[^}]*\}/)?.[0] ?? "";
    const warningRule = css.match(/#validation\[data-state="warning"\]\s*\{[^}]*\}/)?.[0] ?? "";
    expect(errorRule).toContain("var(--danger)");
    expect(warningRule).toContain("var(--accent)");
    // The token is no longer declared and unused.
    expect(css).toMatch(/#validation\[data-state="error"\][\s\S]*?var\(--danger\)/);
  });
});

describe("type scale keeps small text on one rhythm", () => {
  const steps = ["--text-2xs", "--text-xs", "--text-sm", "--text-base", "--text-md", "--text-lg", "--text-xl"];

  it("declares a strictly increasing scale", () => {
    const px = steps.map((name) => {
      const rem = css.match(new RegExp(`${name}: ([\\d.]+)rem;`))?.[1];
      expect(rem, `${name} declared`).toBeTruthy();
      return parseFloat(rem as string);
    });
    for (let i = 1; i < px.length; i += 1) expect(px[i]).toBeGreaterThan(px[i - 1]);
  });

  it("has no leftover one-off small sizes", () => {
    expect(css).not.toMatch(/font-size: 0\.(78|8|82|85|88|9|92|98)rem/);
    expect(css).not.toMatch(/font-size: 11px/);
  });

  it("expresses every font-size as a token, clamp or relative unit", () => {
    const declarations = Array.from(
      css.matchAll(/font-size:\s*([^;]+);/g) as Iterable<RegExpMatchArray>,
      (m) => m[1].trim(),
    );
    expect(declarations.length).toBeGreaterThan(0);
    for (const value of declarations) {
      // A clamp may be wrapped in calc() to carry the equation-size multiplier
      // (review 203), but a raw px or one-off rem still fails here.
      expect(value, value).toMatch(/^var\(--text-|^(calc\()?clamp\(|em$/);
    }
  });
});
