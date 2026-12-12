import { describe, expect, it } from "vitest";
import {
  NODE_KINDS,
  type NodeKind,
  type StaveTree,
} from "../src/core/types";
import { buildKindShowcase, createTree, insertChild } from "../src/core/tree";
import { escapeXml, toAltText, toLaTeX, toMathML, exportTree } from "../src/core/export";

/**
 * Minimal strict XML well-formedness checker for exported MathML. It rejects
 * unquoted attributes, unbalanced tags, raw metacharacters, unknown element
 * names, data-* attributes and XML-invalid control characters. This is an
 * engineering check on our own output, not a W3C validator run.
 */
const MATHML_ELEMENTS = new Set([
  "math", "mrow", "mi", "mn", "mo", "mtext", "mspace", "mfrac", "msqrt",
  "mroot", "msup", "msub", "msubsup", "mover", "munder", "munderover",
  "mtable", "mtr", "mtd", "semantics", "annotation",
]);

function tagEnd(xml: string, start: number): number {
  let quote = "";
  for (let i = start + 1; i < xml.length; i += 1) {
    const ch = xml[i];
    if (quote !== "") {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ">") {
      return i;
    }
  }
  throw new Error("unterminated tag");
}

function checkAttributes(raw: string): void {
  const allowed = new Set(["xmlns", "display", "mathvariant", "stretchy", "accent", "width"]);
  let rest = raw;
  const re = /^\s+([A-Za-z_:][\w:.-]*)="([^"<]*)"/;
  while (rest.trim() !== "") {
    const m = re.exec(rest);
    if (!m) throw new Error(`bad attribute syntax: ${rest.slice(0, 40)}`);
    const name = m[1];
    if (name.startsWith("data-")) throw new Error(`data attribute in MathML: ${name}`);
    if (!allowed.has(name)) throw new Error(`unexpected attribute: ${name}`);
    rest = rest.slice(m[0].length);
  }
}

function checkText(text: string): void {
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (
      (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) ||
      code === 0xfffe || code === 0xffff
    ) throw new Error(`invalid XML character U+${code.toString(16)}`);
  }
  let i = 0;
  while (i < text.length) {
    const amp = text.indexOf("&", i);
    if (amp === -1) break;
    const semi = text.indexOf(";", amp);
    if (semi === -1) throw new Error("unterminated entity");
    const entity = text.slice(amp + 1, semi);
    if (!/^(amp|lt|gt|quot|apos|#\d+|#x[0-9A-Fa-f]+)$/.test(entity)) {
      throw new Error(`unknown entity: &${entity};`);
    }
    i = semi + 1;
  }
  if (text.includes("]]>")) throw new Error("CDATA close in text");
}

export function assertWellFormed(xml: string): void {
  const stack: string[] = [];
  let roots = 0;
  let i = 0;
  expect(xml.startsWith("<")).toBe(true);
  while (i < xml.length) {
    if (xml[i] !== "<") {
      const next = xml.indexOf("<", i);
      const end = next === -1 ? xml.length : next;
      checkText(xml.slice(i, end));
      i = end;
      continue;
    }
    const end = tagEnd(xml, i);
    const raw = xml.slice(i + 1, end);
    if (raw.startsWith("/")) {
      const name = raw.slice(1).trim();
      if (stack.pop() !== name) throw new Error(`mismatched close </${name}>`);
    } else {
      const selfClosing = raw.endsWith("/");
      const body = selfClosing ? raw.slice(0, -1) : raw;
      const name = body.split(/\s+/)[0];
      if (!MATHML_ELEMENTS.has(name)) throw new Error(`unknown element: ${name}`);
      checkAttributes(body.slice(name.length));
      if (!selfClosing) stack.push(name);
      else if (stack.length === 0) roots += 1;
    }
    if (stack.length === 0) roots += 1;
    i = end + 1;
  }
  if (stack.length > 0) throw new Error(`unclosed elements: ${stack.join(",")}`);
  if (roots === 0) throw new Error("no root element");
}

function treeOf(kind: NodeKind): StaveTree {
  return createTree({ id: "one", kind, pack: "algebra", value: "x" });
}

function structural(kind: NodeKind): StaveTree {
  let tree = createTree({ id: "root", kind: "Row", pack: "algebra" });
  if (kind === "Row") {
    tree = insertChild(tree, "root", { id: "n", kind: "Row", pack: "algebra" });
  } else {
    tree = insertChild(tree, "root", { id: "n", kind, pack: "algebra", value: "x" });
  }
  return tree;
}

