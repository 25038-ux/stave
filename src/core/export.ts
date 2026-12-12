import type { Node, NodeKind, StaveTree } from "./types";

/**
 * Stream D / interop serialisers. Pure, deterministic, escaped.
 * MathML is the primary representation; no export path emits an image.
 * Every NodeKind has an explicit branch below, so an added kind is a type
 * error here rather than a silent fallback.
 */

export type PackSymbol = { token: string; speech: string; kind?: string };
export type PackData = {
  id: string;
  symbols?: PackSymbol[];
  speechTemplates?: Partial<Record<NodeKind, string>>;
};

export type ExportOptions = {
  packs?: PackData | PackData[];
  speechTemplates?: Partial<Record<NodeKind, string>>;
  display?: "inline" | "block";
};

export type ExportBundle = { mathml: string; latex: string; altText: string };

type Resolved = {
  packs: PackData[];
  display: "inline" | "block";
  speechTemplates: Partial<Record<NodeKind, string>>;
};

const MATHML_NS = "http://www.w3.org/1998/Math/MathML";
const EMPTY = "<mrow/>";

/** Drop characters XML 1.0 cannot represent (C0 controls, lone surrogates). */
export function sanitizeText(value: string): string {
  let out = "";
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (code === 0x09 || code === 0x0a || code === 0x0d) out += ch;
    else if (code < 0x20) continue;
    else if (code >= 0xd800 && code <= 0xdfff) continue;
    else if (code === 0xfffe || code === 0xffff) continue;
    else out += ch;
  }
  return out;
}

