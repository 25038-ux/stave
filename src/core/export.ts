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
  "<": "\\textless{}", ">": "\\textgreater{}", "|": "\\textbar{}",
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
  "\u2264": "is less than or equal to", "\u2265": "is greater than or equal to",
  "\u2260": "is not equal to", "\u00b1": "plus or minus", "\u00b7": "times",
  "\u221e": "infinity",
};

/**
 * Characters that need words inside a longer author value.
 *
 * `OP_SPEECH` only covers a value that *is* one operator; a term authored as
 * "0 \u2264 x" is a single value, and read the comparison glyph verbatim.
 * The words here are deliberately shorter than the operator forms ("less than
 * or equal to", not "is less than or equal to") because they sit inside a
 * phrase rather than standing alone.
 */
const INLINE_SPEECH: Record<string, string> = {
  "<": " less than ", ">": " greater than ", "\u2264": " less than or equal to ",
  "\u2265": " greater than or equal to ", "\u2260": " not equal to ",
  "\u00b1": " plus or minus ", "\u00b7": " times ", "\u221e": " infinity ",
};

const OP_LATEX: Record<string, string> = {
  "\u00d7": "\\times", "\u00f7": "\\div", "\u2264": "\\leq", "\u2265": "\\geq",
  "\u2260": "\\neq", "\u00b1": "\\pm", "\u00b7": "\\cdot", "\u2212": "-",
  "\u221e": "\\infty", "\u2211": "\\sum", "\u222b": "\\int",
  "<": "\\lt", ">": "\\gt",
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

/**
 * Runs of one kind, with decimal points kept inside the number.
 *
 * A serialised "9.81" used to become <mn>9</mn><mo>.</mo><mn>81</mn>: the
 * period is an operator to a MathML renderer, so it gets operator spacing and
 * the coefficient reads "9 . 81". A "." or "," only joins the number when it
 * sits between two digits, so "a.b" and "1," stay literal.
 */
function runs(value: string): Run[] {
  const out: Run[] = [];
  const chars = [...value];
  chars.forEach((ch, index) => {
    const betweenDigits = /[0-9]/.test(chars[index - 1] ?? "") && /[0-9]/.test(chars[index + 1] ?? "");
    const decimal = (ch === "." || ch === ",") && betweenDigits;
    const type: Run["type"] = decimal || /[0-9]/.test(ch) ? "digits" : /[A-Za-z]/.test(ch) ? "letters" : "other";
    const last = out[out.length - 1];
    if (last && last.type === type) last.text += ch;
    else out.push({ type, text: ch });
  });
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
    return `<mo>${escapeXml(run.text.trim())}</mo>`;
  }).join("");
}

function unitTokenMathML(token: string): string {
  return runs(token).map((run) => {
    if (run.text.trim() === "") return "<mspace width=\"0.25em\"/>";
    if (run.type === "digits") return `<mn>${escapeXml(run.text)}</mn>`;
    if (run.type === "other") return `<mo>${escapeXml(run.text.trim())}</mo>`;
    return `<mi mathvariant="normal">${escapeXml(run.text)}</mi>`;
  }).join("") || EMPTY;
}

/** One factor of a unit side, e.g. "kg" of "kg m^2", with its own exponent. */
type UnitFactor = { text: string; exponent?: string };

/** `*`, `\u00b7` and `\u00d7` are multiplication signs, not factors of their own. */
function isTimesSign(factor: UnitFactor): boolean {
  return /^[*\u00b7\u00d7]$/.test(factor.text);
}

/** True when a factor is nothing but closing brackets, e.g. the ")" of "(m s^2)". */
function isClosingBracket(factor: UnitFactor): boolean {
  return /^[)\]}]+$/.test(factor.text);
}

/**
 * Drop the closing brackets of a script that no visible opening bracket matches,
 * e.g. the ")" left in the exponent of "(s^-1)^2". Speech must not read a
 * grouping character as a factor.
 */
function dropUnmatchedClosers(text: string): string {
  let depth = 0;
  let out = "";
  for (const ch of text) {
    if ("([{".includes(ch)) {
      depth += 1;
      out += ch;
    } else if (")]}".includes(ch)) {
      if (depth === 0) continue;
      depth -= 1;
      out += ch;
    } else out += ch;
  }
  return out;
}

/** Nesting balance of a script: negative means it closes a group opened outside it. */
function bracketBalance(text: string): number {
  let depth = 0;
  for (const ch of text) {
    if ("([{".includes(ch)) depth += 1;
    else if (")]}".includes(ch)) depth -= 1;
  }
  return depth;
}