describe("D MathML well-formedness", () => {
  it("is well-formed for the 16-kind showcase in inline and block mode", () => {
    const showcase = buildKindShowcase();
    const inline = toMathML(showcase);
    const block = toMathML(showcase, { display: "block" });
    assertWellFormed(inline);
    assertWellFormed(block);
    expect(() => assertWellFormed(inline.replace("</mrow>", ""))).toThrow();
  });

  it("is well-formed for every node kind on its own", () => {
    for (const kind of NODE_KINDS) {
      const ml = toMathML(structural(kind));
      assertWellFormed(ml);
      expect(ml).not.toContain("<img");
      expect(ml).not.toContain("<image");
      expect(ml).not.toMatch(/data-[a-z-]+=/);
    }
  });

  it("uses the expected native element for each kind", () => {
    const expected: Record<NodeKind, string> = {
      Row: "<mrow>", Term: "<mrow>", Op: "<mo>", Group: "<mo stretchy=\"true\">(",
      Frac: "<mfrac>", Sup: "<msup>", Sub: "<msub>", Root: "<msqrt>",
      Func: "<mi mathvariant=\"normal\">", Delim: "<mo>", Unit: "<mi mathvariant=\"normal\">",
      Vector: "<mover>", Greek: "<mi>", Charge: "<msup>", Arrow: "<mo stretchy=\"true\">&#x2192;",
      State: "<mtext>",
    };
    for (const kind of NODE_KINDS) expect(toMathML(structural(kind))).toContain(expected[kind]);
    expect(Object.keys(expected).sort()).toEqual([...NODE_KINDS].sort());
  });

  it("escapes XML metacharacters and strips XML-invalid controls", () => {
    const tree = createTree({ id: "r", kind: "Row", pack: "algebra", value: "<&>\"'\u0001\u0008" });
    const ml = toMathML(tree);
    assertWellFormed(ml);
    expect(ml).toContain("&lt;&amp;&gt;&quot;&apos;");
    expect(ml).not.toContain("\u0001");
    expect(escapeXml("<&>\"'")).toBe("&lt;&amp;&gt;&quot;&apos;");
  });

  it("never emits a primary image representation", () => {
    const bundle = exportTree(buildKindShowcase());
    expect(bundle.mathml).not.toMatch(/<img|<image|<svg|\bdata:image/);
    expect(bundle.latex).not.toContain("\\includegraphics");
    expect(bundle.altText).not.toMatch(/<img|\.png|\.svg/i);
  });
});

function fracRootScripts(): StaveTree {
  let tree = createTree({ id: "r", kind: "Row", pack: "algebra" });
  tree = insertChild(tree, "r", { id: "f", kind: "Frac", pack: "algebra" });
  tree = insertChild(tree, "f", { id: "a", kind: "Term", pack: "algebra", value: "a" });
  tree = insertChild(tree, "f", { id: "b", kind: "Term", pack: "algebra", value: "b" });
  tree = insertChild(tree, "r", { id: "sq", kind: "Root", pack: "algebra" });
  tree = insertChild(tree, "sq", { id: "x", kind: "Term", pack: "algebra", value: "x" });
  tree = insertChild(tree, "r", { id: "pow", kind: "Term", pack: "algebra", value: "x" });
  tree = insertChild(tree, "pow", { id: "two", kind: "Sup", pack: "algebra", value: "2" });
  tree = insertChild(tree, "r", { id: "sub", kind: "Term", pack: "algebra", value: "y" });
  tree = insertChild(tree, "sub", { id: "one", kind: "Sub", pack: "algebra", value: "1" });
  return tree;
}

describe("D MathML/LaTeX validity fixtures: fraction, root, sup, sub", () => {
  const tree = fracRootScripts();

  it("matches the fraction/root/script MathML fixture exactly", () => {
    const ml = toMathML(tree);
    assertWellFormed(ml);
    expect(ml).toBe(
      '<math xmlns="http://www.w3.org/1998/Math/MathML" display="inline"><mrow>' +
        "<mfrac><mrow><mi>a</mi></mrow><mrow><mi>b</mi></mrow></mfrac>" +
        "<msqrt><mrow><mi>x</mi></mrow></msqrt>" +
        "<mrow><msup><mi>x</mi><mn>2</mn></msup></mrow>" +
        "<mrow><msub><mi>y</mi><mn>1</mn></msub></mrow>" +
        "</mrow></math>",
    );
  });

  it("matches the fraction/root/script LaTeX fixture exactly", () => {
    const tex = toLaTeX(tree);
    expect(tex).toBe("\\frac{a}{b}\\sqrt{x}x^{2}y_{1}");
  });

  it("produces a deterministic linearised alt text fixture", () => {
    const alt = toAltText(tree);
    expect(alt).toBe(
      "Fraction numerator a over denominator b end fraction " +
        "square root of x x to the power of 2 y subscript 1.",
    );
  });
});
