import { describe, expect, it } from "vitest";
import { NODE_KINDS, type NodeKind, type StaveTree } from "../src/core/types";
import { buildKindShowcase, buildQuadratic, createTree, insertChild } from "../src/core/tree";
import { toMathML } from "../src/core/export";

/**
 * Review-6 / A9 engineering check: MathML *content* validity.
 *
 * `tests/D-validity.test.ts` already proves our output is well-formed XML and
 * that each kind picks the expected native element. Well-formedness is not
 * content validity: `<mfrac><mi>x</mi></mfrac>` is well-formed XML but is not
 * a valid MathML fraction, and real assistive technology is allowed to render
 * or read it badly. This file checks the argument rules of the MathML Core
 * elements the serialiser actually emits.
 *
 * This is NOT screen-reader evidence. A9 stays NOTRUN: reading the generated
 * MathML with NVDA and JAWS in the declared Firefox version has not been done.
 *
 * Reference: MathML Core, element content models for mfrac / msup / msub /
 * msubsup / msqrt / mroot / mover / mi / mn / mo / mtext / mspace.
 */

const TOKEN_ELEMENTS = new Set(["mi", "mn", "mo", "mtext", "ms"]);

type El = { tag: string; children: El[]; text: string; selfClosing: boolean };

/** Parse our own serialiser output into an element tree. No CDATA/comments. */
function parse(xml: string): El {
  const root: El = { tag: "#doc", children: [], text: "", selfClosing: false };
  const stack: El[] = [root];
  let i = 0;
  const tagEnd = (start: number): number => {
    let quote = "";
    for (let j = start + 1; j < xml.length; j += 1) {
      const ch = xml[j]!;
      if (quote !== "") {
        if (ch === quote) quote = "";
      } else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === ">") return j;
    }
    throw new Error("unterminated tag");
  };
  while (i < xml.length) {
    if (xml[i] === "<") {
      const end = tagEnd(i);
      const raw = xml.slice(i + 1, end);
      if (raw.startsWith("/")) {
        const name = raw.slice(1).trim();
        const open = stack.pop();
        if (!open || open.tag !== name) throw new Error(`mismatched close </${name}>`);
      } else {
        const selfClosing = raw.endsWith("/");
        const name = raw.split(/[\s/]/)[0]!;
        const el: El = { tag: name, children: [], text: "", selfClosing };
        stack[stack.length - 1]!.children.push(el);
        if (!selfClosing) stack.push(el);
      }
      i = end + 1;
    } else {
      const next = xml.indexOf("<", i);
      const end = next === -1 ? xml.length : next;
      stack[stack.length - 1]!.text += xml.slice(i, end);
      i = end;
    }
  }
  if (stack.length !== 1) throw new Error(`unclosed elements: ${stack.map((e) => e.tag).slice(1).join(",")}`);
  const mathNodes = root.children;
  if (mathNodes.length !== 1) throw new Error("expected exactly one root element");
  return mathNodes[0]!;
}

function walk(el: El, path = ""): { el: El; path: string }[] {
  const here = `${path}/${el.tag}`;
  return [{ el, path: here }, ...el.children.flatMap((c) => walk(c, here))];
}

/** MathML Core argument rules for the elements our serialiser emits. */
const ARITY: Record<string, { min: number; max: number }> = {
  mfrac: { min: 2, max: 2 },
  msup: { min: 2, max: 2 },
  msub: { min: 2, max: 2 },
  msubsup: { min: 3, max: 3 },
  mroot: { min: 2, max: 2 },
  mover: { min: 2, max: 2 },
  munder: { min: 2, max: 2 },
  munderover: { min: 3, max: 3 },
  msqrt: { min: 1, max: Number.POSITIVE_INFINITY },
  mspace: { min: 0, max: 0 },
};

function violations(xml: string): string[] {
  const problems: string[] = [];
  const math = parse(xml);
  if (math.tag !== "math") problems.push(`root element is <${math.tag}>, expected <math>`);
  for (const { el, path } of walk(math)) {
    const rule = ARITY[el.tag];
    if (rule) {
      const n = el.children.length;
      if (n < rule.min || n > rule.max) {
        problems.push(`${path}: ${n} argument(s), expected ${rule.min}..${rule.max}`);
      }
    }
    if (TOKEN_ELEMENTS.has(el.tag)) {
      if (el.children.length > 0) problems.push(`${path}: token element <${el.tag}> has element children`);
      if (el.selfClosing) problems.push(`${path}: <${el.tag}/> is empty; a token needs text`);
      if (el.text.trim() === "") problems.push(`${path}: <${el.tag}> has empty text content`);
    }
  }
  return problems;
}