/**
 * Read the text written after a caret as an exponent.
 *
 * Two things a pasted or typed unit routinely gets wrong are fixed here rather
 * than left to each serialiser, so markup and speech can never disagree:
 *
 * - a typographic minus (`\u2212`) or fullwidth sign (`\uff0d`, `\uff0b`) is
 *   the same sign as `-`/`+`. `validate.ts` already normalises those characters
 *   when it reads a value, and TeX does not accept U+2212 in math mode, so
 *   "s^\u22121" now exports as `^{-1}` and speaks "minus 1" instead of writing
 *   the raw glyph into the export and the raw caret into the alt text.
 * - a caret with no base at the start of the exponent (`"m^^2"`) had nothing to
 *   raise, so it is dropped instead of becoming an exponent that starts with a
 *   caret.
 */
function normalizeExponent(text: string): string {
  return text
    .trim()
    .replace(/^\^+/, "")
    .replace(/[\u2212\uff0d]/g, "-")
    .replace(/\uff0b/g, "+");
}

/**
 * Split a unit side into factors, each carrying the exponent written after it.
 *
 * The caret used to be located once per side, so everything after the first one
 * became the exponent of the factor just before it: "kg m^2 s^2" serialised as
 * metres to the power of "2 s^2", and its LaTeX exponent contained a caret
 * (`\mathrm{m}^{2 s\^{}2}`), which TeX reads as a text-mode accent. Every factor
 * now carries its own exponent, the reading the spoken form already had.
 *
 * Juxtaposition ("kg m") and an explicit `*`, `\u00b7` or `\u00d7` are both
 * multiplication; the sign is kept so export writes back what the author typed.
 * An exponent binds to the factor it follows, including across a sign:
 * "kg*m^2" is kg times m squared, not (kg*m) squared. A caret with no factor
 * before it has no base, so it cannot form a script and is dropped. A factor
 * already carrying an exponent keeps the first one: a later caret-only token
 * ("m^2 ^3") has no base of its own and must not silently replace what was
 * written, which used to export "m^2 ^3" as "m cubed".
 */
function unitFactors(side: string): UnitFactor[] {
  const factors: UnitFactor[] = [];
  const push = (text: string) => {
    if (text !== "") factors.push({ text });
  };
  for (const token of splitTopLevel(side.trim(), (ch) => /\s/.test(ch))
    .map((token) => token.trim())
    .filter((token) => token !== "")) {
    const caret = token.indexOf("^");
    const head = caret === -1 ? token : token.slice(0, caret);
    let exponent = caret === -1 ? "" : normalizeExponent(token.slice(caret + 1));
    for (const piece of head.split(/([*\u00b7\u00d7])/).filter((piece) => piece !== "")) {
      push(piece);
    }
    // A bracket written after an exponent closes the bracketed group rather
    // than joining the exponent: "(m s^2)" used to raise the ")" as part of
    // the power ("\mathrm{(m s}^{2)}", which TeX typesets as a superscript
    // "2)"), and its group never closed.
    const trailing: string[] = [];
    while (exponent !== "" && ")]}".includes(exponent[exponent.length - 1]!) &&
      bracketBalance(exponent) < 0) {
      trailing.unshift(exponent[exponent.length - 1]!);
      exponent = exponent.slice(0, -1).trimEnd();
    }
    const host = factors.length - 1;
    if (exponent !== "" && host >= 0 && factors[host]!.exponent === undefined) {
      factors[host] = { text: factors[host]!.text, exponent };
    }
    for (const piece of trailing) push(piece);
  }
  return factors;
}

/**
 * One script, e.g. "2" or "2^3".
 *
 * A caret inside an exponent is still a script: "m^2^3" nests as m to the 2 to
 * the 3 rather than exporting the second caret as `<mo>^</mo>` (MathML) and
 * `\^{}` (LaTeX's text-mode accent, which typesets no superscript at all). One
 * level is not enough to hold what a unit may say, so the exponent is read the
 * same way as the side it came from.
 */
function scriptMathML(text: string): string {
  const caret = text.indexOf("^");
  if (caret === -1) return mathmlTokens(text);
  const base = text.slice(0, caret);
  const exponent = normalizeExponent(text.slice(caret + 1));
  if (exponent === "") return mathmlTokens(base);
  return `<msup>${groupRow(mathmlTokens(base))}${groupRow(scriptMathML(exponent))}</msup>`;
}