export function escapeXml(value: string): string {
  return sanitizeText(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

const LATEX_ESCAPES: Record<string, string> = {
  "\\": "\\textbackslash{}", "{": "\\{", "}": "\\}", $: "\\$", "&": "\\&",
  "#": "\\#", "%": "\\%", _: "\\_", "^": "\\^{}", "~": "\\textasciitilde{}",
};
export function escapeLatex(value: string): string {
  return [...sanitizeText(value)].map((ch) => LATEX_ESCAPES[ch] ?? ch).join("");
}

const GREEK: Record<string, string> = {
  alpha: "\u03b1", beta: "\u03b2", gamma: "\u03b3", delta: "\u03b4",
  epsilon: "\u03b5", zeta: "\u03b6", eta: "\u03b7", theta: "\u03b8",
  iota: "\u03b9", kappa: "\u03ba", lambda: "\u03bb", mu: "\u03bc",
  nu: "\u03bd", xi: "\u03be", pi: "\u03c0", rho: "\u03c1",
  sigma: "\u03c3", tau: "\u03c4", upsilon: "\u03c5", phi: "\u03c6",
  chi: "\u03c7", psi: "\u03c8", omega: "\u03c9",
  Gamma: "\u0393", Delta: "\u0394", Theta: "\u0398", Lambda: "\u039b",
  Xi: "\u039e", Pi: "\u03a0", Sigma: "\u03a3", Upsilon: "\u03a5",
  Phi: "\u03a6", Psi: "\u03a8", Omega: "\u03a9",
};
const GREEK_LATEX: Record<string, string> = Object.fromEntries(
  Object.entries(GREEK).map(([name, ch]) => [ch, name]),
);

const ARROWS: Record<string, { mathml: string; latex: string; speech: string }> = {
  "->": { mathml: "&#x2192;", latex: "\\rightarrow", speech: "yields" },
  "-->": { mathml: "&#x2192;", latex: "\\rightarrow", speech: "yields" },
  "\u2192": { mathml: "&#x2192;", latex: "\\rightarrow", speech: "yields" },
  "<-": { mathml: "&#x2190;", latex: "\\leftarrow", speech: "is produced from" },
  "<--": { mathml: "&#x2190;", latex: "\\leftarrow", speech: "is produced from" },
  "\u2190": { mathml: "&#x2190;", latex: "\\leftarrow", speech: "is produced from" },
  "<=>": { mathml: "&#x21CC;", latex: "\\rightleftharpoons", speech: "is in equilibrium with" },
  "<->": { mathml: "&#x21CC;", latex: "\\rightleftharpoons", speech: "is in equilibrium with" },
  "\u21cc": { mathml: "&#x21CC;", latex: "\\rightleftharpoons", speech: "is in equilibrium with" },
  "=>": { mathml: "&#x21D2;", latex: "\\Rightarrow", speech: "implies" },
};

const OP_SPEECH: Record<string, string> = {
  "+": "plus", "-": "minus", "=": "equals", "*": "times", "/": "over",
  "\u00d7": "times", "\u00f7": "divided by", "^": "to the power of",
  "<": "is less than", ">": "is greater than", "\u2212": "minus",
};

const OP_LATEX: Record<string, string> = {
  "\u00d7": "\\times", "\u00f7": "\\div", "\u2264": "\\leq", "\u2265": "\\geq",
  "\u2260": "\\neq", "\u00b1": "\\pm", "\u00b7": "\\cdot", "\u2212": "-",
  "\u221e": "\\infty", "\u2211": "\\sum", "\u222b": "\\int",
};

const KIND_WORDS: Record<NodeKind, string> = {
  Row: "row", Term: "term", Op: "operator", Group: "group", Frac: "fraction",
  Sup: "superscript", Sub: "subscript", Root: "root", Func: "function",
  Delim: "delimiter", Unit: "unit", Vector: "vector", Greek: "Greek letter",
  Charge: "charge", Arrow: "arrow", State: "state",
};

function resolve(options: ExportOptions = {}): Resolved {
  const packs = options.packs === undefined ? [] : Array.isArray(options.packs) ? options.packs : [options.packs];
  return {
    packs,
    display: options.display === "block" ? "block" : "inline",
    speechTemplates: options.speechTemplates ?? {},
  };
}

function nodeOf(tree: StaveTree, id: string): Node | undefined {
  return Object.prototype.hasOwnProperty.call(tree.nodes, id) ? tree.nodes[id] : undefined;
}
function childrenOf(tree: StaveTree, node: Node): Node[] {
  return node.children.map((id) => nodeOf(tree, id)).filter((n): n is Node => n !== undefined);
}
function wrap(tag: string, inner: string, _node?: Node): string {
  // No data-* attributes: MathML Core does not define them, and a valid export
  // must survive a strict XML/MathML check. Node identity stays in the tree.
  return `<${tag}>${inner}</${tag}>`;
}
function rowOf(parts: string[]): string {
  if (parts.length === 0) return EMPTY;
  return parts.length === 1 ? parts[0] : `<mrow>${parts.join("")}</mrow>`;
}

type Run = { type: "digits" | "letters" | "other"; text: string };
function runs(value: string): Run[] {
  const out: Run[] = [];
  for (const ch of value) {
    const type: Run["type"] = /[0-9]/.test(ch) ? "digits" : /[A-Za-z]/.test(ch) ? "letters" : "other";
    const last = out[out.length - 1];
    if (last && last.type === type) last.text += ch;
    else out.push({ type, text: ch });
  }
  return out;
}

function mathmlTokens(value: string, text = false): string {
  if (value.trim() === "") return EMPTY;
  return runs(value).map((run) => {
    if (run.type === "digits") return `<mn>${escapeXml(run.text)}</mn>`;
    if (run.type === "letters") return text
      ? `<mtext>${escapeXml(run.text)}</mtext>`
      : `<mi>${escapeXml(run.text)}</mi>`;
    if (run.text.trim() === "") return "<mspace width=\"0.25em\"/>";
    return `<mo>${escapeXml(run.text)}</mo>`;
  }).join("");
}

function unitSideMathML(side: string): string {
  const caret = side.indexOf("^");
  const base = caret === -1 ? side : side.slice(0, caret);
  const exponent = caret === -1 ? "" : side.slice(caret + 1);
  const baseMl = runs(base).map((run) => {
    if (run.text.trim() === "") return "<mspace width=\"0.25em\"/>";
    if (run.type === "digits") return `<mn>${escapeXml(run.text)}</mn>`;
    if (run.type === "other") return `<mo>${escapeXml(run.text)}</mo>`;
    return `<mi mathvariant="normal">${escapeXml(run.text)}</mi>`;
  }).join("") || EMPTY;
  return exponent === "" ? baseMl : `<msup>${baseMl}${mathmlTokens(exponent)}</msup>`;
}

function unitMathML(value: string): string {
  const parts = value.split("/");
  if (parts.length === 1) return unitSideMathML(parts[0]!);
  const denominator = parts.length === 2
    ? unitSideMathML(parts[1]!)
    : `<mrow>${parts.slice(1).map(unitSideMathML).join("<mo>/</mo>")}</mrow>`;
  return `<mfrac>${unitSideMathML(parts[0]!)}${denominator}</mfrac>`;
}

/** Chemistry charge script: sign then magnitude, e.g. -1 -> "- 1". */
function chargeScript(node: Node, tree: StaveTree): string {
  const value = node.value ?? "";
  const match = /^\s*([+-])\s*(\d+)\s*$/.exec(value);
  if (!match) {
    const kids = childrenOf(tree, node);
    return kids.length > 0
      ? `<mrow>${kids.map((k) => mathmlFor(tree, k)).join("")}</mrow>`
      : mathmlTokens(value);
  }
  return `<mrow><mo>${match[1]}</mo><mn>${escapeXml(match[2])}</mn></mrow>`;
}

function scriptContent(node: Node, tree: StaveTree): string {
  if (node.value !== undefined && node.value.trim() !== "") return mathmlTokens(node.value);
  const kids = childrenOf(tree, node);
  return wrap("mrow", kids.map((k) => mathmlFor(tree, k)).join("") || "", node);
}

function mathmlForTerm(tree: StaveTree, node: Node): string {
  const kids = childrenOf(tree, node);
  const sup = kids.find((k) => k.kind === "Sup");
  const sub = kids.find((k) => k.kind === "Sub");
  const charge = kids.find((k) => k.kind === "Charge");
  const rest = kids.filter((k) => k !== sup && k !== sub && k !== charge);
  const base = node.value !== undefined && node.value.trim() !== ""
    ? mathmlTokens(node.value)
    : rest.length > 0 ? mathmlFor(tree, rest[0]) : EMPTY;
  const others = node.value !== undefined && node.value.trim() !== "" ? rest : rest.slice(1);
  let core = base;
  if (sup && sub) {
    core = `<msubsup>${base}${scriptContent(sub, tree)}${scriptContent(sup, tree)}</msubsup>`;
  } else if (sup) {
    core = `<msup>${base}${scriptContent(sup, tree)}</msup>`;
  } else if (sub) {
    core = `<msub>${base}${scriptContent(sub, tree)}</msub>`;
  }
  if (charge) core = `<msup><mrow>${core}</mrow>${chargeScript(charge, tree)}</msup>`;
  return wrap("mrow", core + others.map((k) => mathmlFor(tree, k)).join(""), node);
}

function mathmlForVector(tree: StaveTree, node: Node): string {
  const kids = childrenOf(tree, node);
  const base = node.value !== undefined && node.value.trim() !== ""
    ? mathmlTokens(node.value)
    : kids.length > 0 ? mathmlFor(tree, kids[0]) : EMPTY;
  const rest = node.value !== undefined && node.value.trim() !== "" ? kids : kids.slice(1);
  return wrap("mrow", `<mover>${base}<mo stretchy="true">&#x2192;</mo></mover>` +
    rest.map((k) => mathmlFor(tree, k)).join(""), node);
}

function mathmlForCharge(node: Node): string {
  return `<msup>${EMPTY}${chargeScript(node, { root: node.id, nodes: { [node.id]: node } })}</msup>`;
}

function mathmlFor(tree: StaveTree, node: Node): string {
  switch (node.kind) {
    case "Row": {
      const own = node.value !== undefined && node.value.trim() !== ""
        ? `<mtext>${escapeXml(node.value)}</mtext>`
        : "";
      const kids = childrenOf(tree, node).map((k) => mathmlFor(tree, k)).join("");
      return wrap("mrow", own + kids, node);
    }
    case "Term":
      return mathmlForTerm(tree, node);
    case "Op":
      return wrap("mo", escapeXml(node.value ?? ""), node);
    case "Group": {
      const inner = childrenOf(tree, node).map((k) => mathmlFor(tree, k)).join("");
      return wrap("mrow", `<mo stretchy="true">(</mo>${inner}<mo stretchy="true">)</mo>`, node);
    }
    case "Frac": {
      const kids = childrenOf(tree, node);
      const num = kids[0] ? mathmlFor(tree, kids[0]) : EMPTY;
      const den = kids[1] ? mathmlFor(tree, kids[1]) : EMPTY;
      return wrap("mfrac", num + den, node);
    }
    case "Sup":
    case "Sub": {
      const script = scriptContent(node, tree);
      const base = wrap("mrow", "", node);
      return node.kind === "Sup" ? `<msup>${base}${script}</msup>` : `<msub>${base}${script}</msub>`;
    }
    case "Root": {
      const kids = childrenOf(tree, node);
      const inner = kids.length > 0
        ? kids.map((k) => mathmlFor(tree, k)).join("")
        : mathmlTokens(node.value ?? "");
      return `<msqrt>${inner}</msqrt>`;
    }
    case "Func": {
      const name = node.value !== undefined && node.value.trim() !== ""
        ? `<mi mathvariant="normal">${escapeXml(node.value)}</mi>`
        : EMPTY;
      const inner = childrenOf(tree, node).map((k) => mathmlFor(tree, k)).join("");
      return wrap("mrow", name + inner, node);
    }
    case "Delim":
      return wrap("mo", escapeXml(node.value ?? ""), node);
    case "Unit":
      return wrap("mrow", unitMathML(node.value ?? ""), node);
    case "Vector":
      return mathmlForVector(tree, node);
    case "Greek": {
      const ch = GREEK[(node.value ?? "").trim()];
      return wrap("mi", escapeXml(ch ?? node.value ?? ""), node);
    }
    case "Charge":
      return wrap("mrow", mathmlForCharge(node), node);
    case "Arrow": {
      const arrow = ARROWS[(node.value ?? "").trim()] ?? ARROWS["->"]!;
      const inner = `<mo stretchy="true">${arrow.mathml}</mo>` +
        childrenOf(tree, node).map((k) => mathmlFor(tree, k)).join("");
      return wrap("mrow", inner, node);
    }
    case "State":
      return wrap("mtext", escapeXml(node.value ?? ""), node);
    default: {
      const never: never = node.kind;
      throw new Error(`unhandled node kind: ${String(never)}`);
    }
  }
}

export function toMathML(tree: StaveTree, options: ExportOptions = {}): string {
  const r = resolve(options);
  const root = nodeOf(tree, tree.root);
  const body = root ? mathmlFor(tree, root) : EMPTY;
  const display = r.display;
  return `<math xmlns="${MATHML_NS}" display="${display}">${body}</math>`;
}

function unitSideLatex(side: string): string {
  const caret = side.indexOf("^");
  const base = caret === -1 ? side : side.slice(0, caret);
  const exponent = caret === -1 ? "" : side.slice(caret + 1);
  const core = `\\mathrm{${escapeLatex(base)}}`;
  return exponent === "" ? core : `${core}^{${escapeLatex(exponent)}}`;
}

function unitLatex(value: string): string {
  const parts = value.split("/");
  if (parts.length === 1) return unitSideLatex(parts[0]!);
  const denominator = parts.length === 2
    ? unitSideLatex(parts[1]!)
    : parts.slice(1).map(unitSideLatex).join("/");
  return `\\frac{${unitSideLatex(parts[0]!)}}{${denominator}}`;
}

function latexScriptInner(tree: StaveTree, node: Node): string {
  const value = node.value ?? "";
  return value.trim() !== ""
    ? escapeLatex(value)
    : childrenOf(tree, node).map((k) => latexFor(tree, k)).join("");
}

function latexScripts(tree: StaveTree, node: Node): string {
  const kids = childrenOf(tree, node);
  const sup = kids.find((k) => k.kind === "Sup");
  const sub = kids.find((k) => k.kind === "Sub");
  let out = "";
  if (sub) out += `_{${latexScriptInner(tree, sub)}}`;
  if (sup) out += `^{${latexScriptInner(tree, sup)}}`;
  return out;
}

function latexFor(tree: StaveTree, node: Node): string {
  switch (node.kind) {
    case "Row": {
      const own = node.value !== undefined && node.value.trim() !== "" ? escapeLatex(node.value) : "";
      return own + childrenOf(tree, node).map((k) => latexFor(tree, k)).join("");
    }
    case "Term": {
      const value = node.value ?? "";
      const kids = childrenOf(tree, node);
      const sup = kids.find((k) => k.kind === "Sup");
      const sub = kids.find((k) => k.kind === "Sub");
      const charge = kids.find((k) => k.kind === "Charge");
      const rest = kids.filter((k) => k !== sup && k !== sub && k !== charge);
      const base = value.trim() !== ""
        ? escapeLatex(value)
        : rest.length > 0 ? latexFor(tree, rest[0]!) : "";
      const others = value.trim() !== "" ? rest : rest.slice(1);
      const chargeTex = charge ? `^{${escapeLatex((charge.value ?? "").trim())}}` : "";
      return base + latexScripts(tree, node) + chargeTex +
        others.map((k) => latexFor(tree, k)).join("");
    }
    case "Op": {
      const value = node.value ?? "";
      return OP_LATEX[value] ?? escapeLatex(value);
    }
    case "Group":
      return `\\left(${childrenOf(tree, node).map((k) => latexFor(tree, k)).join("")}\\right)`;
    case "Frac": {
      const kids = childrenOf(tree, node);
      return `\\frac{${kids[0] ? latexFor(tree, kids[0]) : ""}}{${kids[1] ? latexFor(tree, kids[1]) : ""}}`;
    }
    case "Sup":
      return `^{${node.value !== undefined && node.value.trim() !== "" ? escapeLatex(node.value) : childrenOf(tree, node).map((k) => latexFor(tree, k)).join("")}}`;
    case "Sub":
      return `_{${node.value !== undefined && node.value.trim() !== "" ? escapeLatex(node.value) : childrenOf(tree, node).map((k) => latexFor(tree, k)).join("")}}`;
    case "Root":
      return `\\sqrt{${childrenOf(tree, node).map((k) => latexFor(tree, k)).join("") || escapeLatex(node.value ?? "")}}`;
    case "Func": {
      const name = node.value !== undefined && node.value.trim() !== ""
        ? `\\operatorname{${escapeLatex(node.value)}}`
        : "";
      return name + childrenOf(tree, node).map((k) => latexFor(tree, k)).join("");
    }
    case "Delim":
      return escapeLatex(node.value ?? "");
    case "Unit":
      return unitLatex(node.value ?? "");
    case "Vector": {
      const kids = childrenOf(tree, node);
      const base = node.value !== undefined && node.value.trim() !== ""
        ? escapeLatex(node.value)
        : kids.length > 0 ? latexFor(tree, kids[0]!) : "";
      const rest = node.value !== undefined && node.value.trim() !== "" ? kids : kids.slice(1);
      return `\\vec{${base}}` + rest.map((k) => latexFor(tree, k)).join("");
    }
    case "Greek": {
      const value = (node.value ?? "").trim();
      if (GREEK[value]) return `\\${value}`;
      if (GREEK_LATEX[value]) return `\\${GREEK_LATEX[value]}`;
      return `\\mathrm{${escapeLatex(value)}}`;
    }
    case "Charge":
      return `^{${escapeLatex(node.value ?? "")}}`;
    case "Arrow": {
      const arrow = ARROWS[(node.value ?? "").trim()] ?? ARROWS["->"]!;
      return arrow.latex + childrenOf(tree, node).map((k) => latexFor(tree, k)).join("");
    }
    case "State":
      return `\\mathrm{${escapeLatex(node.value ?? "")}}`;
    default: {
      const never: never = node.kind;
      throw new Error(`unhandled node kind: ${String(never)}`);
    }
  }
}

export function toLaTeX(tree: StaveTree, _options: ExportOptions = {}): string {
  const root = nodeOf(tree, tree.root);
  return root ? latexFor(tree, root) : "";
}

function plain(value: string): string {
  return value
    .replaceAll("<", " less than ")
    .replaceAll(">", " greater than ")
    .replace(/\s+/g, " ")
    .trim();
}

function orderedPacks(node: Node, r: Resolved): PackData[] {
  return [...r.packs].sort((a, b) => Number(b.id === node.pack) - Number(a.id === node.pack));
}

function symbolSpeech(node: Node, r: Resolved): string | undefined {
  const value = (node.value ?? "").trim();
  if (value === "") return undefined;
  for (const p of orderedPacks(node, r)) {
    const hit = (p.symbols ?? []).find(
      (s) => s.token === value && (s.kind === undefined || s.kind === node.kind),
    );
    if (hit !== undefined) return hit.speech;
  }
  return undefined;
}

function templateSpeech(node: Node, r: Resolved): string | undefined {
  const value = node.value ?? "";
  const override = r.speechTemplates[node.kind];
  if (override !== undefined) return override.replaceAll("{value}", value);
  for (const p of orderedPacks(node, r)) {
    const template = p.speechTemplates?.[node.kind];
    if (template !== undefined) return template.replaceAll("{value}", value);
  }
  return undefined;
}

/** Pack/override speech template as plain alt text, or undefined if none. */
function templateAlt(node: Node, r: Resolved): string | undefined {
  const template = templateSpeech(node, r);
  return template === undefined ? undefined : plain(template);
}

function scriptAlt(tree: StaveTree, node: Node, r: Resolved): string {
  const value = (node.value ?? "").trim();
  if (value !== "") return plain(value);
  return childrenOf(tree, node).map((k) => altFor(tree, k, r)).join(" ").replace(/\s+/g, " ").trim();
}

function altFor(tree: StaveTree, node: Node, r: Resolved): string {
  const kids = childrenOf(tree, node);
  const childText = kids.map((k) => altFor(tree, k, r)).join(" ").replace(/\s+/g, " ").trim();
  const value = (node.value ?? "").trim();
  switch (node.kind) {
    case "Row":
      return [value !== "" ? plain(value) : "", childText].filter(Boolean).join(" ").trim();
    case "Term": {
      const sup = kids.find((k) => k.kind === "Sup");
      const sub = kids.find((k) => k.kind === "Sub");
      const rest = kids.filter((k) => k !== sup && k !== sub);
      const base = value !== ""
        ? (symbolSpeech(node, r) ?? plain(value))
        : rest.length > 0 ? altFor(tree, rest[0]!, r) : "";
      const others = value !== "" ? rest : rest.slice(1);
      const scripts: string[] = [];
      if (sub) scripts.push(`subscript ${scriptAlt(tree, sub, r)}`.trim());
      if (sup) scripts.push(`to the power of ${scriptAlt(tree, sup, r)}`.trim());
      return [base, ...scripts, ...others.map((k) => altFor(tree, k, r))]
        .filter((part) => part !== "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
    }
    case "Op":
      return symbolSpeech(node, r) ?? templateAlt(node, r) ?? OP_SPEECH[value] ?? plain(value);
    case "Group":
      return `open paren ${childText} close paren`.replace(/\s+/g, " ").trim();
    case "Frac": {
      const num = kids[0] ? scriptAlt(tree, kids[0], r) : "";
      const den = kids[1] ? scriptAlt(tree, kids[1], r) : "";
      return `fraction numerator ${num} over denominator ${den} end fraction`.replace(/\s+/g, " ").trim();
    }
    case "Sup":
      return `superscript ${scriptAlt(tree, node, r)}`.replace(/\s+/g, " ").trim();
    case "Sub":
      return `subscript ${scriptAlt(tree, node, r)}`.replace(/\s+/g, " ").trim();
    case "Root": {
      const inner = childText !== "" ? childText : plain(value);
      return `square root of ${inner}`.replace(/\s+/g, " ").trim();
    }
    case "Func": {
      const name = value !== "" ? plain(value) : "function";
      return [`function ${name}`, childText].filter(Boolean).join(" of ").replace(/\s+/g, " ").trim();
    }
    case "Delim":
      return symbolSpeech(node, r) ?? templateAlt(node, r) ?? plain(value);
    case "Unit": {
      const speech = symbolSpeech(node, r);
      return speech !== undefined
        ? `unit ${speech}`.replace(/\s+/g, " ").trim()
        : templateAlt(node, r) ?? `unit ${plain(value)}`.trim();
    }
    case "Vector": {
      const base = value !== ""
        ? (symbolSpeech(node, r) ?? plain(value))
        : kids.length > 0 ? altFor(tree, kids[0]!, r) : "";
      const rest = value !== "" ? kids : kids.slice(1);
      return [`vector ${base}`.trim(), ...rest.map((k) => altFor(tree, k, r))]
        .filter((part) => part !== "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
    }
    case "Greek":
      return symbolSpeech(node, r) ?? templateAlt(node, r) ?? `greek ${plain(value)}`.trim();
    case "Charge":
      return symbolSpeech(node, r) ?? templateAlt(node, r) ?? `charge ${plain(value)}`.trim();
    case "Arrow":
      return symbolSpeech(node, r) ?? templateAlt(node, r) ?? ARROWS[value]?.speech ?? "arrow";
    case "State":
      return symbolSpeech(node, r) ?? templateAlt(node, r) ?? `state ${plain(value)}`.trim();
    default: {
      const never: never = node.kind;
      throw new Error(`unhandled node kind: ${String(never)}`);
    }
  }
}

export function toAltText(tree: StaveTree, options: ExportOptions = {}): string {
  const r = resolve(options);
  const root = nodeOf(tree, tree.root);
  if (!root) return "";
  let text = altFor(tree, root, r).replace(/\s+/g, " ").trim();
  if (text === "") return "";
  text = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

export function exportTree(tree: StaveTree, options: ExportOptions = {}): ExportBundle {
  return {
    mathml: toMathML(tree, options),
    latex: toLaTeX(tree, options),
    altText: toAltText(tree, options),
  };
}