function treeOf(kind: NodeKind): StaveTree {
  const root = createTree({ id: "root", kind: "Row", pack: "algebra" });
  return insertChild(root, "root", { id: "n", kind, pack: "algebra", value: "x" });
}

function chemTree(): StaveTree {
  let tree = createTree({ id: "r", kind: "Row", pack: "chem" });
  tree = insertChild(tree, "r", { id: "c1", kind: "Term", pack: "chem", value: "2H" });
  tree = insertChild(tree, "r", { id: "sub1", kind: "Sub", pack: "chem", value: "2" });
  tree = insertChild(tree, "r", { id: "arrow", kind: "Arrow", pack: "chem", value: "->" });
  tree = insertChild(tree, "r", { id: "o2", kind: "Term", pack: "chem", value: "O" });
  tree = insertChild(tree, "r", { id: "sub2", kind: "Sub", pack: "chem", value: "2" });
  tree = insertChild(tree, "r", { id: "water", kind: "Term", pack: "chem", value: "2H" });
  tree = insertChild(tree, "r", { id: "sub3", kind: "Sub", pack: "chem", value: "2" });
  tree = insertChild(tree, "r", { id: "state", kind: "State", pack: "chem", value: "(l)" });
  return tree;
}

function mechTree(): StaveTree {
  let tree = createTree({ id: "r", kind: "Row", pack: "mech" });
  tree = insertChild(tree, "r", { id: "f", kind: "Term", pack: "mech", value: "F" });
  tree = insertChild(tree, "r", { id: "eq", kind: "Op", pack: "mech", value: "=" });
  tree = insertChild(tree, "r", { id: "m", kind: "Term", pack: "mech", value: "m" });
  tree = insertChild(tree, "r", { id: "a", kind: "Term", pack: "mech", value: "a" });
  tree = insertChild(tree, "r", { id: "v", kind: "Vector", pack: "mech", value: "F" });
  tree = insertChild(tree, "r", { id: "u", kind: "Unit", pack: "mech", value: "m/s^2" });
  tree = insertChild(tree, "r", { id: "kg", kind: "Unit", pack: "mech", value: "kg" });
  return tree;
}

describe("review-6 A9 MathML content validity (not screen-reader evidence)", () => {
  it("gives every structural element the number of arguments MathML Core requires", () => {
    const fixtures: [string, StaveTree][] = [
      ["demo quadratic", buildQuadratic()],
      ["kind showcase", buildKindShowcase()],
      ["chemistry 2H2 + O2 -> 2H2O (l)", chemTree()],
      ["mechanics F = m a with vector and unit", mechTree()],
    ];
    for (const kind of NODE_KINDS) fixtures.push([`single ${kind}`, treeOf(kind)]);
    const all: string[] = [];
    for (const [name, tree] of fixtures) {
      const problems = violations(toMathML(tree)).map((p) => `${name}${p}`);
      if (problems.length > 0) all.push(...problems);
    }
    expect(all).toEqual([]);
  });

  it("never emits a fraction, script or root without its operands", () => {
    // A one-kinded Frac/Sup standalone document must still produce valid
    // markup rather than a truncated <mfrac> or a script with no base.
    const frac = violations(toMathML(treeOf("Frac"))).filter((p) => p.includes("mfrac"));
    const sup = violations(toMathML(treeOf("Sup"))).filter((p) => p.includes("msup"));
    expect(frac).toEqual([]);
    expect(sup).toEqual([]);
  });

  it("keeps every emitted element inside the MathML vocabulary our tests declare", () => {
    // Guards against a new serialiser branch inventing an element that the
    // MathML checkers, and therefore real AT, would not know.
    const allowed = new Set([
      "math", "mrow", "mi", "mn", "mo", "mtext", "mspace", "mfrac", "msqrt",
      "mroot", "msup", "msub", "msubsup", "mover", "munder", "munderover",
    ]);
    for (const tree of [buildQuadratic(), buildKindShowcase(), chemTree(), mechTree()]) {
      const unknown = walk(parse(toMathML(tree))).map((w) => w.el.tag).filter((t) => !allowed.has(t));
      expect(unknown).toEqual([]);
    }
  });
});