/** LaTeX twin of `scriptMathML`: the same nesting, escaped once per level. */
function scriptLatex(text: string): string {
  const caret = text.indexOf("^");
  if (caret === -1) return escapeLatex(text);
  const base = text.slice(0, caret);
  const exponent = normalizeExponent(text.slice(caret + 1));
  if (exponent === "") return escapeLatex(base);
  return `${escapeLatex(base)}^{${scriptLatex(exponent)}}`;
}

/**
 * One side of a unit, e.g. "kg m^2".
 *
 * The exponent belongs to the token it follows, not to the whole side: "kg m^2"
 * is kilograms times metres squared. Grouping the base into one mrow kept the
 * msup at two children but claimed (kg m)^2 instead.
 */
function unitSideMathML(side: string): string {
  const factors = unitFactors(side);
  if (factors.length === 0) return EMPTY;
  let out = "";
  factors.forEach((factor, index) => {
    const previous = factors[index - 1];
    // A written-out multiplication already carries its own operator spacing,
    // and a closing bracket hugs the group it closes.
    if (previous && !isTimesSign(factor) && !isTimesSign(previous) && !isClosingBracket(factor)) {
      out += "<mspace width=\"0.25em\"/>";
    }
    if (isTimesSign(factor)) {
      out += `<mo>${escapeXml(factor.text)}</mo>`;
      return;
    }
    const base = unitTokenMathML(factor.text);
    out += factor.exponent === undefined
      ? base
      : `<msup>${groupRow(base)}${groupRow(scriptMathML(factor.exponent))}</msup>`;
  });
  return out || EMPTY;
}

/**
 * Split text on a separator that only counts outside brackets.
 *
 * A unit is written as one line of text, so a `/` inside a bracketed group is
 * part of that group, not the unit's own division: the fractional exponent in
 * "m^(1/2)" used to be cut in half, exporting `\frac{\mathrm{m}^{(1}}{\mathrm{2)}}`
 * (an unbalanced exponent with the closing parenthesis left outside it) and
 * MathML that read m to the (1 over 2). The same scan keeps a bracketed group
 * whole when factors are split on whitespace, so "m^(1 / 2)" is one factor with
 * one exponent instead of three fragments.
 */
function splitTopLevel(text: string, isSeparator: (ch: string) => boolean): string[] {
  const parts: string[] = [];
  let current = "";
  let depth = 0;
  for (const ch of text) {
    if (ch === "(" || ch === "[" || ch === "{") depth += 1;
    else if (ch === ")" || ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
    if (depth === 0 && isSeparator(ch)) {
      parts.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  parts.push(current);
  return parts;
}

/**
 * Split an authored unit into numerator and denominator sides.
 *
 * Division is read left-associatively, the same order the spoken form already
 * used: "J/mol/K" is (J/mol)/K, joules per mole per kelvin -- not J/(mol/K).
 * Empty sides are typos rather than factors, so "kg/" and "kg//s" never become
 * a fraction with a blank divisor ("kg", "kg/s"). A blank numerator is kept:
 * "/s" is an unstated numerator, not a plain "s".
 */
function unitSides(value: string): string[] {
  return splitTopLevel(value, (ch) => ch === "/")
    .filter((side, index) => index === 0 || side.trim() !== "");
}

function unitMathML(value: string): string {
  const sides = unitSides(value);
  if (sides.length === 1) return unitSideMathML(sides[0]!);
  // mfrac takes exactly two children, so each multi-token side becomes one mrow:
  // "kg m^2/s^2" is (kg m^2) over (s^2), never a four-argument fraction. A third
  // side nests one level further instead of becoming a "/" inside the divisor.
  let out = `<mfrac>${groupRow(unitSideMathML(sides[0]!))}${groupRow(unitSideMathML(sides[1]!))}</mfrac>`;
  for (const side of sides.slice(2)) out = `<mfrac>${out}${groupRow(unitSideMathML(side))}</mfrac>`;
  return out;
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

/**
 * Count the elements that are direct children of a fragment.
 *
 * `mathmlTokens` turns one author value into a *sequence* of elements, so
 * "2x^2" is `<mn>2</mn><mi>x</mi><mn>2</mn>`. Script elements (msup, msub,
 * msubsup, mover) and mfrac take exactly two children; a sequence handed to
 * them drops every element after the second.
 */
function topLevelCount(fragment: string): number {
  let depth = 0;
  let count = 0;
  for (const match of fragment.matchAll(/<(\/?)([A-Za-z][\w-]*)[^>]*?(\/?)>/g)) {
    if (match[3] === "/") {
      if (depth === 0) count += 1;
      continue;
    }
    if (match[1] === "/") {
      if (depth > 0) depth -= 1;
      continue;
    }
    if (depth === 0) count += 1;
    depth += 1;
  }
  return count;
}

/** Wraps a multi-element sequence in one mrow so a script slot stays arity 2. */
function groupRow(fragment: string): string {
  return topLevelCount(fragment) <= 1 ? fragment : `<mrow>${fragment}</mrow>`;
}

/**
 * Split a fragment into everything before its final top-level element and that
 * element itself. Text never appears outside an element in this serialiser.
 */
function splitLastTopLevel(fragment: string): { prefix: string; last: string } {
  let depth = 0;
  let start = 0;
  let end = fragment.length;
  for (const match of fragment.matchAll(/<(\/?)([A-Za-z][\w-]*)[^>]*?(\/?)>/g)) {
    const index = match.index ?? 0;
    const stop = index + match[0].length;
    if (match[3] === "/") {
      if (depth === 0) {
        start = index;
        end = stop;
      }
      continue;
    }
    if (match[1] === "/") {
      if (depth > 0) depth -= 1;
      if (depth === 0) end = stop;
      continue;
    }
    if (depth === 0) start = index;
    depth += 1;
  }
  return { prefix: fragment.slice(0, start), last: fragment.slice(start, end) };
}

/**
 * Attach a script to the last token of a base that serialised to more than one
 * element, so msup/msub/msubsup keep exactly two/three children.
 *
 * `Term "2x"` with an attached `Sup "2"` used to emit
 * `<msup><mn>2</mn><mi>x</mi><mn>2</mn></msup>`: three children, one of which
 * MathML ignores. The exponent belongs to the token it follows, so the prefix
 * stays a coefficient and only the last element is scripted -- the same binding
 * the LaTeX path already produced (`2x^{2}`).
 */
function scriptOnLastElement(base: string, tag: string, scripts: string): string {
  const { prefix, last } = splitLastTopLevel(base);
  return `${prefix}<${tag}>${last}${scripts}</${tag}>`;
}

/** Split "x^2 + 1" into base, script and remainder so carets become real scripts. */
function splitScript(value: string): { base: string; marker: string; script: string; rest: string } | undefined {
  const i = value.search(/[\^_]/);
  if (i <= 0) return undefined;
  const base = value.slice(0, i);
  const marker = value[i]!;
  const after = value.slice(i + 1);
  const braced = /^\s*\{([^}]*)\}/.exec(after);
  const script = braced ? braced[1]! : (after.trim().slice(0, 1) ?? "");
  const rest = braced ? after.slice(braced[0].length) : after.trim().slice(script.length);
  if (base.trim() === "" || script === "") return undefined;
  // Only a genuinely scripted token counts: "a_b%c" is literal text, not a subscript.
  if (!braced && rest !== "" && !/^[\s+\-=<>),;:.]/.test(rest)) return undefined;
  return { base, marker, script, rest };
}

/**
 * True when a token sits in the chemistry pack.
 *
 * `node.pack` is set on the nodes the editor creates, but a tree built by hand
 * (or a nested node copied between rows) can leave it on the root only, so the
 * check walks up to the nearest ancestor that names a pack.
 */
function isChemToken(tree: StaveTree, node: Node): boolean {
  let current: Node | undefined = node;
  for (let guard = 0; current !== undefined && guard < 256; guard += 1) {
    if (current.pack === "chem") return true;
    current = current.parent === null ? undefined : nodeOf(tree, current.parent);
  }
  return false;
}

/**
 * Chemistry letters, as MathML.
 *
 * An element symbol is a name, not a variable: it is upright on the math
 * surface (`.m-token` sets no italic) and upright in `\mathrm` units, so
 * `<mi>H</mi>` alone exported an italic hydrogen that no chemistry text sets
 * and that disagreed with the LaTeX this same tree produced.
 */
function chemTokensMathML(value: string): string {
  if (value.trim() === "") return EMPTY;
  return runs(value).map((run) => {
    if (run.type === "digits") return `<mn>${escapeXml(run.text)}</mn>`;
    if (run.type === "letters") return `<mi mathvariant="normal">${escapeXml(run.text)}</mi>`;
    if (run.text.trim() === "") return "<mspace width=\"0.25em\"/>";
    return `<mo>${escapeXml(run.text.trim())}</mo>`;
  }).join("");
}

/** Chemistry letters, as LaTeX: `\mathrm{Na}`, never a product N·a. */
function chemLatex(value: string): string {
  return runs(value).map((run) =>
    run.type === "letters" ? `\\mathrm{${escapeLatex(run.text)}}` : escapeLatex(run.text),
  ).join("");
}

function mathmlForValue(value: string, chem = false): string {
  const tokens = chem ? chemTokensMathML : mathmlTokens;
  const parts = splitScript(value);
  if (!parts) return tokens(value);
  const tag = parts.marker === "^" ? "msup" : "msub";
  const tail = parts.rest.trim() === "" ? "" : tokens(parts.rest);
  // Both slots are single children: `2x^2` or `x^{a b}` otherwise emit an
  // msup with three or four children, which MathML does not define.
  return `<${tag}>${groupRow(tokens(parts.base))}${groupRow(tokens(parts.script))}</${tag}>${tail}`;
}

function latexForValue(value: string, chem = false): string {
  const escape = chem ? chemLatex : escapeLatex;
  const parts = splitScript(value);
  if (!parts) return escape(value);
  const script = parts.marker === "^" ? "^{" : "_{";
  const tail = parts.rest.trim() === "" ? "" : escape(parts.rest);
  return `${escape(parts.base)}${script}${escape(parts.script)}}${tail}`;
}

function scriptContent(node: Node, tree: StaveTree): string {
  if (node.value !== undefined && node.value.trim() !== "") return groupRow(mathmlTokens(node.value));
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
    ? mathmlForValue(node.value, isChemToken(tree, node))
    : rest.length > 0 ? mathmlFor(tree, rest[0]) : EMPTY;
  const others = node.value !== undefined && node.value.trim() !== "" ? rest : rest.slice(1);
  let core = base;
  if (sup && sub) {
    core = scriptOnLastElement(
      base,
      "msubsup",
      `${scriptContent(sub, tree)}${scriptContent(sup, tree)}`,
    );
  } else if (sup) {
    core = scriptOnLastElement(base, "msup", scriptContent(sup, tree));
  } else if (sub) {
    core = scriptOnLastElement(base, "msub", scriptContent(sub, tree));
  }
  if (charge) core = `<msup><mrow>${core}</mrow>${groupRow(chargeScript(charge, tree))}</msup>`;
  return wrap("mrow", core + others.map((k) => mathmlFor(tree, k)).join(""), node);
}

function mathmlForVector(tree: StaveTree, node: Node): string {
  const kids = childrenOf(tree, node);
  const base = node.value !== undefined && node.value.trim() !== ""
    ? mathmlForValue(node.value)
    : kids.length > 0 ? mathmlFor(tree, kids[0]) : EMPTY;
  const rest = node.value !== undefined && node.value.trim() !== "" ? kids : kids.slice(1);
  // mover takes two children: a vector coefficient ("2v") is one mrow base, the
  // arrow the overscript. Without the wrap the arrow became a third child and
  // was dropped, while LaTeX already grouped it (\vec{2v}).
  return wrap("mrow", `<mover>${groupRow(base)}<mo stretchy="true">&#x2192;</mo></mover>` +
    rest.map((k) => mathmlFor(tree, k)).join(""), node);
}

function mathmlForCharge(node: Node): string {
  const script = chargeScript(node, { root: node.id, nodes: { [node.id]: node } });
  return `<msup>${EMPTY}${groupRow(script)}</msup>`;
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
      const value = (node.value ?? "").trim();
      return wrap("mi", escapeXml(GREEK[value] ?? value), node);
    }
    case "Charge":
      return wrap("mrow", mathmlForCharge(node), node);
    case "Arrow": {
      const arrow = ARROWS[(node.value ?? "").trim()] ?? ARROWS["->"]!;
      return wrap("mrow", `<mo stretchy="true">${arrow.mathml}</mo>`, node);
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
  const factors = unitFactors(side);
  if (factors.length === 0) return "\\mathrm{}";
  // Math mode drops the space in "\\mathrm{kg m}", so the factors are joined
  // explicitly and each exponent stays on the factor it was written against.
  let out = "";
  factors.forEach((factor, index) => {
    const previous = factors[index - 1];
    if (previous && !isTimesSign(factor) && !isTimesSign(previous) && !isClosingBracket(factor)) out += "\\,";
    if (isTimesSign(factor)) {
      out += escapeLatex(factor.text);
      return;
    }
    const base = `\\mathrm{${escapeLatex(factor.text)}}`;
    out += factor.exponent === undefined ? base : `${base}^{${scriptLatex(factor.exponent)}}`;
  });
  return out;
}

function unitLatex(value: string): string {
  const sides = unitSides(value);
  if (sides.length === 1) return unitSideLatex(sides[0]!);
  // Same left-associative reading as unitMathML: each extra side divides the
  // running value, so "J/mol/K" is \frac{\frac{J}{mol}}{K}.
  let out = `\\frac{${unitSideLatex(sides[0]!)}}{${unitSideLatex(sides[1]!)}}`;
  for (const side of sides.slice(2)) out = `\\frac{${out}}{${unitSideLatex(side)}}`;
  return out;
}

function latexScriptInner(tree: StaveTree, node: Node): string {
  const value = node.value ?? "";
  return value.trim() !== ""
    ? escapeLatex(value)
    : joinLatex(childrenOf(tree, node).map((k) => latexFor(tree, k)));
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

/**
 * Join serialised LaTeX fragments without changing what they mean.
 *
 * TeX reads a control word as the longest run of letters, so a command emitted
 * immediately before a letter-led fragment is swallowed into it: term "x", op
 * "≤", term "y" serialised to `x\leqy`, an undefined control sequence. The
 * boundary cannot be recovered from the finished string (`\leqy` is itself one
 * maximal control word), so it is fixed where the fragments meet. A space after
 * a control word is discarded by TeX, so spacing is unchanged, and a digit
 * already terminates the word, so `\rightarrow2` keeps its exact text.
 */
function joinLatex(parts: string[]): string {
  let out = "";
  for (const part of parts) {
    if (out !== "" && /\\[A-Za-z]+$/.test(out) && /^[A-Za-z]/.test(part)) out += " ";
    out += part;
  }
  return out;
}

function latexFor(tree: StaveTree, node: Node): string {
  switch (node.kind) {
    case "Row": {
      const own = node.value !== undefined && node.value.trim() !== "" ? escapeLatex(node.value) : "";
      return joinLatex([own, ...childrenOf(tree, node).map((k) => latexFor(tree, k))]);
    }
    case "Term": {
      const value = node.value ?? "";
      const kids = childrenOf(tree, node);
      const sup = kids.find((k) => k.kind === "Sup");
      const sub = kids.find((k) => k.kind === "Sub");
      const charge = kids.find((k) => k.kind === "Charge");
      const rest = kids.filter((k) => k !== sup && k !== sub && k !== charge);
      const base = value.trim() !== ""
        ? latexForValue(value, isChemToken(tree, node))
        : rest.length > 0 ? latexFor(tree, rest[0]!) : "";
      const others = value.trim() !== "" ? rest : rest.slice(1);
      const chargeTex = charge ? `^{${escapeLatex((charge.value ?? "").trim())}}` : "";
      return joinLatex([base + latexScripts(tree, node) + chargeTex,
        ...others.map((k) => latexFor(tree, k))]);
    }
    case "Op": {
      const value = node.value ?? "";
      const command = OP_LATEX[value];
      return command === undefined ? escapeLatex(value) : command;
    }
    case "Group":
      return `\\left(${joinLatex(childrenOf(tree, node).map((k) => latexFor(tree, k)))}\\right)`;
    case "Frac": {
      const kids = childrenOf(tree, node);
      return `\\frac{${kids[0] ? latexFor(tree, kids[0]) : ""}}{${kids[1] ? latexFor(tree, kids[1]) : ""}}`;
    }
    case "Sup":
      return `^{${node.value !== undefined && node.value.trim() !== "" ? escapeLatex(node.value) : joinLatex(childrenOf(tree, node).map((k) => latexFor(tree, k)))}}`;
    case "Sub":
      return `_{${node.value !== undefined && node.value.trim() !== "" ? escapeLatex(node.value) : joinLatex(childrenOf(tree, node).map((k) => latexFor(tree, k)))}}`;
    case "Root":
      return `\\sqrt{${joinLatex(childrenOf(tree, node).map((k) => latexFor(tree, k))) || escapeLatex(node.value ?? "")}}`;
    case "Func": {
      // \\mathrm, not \\operatorname: a plain LaTeX article preamble has no
      // amsmath, and an undefined control sequence is a hard compile error.
      const name = node.value !== undefined && node.value.trim() !== ""
        ? `\\mathrm{${escapeLatex(node.value)}}\\,`
        : "";
      return name + joinLatex(childrenOf(tree, node).map((k) => latexFor(tree, k)));
    }
    case "Delim":
      return escapeLatex(node.value ?? "");
    case "Unit":
      return unitLatex(node.value ?? "");
    case "Vector": {
      const kids = childrenOf(tree, node);
      const base = node.value !== undefined && node.value.trim() !== ""
        ? latexForValue(node.value)
        : kids.length > 0 ? latexFor(tree, kids[0]!) : "";
      const rest = node.value !== undefined && node.value.trim() !== "" ? kids : kids.slice(1);
      return joinLatex([`\\vec{${base}}`, ...rest.map((k) => latexFor(tree, k))]);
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
      return joinLatex([arrow.latex,
        ...childrenOf(tree, node).map((k) => latexFor(tree, k))]);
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

/** "squared" and "cubed" keep their short forms; anything else is spelled out. */
function powerWords(n: string, sign?: string): string {
  if (sign !== undefined) return ` to the power of ${sign === "-" ? "minus" : "plus"} ${n} `;
  if (n === "2") return " squared ";
  if (n === "3") return " cubed ";
  return ` to the power of ${n} `;
}

/** Spoken form for caret/backslash text that has no pack speech of its own. */
function speakScripts(value: string): string {
  return value
    .replace(/\\([A-Za-z]+)/g, " $1 ")
    // The number is kept together: "m^0.5" read as "0 .5" splits one value.
    // A bracketed exponent is grouped only to keep its own division together,
    // so its brackets are not spoken: "m^(1/2)" is "m to the power of 1 over 2".
    .replace(/\^\s*\(([^()]*)\)/g, (_m, inner: string) =>
      ` to the power of ${inner.replace(/\//g, " over ").trim()} `)
    .replace(/\^\s*\{?\s*([+-])?\s*([0-9]+(?:[.,][0-9]+)?)\s*\}?/g, (_m, sign: string | undefined, n: string) =>
      powerWords(n, sign))
    .replace(/\^\s*\{?\s*([A-Za-z]+)\s*\}?/g, " to the power of $1 ")
    .replace(/_\s*\{?\s*([A-Za-z0-9]+)\s*\}?/g, " sub $1 ");
}

function plain(value: string): string {
  return [...speakScripts(value)]
    .map((ch) => INLINE_SPEECH[ch] ?? ch)
    .join("")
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

/** "kg m^2/s" -> "kg times m squared per s": juxtaposition is multiplication. */
function unitWords(value: string): string {
  return unitSides(value)
    .map((side) => {
      const words: string[] = [];
      for (const factor of unitFactors(side)) {
        // A written "*" says the same "times" juxtaposition implies, so the
        // spoken form is identical either way and never says it twice. Each
        // exponent is spoken with the factor it belongs to, never with the
        // whole side, so "s^-1" is not read as a build script.
        if (isTimesSign(factor)) continue;
        // Brackets group the unit, they are not factors: "kg/(m s^2)" is
        // "kg per m s squared", not "kg per (m s squared times )".
        const text = factor.text.replace(/^[([{]+/, "").replace(/[)\]}]$/, "");
        if (text.trim() === "") continue;
        const exponent =
          factor.exponent === undefined ? "" : `^${dropUnmatchedClosers(factor.exponent)}`;
        if (words.length > 0) words.push("times");
        words.push(speakScripts(`${text}${exponent}`).trim());
      }
      return words.join(" ");
    })
    .join(" per ");
}

/** Pack/override speech template as plain alt text, or undefined if none. */
function templateAlt(node: Node, r: Resolved): string | undefined {
  const template = templateSpeech(node, r);
  return template === undefined ? undefined : plain(template);
}

function scriptAlt(tree: StaveTree, node: Node, r: Resolved): string {
  // A Sup/Sub words itself *through* scriptAlt ("superscript ..."), so
  // recursing into altFor for those two containers would loop. Every other
  // container must keep its own boundary words: joining a nested fraction's
  // children read `numerator 1 x` for (1/x), which is the ambiguity this
  // linear form exists to remove (measured, Pass 50).
  if (node.kind !== "Sup" && node.kind !== "Sub") return altFor(tree, node, r);
  const value = (node.value ?? "").trim();
  if (value !== "") return plain(value);
  return childrenOf(tree, node).map((k) => altFor(tree, k, r)).join(" ").replace(/\s+/g, " ").trim();
}

function altFor(tree: StaveTree, node: Node, r: Resolved): string {
  const kids = childrenOf(tree, node);
  // Lazy, memoised per call: only the containers that read every child at once
  // (Row, Group, Root, Func) need the joined text. Computing it eagerly for
  // every node linearised each child twice per nesting level — once here and
  // once inside scriptAlt — so alt text grew as 2^depth: a 16-level document
  // took 65 ms and a 20-level one 1.6 s, on a keystroke path (review-90).
  let cachedChildText: string | undefined;
  const childText = (): string => {
    if (cachedChildText === undefined) {
      cachedChildText = kids.map((k) => altFor(tree, k, r)).join(" ").replace(/\s+/g, " ").trim();
    }
    return cachedChildText;
  };
  const value = (node.value ?? "").trim();
  switch (node.kind) {
    case "Row":
      return [value !== "" ? plain(value) : "", childText()].filter(Boolean).join(" ").trim();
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
      return `open paren ${childText()} close paren`.replace(/\s+/g, " ").trim();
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
      const inner = childText() !== "" ? childText() : plain(value);
      return `square root of ${inner}`.replace(/\s+/g, " ").trim();
    }
    case "Func": {
      const name = value !== "" ? plain(value) : "function";
      return [`function ${name}`, childText()].filter(Boolean).join(" of ").replace(/\s+/g, " ").trim();
    }
    case "Delim":
      return symbolSpeech(node, r) ?? templateAlt(node, r) ?? plain(value);
    case "Unit": {
      const speech = symbolSpeech(node, r);
      if (speech !== undefined) return `unit ${speech}`.replace(/\s+/g, " ").trim();
      // Pack templates say "unit {value}", so the value itself must be spoken:
      // "kg m^2" is a product and reads as (kg m) squared without "times".
      const template = templateSpeech(node, r);
      if (template !== undefined) {
        // templateSpeech has already put the raw value into the template, so the
        // spoken replacement targets that text (an empty value would match everywhere).
        const spoken = value === "" ? template : template.replaceAll(value, unitWords(value));
        return plain(spoken).replace(/\s+/g, " ").trim();
      }
      return `unit ${plain(unitWords(value))}`.replace(/\s+/g, " ").trim();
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
    case "Arrow": {
      const said = symbolSpeech(node, r) ?? templateAlt(node, r) ?? ARROWS[value]?.speech ?? "arrow";
      // A bare arrow has no operands, so a trailing connector would dangle.
      return kids.length === 0 ? said.replace(/\s+(with|and|to|of|in)$/i, "").trim() : said;
    }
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

/**
 * Canonical linear reading of one subtree, using the same boundaries as the
 * whole-document alt text: "fraction numerator ... over denominator ... end
 * fraction", "open paren ... close paren", "square root of ...".
 *
 * Unlike `toAltText` this is a fragment, not a sentence: it is not capitalised
 * and gets no trailing full stop, because it is embedded after a lead-in. The
 * wording is shared with the export (`altFor`), so a part reading can never
 * drift from the alt text of the document that contains it. A missing node id
 * yields "" rather than inventing content.
 */
export function toSubtreeAltText(
  tree: StaveTree,
  nodeId: string,
  options: ExportOptions = {},
): string {
  const node = nodeOf(tree, nodeId);
  if (!node) return "";
  return altFor(tree, node, resolve(options)).replace(/\s+/g, " ").trim();
}

export function exportTree(tree: StaveTree, options: ExportOptions = {}): ExportBundle {
  return {
    mathml: toMathML(tree, options),
    latex: toLaTeX(tree, options),
    altText: toAltText(tree, options),
  };
}

/**
 * Export one subtree as a standalone bundle: the same serialisers, pack options
 * and display setting as `exportTree`, rooted at `nodeId` instead of `tree.root`.
 *
 * A part export is the natural handoff for a single edited fraction: the
 * document keeps its own full export, and the receiving document gets exactly
 * the selected maths with a well-formed single `<math>` root. The alt text is
 * the shared fragment from `toSubtreeAltText` (no added capital or full stop),
 * so a part reading cannot drift from the document reading that contains it.
 * A missing id returns `null` rather than an empty or invented export.
 */
export function exportSubtree(
  tree: StaveTree,
  nodeId: string,
  options: ExportOptions = {},
): ExportBundle | null {
  const node = nodeOf(tree, nodeId);
  if (!node) return null;
  const r = resolve(options);
  return {
    mathml: `<math xmlns="${MATHML_NS}" display="${r.display}">${mathmlFor(tree, node)}</math>`,
    latex: latexFor(tree, node),
    altText: altFor(tree, node, r).replace(/\s+/g, " ").trim(),
  };
}
