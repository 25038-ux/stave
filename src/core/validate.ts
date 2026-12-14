import { NODE_KINDS, type Node, type PackId, type StaveTree } from "./types";
import { nodeLabel } from "./labels";
import { findNode, validateTreeInvariants } from "./tree";
import { balanceReaction } from "./reaction";

/**
 * Stream A / typed validation. Warnings never block authoring. Structural
 * errors make a document not `ok`; simulation is disabled separately.
 */

export const PACK_IDS = ["algebra", "chem", "mech"] as const satisfies readonly PackId[];

export type ValidationSeverity = "error" | "warning";

export type ValidationIssue = {
  code: string;
  severity: ValidationSeverity;
  nodeId?: string;
  message: string;
  /** Same content, phrased for a non-blocking announcement. */
  accessibleMessage: string;
  meta?: Record<string, unknown>;
};

export type ValidationReport = {
  ok: boolean;
  canSimulate: boolean;
  issues: ValidationIssue[];
};

/**
 * One authored quantity: an optional sign, a number, then an optional unit tail
 * such as "kg" or "m/s\u00b2". `Number("5 kg")` is NaN, which used to turn a
 * plainly positive mass into "Mass must be greater than zero" and disable
 * simulation, so units are tolerated here. Anything containing a second number
 * ("1 + 2", "1/2", "5 m2") stays unreadable rather than being guessed at, and
 * a leading unicode minus (U+2212, U+FF0D) counts as a sign because that is
 * what a typed or pasted charge usually carries.
 */
const QUANTITY_RE = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)(.*)$/;

export function parseQuantity(raw: string | undefined | null): number | null {
  if (typeof raw !== "string") return null;
  const text = raw.replace(/\u2212|\uff0d/g, "-").trim();
  if (text === "") return null;
  const match = QUANTITY_RE.exec(text);
  if (!match) return null;
  const [, number, tail] = match;
  if (/\d/.test(tail)) return null;
  const parsed = Number(number);
  return Number.isFinite(parsed) ? parsed : null;
}

function numericValue(tree: StaveTree, nodeId: string): number | null {
  const node = findNode(tree, nodeId);
  if (!node) return null;
  return parseQuantity(node.value ?? (typeof node.meta?.magnitude === "number" ? String(node.meta.magnitude) : ""));
}

const KG_UNIT = /^kg$/i;

/**
 * Pass 82: the only way to be a mass was `meta.quantity === "mass"`, but no
 * authoring path writes that meta — palette insertion records only kind and
 * value — so `mech-mass-nonpositive` could not fire on a document a student
 * actually typed. Measured before this change: `0` + `kg` inserted from the
 * mechanics palette reported `canSimulate: true` with no issues, while a
 * hand-built tree with `meta.quantity: "mass"` reported the warning.
 * An authored `<number> kg` pair is the normal shape of a mass in this pack.
 * The reading stays deliberately conservative: the number must be a quantity
 * this module can read (a symbolic `m kg` states no magnitude), the unit must
 * be exactly `kg`, and a further unit in the same row (`kg m/s^2`) makes the
 * pair part of a composite quantity such as a force, not a lone mass.
 */
export type AuthoredMass = { nodeId: string; mass: number; text: string };

/** `<number> kg` as one text token, the shape a Term takes when it is edited. */
const KG_QUANTITY = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*kg$/i;

function kgQuantity(raw: string | undefined): { mass: number; text: string } | null {
  if (typeof raw !== "string") return null;
  const text = raw.replace(/\u2212|\uff0d/g, "-").trim();
  const match = KG_QUANTITY.exec(text);
  if (!match) return null;
  const mass = Number(match[1]);
  return Number.isFinite(mass) ? { mass, text: match[1] } : null;
}

/**
 * A sign written as its own palette symbol: `-`, `2 kg` inserted as three
 * nodes rather than typed into one Term value. The guard only read the Term's
 * text, so `m = - 2 kg` (Op minus, then Term 2, then Unit kg) reported a
 * positive mass and `canSimulate: true` (pass 130).
 */
const SIGN_OPS = /^[\-\u2212\uff0d]$/;

/** True when the child at `index` sits behind a *unary* minus Op. */
function unaryMinusBefore(tree: StaveTree, row: Node, index: number): boolean {
  if (index <= 0) return false;
  const sign = findNode(tree, row.children[index - 1]);
  if (!sign || sign.kind !== "Op" || !SIGN_OPS.test((sign.value ?? "").trim())) return false;
  const beforeSign = index >= 2 ? findNode(tree, row.children[index - 2]) : undefined;
  // Unary only at the start of the row or directly after another operator.
  // In `5 - 2 kg` the minus has an operand in front of it, so the 2 stays
  // positive: this is a subtraction, not a sign, and is deliberately not read.
  return beforeSign === undefined || beforeSign.kind === "Op";
}

/** Signed text for the warning, without doubling an existing sign. */
function signedText(raw: string, negative: boolean): string {
  const text = raw.trim();
  if (!negative) return text;
  return `-${text.replace(/^[+\-\u2212\uff0d]/, "")}`;
}

/**
 * Pass 246: exported so the physics studio reads exactly the mass the
 * mechanics validator guards. Sorted by node id, so both agree on which
 * mass comes first in a document that authors more than one.
 */
export function authoredMassQuantities(tree: StaveTree): AuthoredMass[] {
  return authoredMasses(tree);
}

function authoredMasses(tree: StaveTree): AuthoredMass[] {
  const found: AuthoredMass[] = [];
  const seen = new Set<string>();
  const add = (nodeId: string, mass: number, text: string): void => {
    if (seen.has(nodeId)) return;
    seen.add(nodeId);
    found.push({ nodeId, mass, text });
  };
  for (const id of Object.keys(tree.nodes).sort()) {
    const row = tree.nodes[id];
    for (let index = 0; index + 1 < row.children.length; index += 1) {
      const number = findNode(tree, row.children[index]);
      const unit = findNode(tree, row.children[index + 1]);
      if (!number || !unit) continue;
      if (number.kind !== "Term" || unit.kind !== "Unit") continue;
      if (!KG_UNIT.test((unit.value ?? "").trim())) continue;
      const afterId = row.children[index + 2];
      if (afterId !== undefined && findNode(tree, afterId)?.kind === "Unit") continue;
      // Already reported by the declared-quantity pass below; never warn twice.
      if (number.meta?.quantity === "mass" || unit.meta?.quantity === "mass") continue;
      const mass = parseQuantity(number.value);
      if (mass === null) continue;
      const negative = unaryMinusBefore(tree, row, index);
      add(number.id, negative ? -mass : mass, signedText(number.value ?? "", negative));
    }
  }
  // A single Term can carry the whole quantity ("0 kg") after a value edit.
  for (const id of Object.keys(tree.nodes).sort()) {
    const node = tree.nodes[id];
    if (node.kind !== "Term" || node.meta?.quantity === "mass") continue;
    const read = kgQuantity(node.value);
    if (!read) continue;
    const parent = node.parent ? findNode(tree, node.parent) : undefined;
    const index = parent ? parent.children.indexOf(id) : -1;
    const negative = parent !== undefined && index > 0 && unaryMinusBefore(tree, parent, index);
    add(node.id, negative ? -read.mass : read.mass, signedText(read.text, negative));
  }
  return found;
}

/**
 * Mechanics: a mass must be a finite number greater than zero to simulate.
 * A node carrying `meta.quantity === "mass"` counts (a Unit such as `kg`, or a
 * Term such as "0 kg"), and so does an authored `0 kg` pair (pass 82).
 * Authoring stays open; the issue is an accessible warning and `canSimulate`
 * turns false.
 */
export function validateMechanics(tree: StaveTree): ValidationReport {
  const issues: ValidationIssue[] = [];
  let canSimulate = true;
  const ids = Object.keys(tree.nodes).sort();
  for (const id of ids) {
    const node = tree.nodes[id];
    if (node.meta?.quantity !== "mass") continue;
    const mass = numericValue(tree, id);
    if (mass === null || mass <= 0) {
      canSimulate = false;
      issues.push({
        code: "mech-mass-nonpositive",
        severity: "warning",
        nodeId: id,
        message: "Mass must be a number greater than zero for simulation.",
        accessibleMessage:
          "Mass must be greater than zero to simulate. You can keep editing and fix the mass when ready.",
        meta: { canSimulate: false, quantity: "mass" },
      });
    }
  }
  for (const { nodeId, mass, text } of authoredMasses(tree)) {
    if (mass > 0) continue;
    canSimulate = false;
    issues.push({
      code: "mech-mass-nonpositive",
      severity: "warning",
      nodeId,
      message: `Mass ${text} kg must be a number greater than zero for simulation.`,
      accessibleMessage: `Mass ${text} kilograms must be greater than zero to simulate. You can keep editing and fix the mass when ready.`,
      meta: { canSimulate: false, quantity: "mass", authored: true },
    });
  }
  return { ok: true, canSimulate, issues };
}

function chargeOf(tree: StaveTree, id: string): number | null {
  const node = findNode(tree, id);
  if (!node || node.kind !== "Charge") return null;
  return numericValue(tree, id);
}

/**
 * Chemistry: sum the Charge nodes on the left and right groups. A document is
 * charge-balanced when the net charge of the equation is zero (left + right
 * totals cancel), which treats left +1 / right -1 as balanced and left +2 /
 * right -1 as unbalanced. Unbalanced charge is a warning; it never blocks
 * authoring or export.
 */
export function validateChemistry(tree: StaveTree): ValidationReport {
  const issues: ValidationIssue[] = [];
  const totals: Record<string, number> = { left: 0, right: 0 };
  const counts: Record<string, number> = { left: 0, right: 0 };
  for (const id of Object.keys(tree.nodes).sort()) {
    const node = tree.nodes[id];
    if (node.kind !== "Group") continue;
    const side = node.meta?.side;
    if (side !== "left" && side !== "right") continue;
    const stack = [...node.children];
    while (stack.length > 0) {
      const childId = stack.pop() as string;
      const child = findNode(tree, childId);
      if (!child) continue;
      const charge = chargeOf(tree, childId);
      if (charge !== null) {
        totals[side] += charge;
        counts[side] += 1;
      }
      stack.push(...child.children);
    }
  }
  const net = totals.left + totals.right;
  if ((counts.left > 0 || counts.right > 0) && net !== 0) {
    issues.push({
      code: "chem-charge-unbalanced",
      severity: "warning",
      message: `Charge is unbalanced: left ${totals.left}, right ${totals.right}, net ${net}.`,
      accessibleMessage:
        "Charge is unbalanced between the two sides. This is a warning; keep editing or export anyway.",
      meta: { left: totals.left, right: totals.right, net },
    });
  }
  return { ok: true, canSimulate: true, issues };
}

export function validateReactionBalance(tree: StaveTree): ValidationReport {
  const issues: ValidationIssue[] = [];
  const balance = balanceReaction(tree);
  if (balance && balance.mismatched.length > 0) {
    const left = balance.left;
    const right = balance.right;
    const detail = balance.mismatched
      .map((symbol) => `${symbol} left ${left[symbol] ?? 0}, right ${right[symbol] ?? 0}`)
      .join("; ");
    issues.push({
      code: "chem-reaction-unbalanced",
      severity: "warning",
      message: `Atoms are not balanced: ${detail}.`,
      accessibleMessage: `This reaction is not balanced. ${detail}. This is a warning; keep editing or export anyway.`,
      meta: { left, right, elements: balance.mismatched },
    });
  }
  return { ok: true, canSimulate: true, issues };
}

/** Mechanics units: warn when a declared dimension differs from the expected one. */
export function validateUnits(tree: StaveTree): ValidationReport {
  const issues: ValidationIssue[] = [];
  for (const id of Object.keys(tree.nodes).sort()) {
    const node = tree.nodes[id];
    if (node.kind !== "Unit") continue;
    const dimension = node.meta?.dimension;
    const expected = node.meta?.expectedDimension;
    if (typeof dimension !== "string" || typeof expected !== "string") continue;
    if (dimension === expected) continue;
    issues.push({
      code: "unit-dimension-mismatch",
      severity: "warning",
      nodeId: id,
      message: `Unit dimension ${dimension} does not match expected ${expected}.`,
      accessibleMessage: `Unit dimension ${dimension} differs from the expected ${expected}. This is a warning; you can keep editing.`,
      meta: { dimension, expectedDimension: expected },
    });
  }
  return { ok: true, canSimulate: true, issues };
}

/**
 * Engineering-notes correction for A2: arbitrary nesting cannot guarantee a
 * constant five-key path to every node, so the MVP publishes a maximum fixture
 * depth and announces (never silently blocks) documents that exceed it.
 */
export const DEMO_MAX_DEPTH = 4;

export function validateDepthBound(tree: StaveTree, maxDepth: number = DEMO_MAX_DEPTH): ValidationReport {
  const issues: ValidationIssue[] = [];
  // Pass 186: the ancestor walk below ran once per node with a fresh cycle set,
  // so cost grew with nodes x depth. A restored document is untrusted input -
  // localStorage accepts any depth - and a measured 1200-level chain spent
  // ~150 ms per keypress inside this loop alone (CDP profile of three
  // ArrowLeft presses: 457 ms self time), which made the editor unusable.
  // Distances are memoised instead, so a chain is walked once in total.
  // A walk that stops because it re-entered a node on its own path is a cycle,
  // not a root, so nothing on that path is memoised: cyclic documents keep
  // reporting exactly the depths they reported before this change.
  const depthOf = new Map<string, number>();
  for (const id of Object.keys(tree.nodes).sort()) {
    const seen = new Set<string>([id]);
    const chain: string[] = [];
    let depth = 0;
    let resolved = false;
    let current: string | undefined = tree.nodes[id]?.parent ?? undefined;
    while (current !== undefined && !seen.has(current)) {
      const known = depthOf.get(current);
      if (known !== undefined) {
        depth += 1 + known;
        resolved = true;
        break;
      }
      seen.add(current);
      chain.push(current);
      depth += 1;
      current = tree.nodes[current]?.parent ?? undefined;
    }
    if (current === undefined) resolved = true;
    if (resolved) {
      depthOf.set(id, depth);
      chain.forEach((ancestor, index) => {
        depthOf.set(ancestor, depth - (index + 1));
      });
    }
    if (depth > maxDepth) {
      issues.push({
        code: "depth-beyond-bound",
        severity: "warning",
        nodeId: id,
        message: `Node is at depth ${depth}, beyond the published bound of ${maxDepth}.`,
        accessibleMessage: `This node is deeper than the published navigation bound of ${maxDepth} levels. It is still reachable by direct search; deeper documents may need more cursor moves.`,
        meta: { depth, maxDepth },
      });
    }
  }
  return { ok: true, canSimulate: true, issues };
}

function usesPack(tree: StaveTree, pack: PackId): boolean {
  return Object.values(tree.nodes).some((node) => node.pack === pack);
}

/**
 * Full document report: structural errors first, then chemistry, mechanics and
 * unit warnings. `ok` ignores warnings so authoring is never blocked.
 */
/**
 * Structural completeness for positional operands. The tree invariants only
 * check links and order, so a Frac that lost a child still passed as "No
 * structural errors" while the exporter read the survivor as the numerator
 * and emitted an empty denominator. Editor removal now refuses to create this
 * shape, but a replaced or restored tree can still carry one, so report it and
 * give E a node to jump to. This is a warning: authoring stays open.
 */
export function validateFractionOperands(tree: StaveTree): ValidationReport {
  const issues: ValidationIssue[] = [];
  for (const id of Object.keys(tree.nodes).sort()) {
    const node = tree.nodes[id];
    if (node.kind !== "Frac" || node.children.length === 2) continue;
    const count = node.children.length;
    const message =
      count === 0
        ? "Fraction has no numerator or denominator; it needs both."
        : count === 1
          ? "Fraction has only one operand; it needs both a numerator and a denominator."
          : `Fraction has ${count} operands; only the first two are read as numerator and denominator.`;
    issues.push({
      code: "fraction-operands",
      severity: "warning",
      nodeId: id,
      message,
      accessibleMessage:
        "This fraction is incomplete: it needs exactly a numerator and a denominator. Press Escape to select the fraction, then rebuild it, or remove the whole fraction. You can keep editing.",
    });
  }
  return { ok: true, canSimulate: true, issues };
}

/**
 * Pass 103: two operand values that run together with no operation between them.
 *
 * Reproduced on the default quadratic: inserting a term beside a numerator put
 * the new value straight in front of the old one (`\frac{5}{1}` -> `\frac{75}{1}`),
 * and removing the `+` left a fraction ending in `1` next to a term `6`, which
 * every exporter emits as `\frac{5}{1}6`. In both cases the document read a
 * number the author never typed and `validateDocument` reported `issues: []`.
 *
 * Detection works on the *surface* of each node rather than on its stored
 * value, because a fraction has no value of its own yet still ends in a digit
 * (its denominator). Script children (`Sup`/`Sub`/`Charge`) are excluded
 * because they render raised or lowered, so `x^{2}` beside `3` is legible
 * while `1` beside `6` is not.
 *
 * The rule is deliberately narrow: only a digit directly followed by another
 * digit is reported. Implicit multiplication (`2x`, `x(5/1)`) stays silent.
 * Severity is a warning with a node for `E`: authoring stays open.
 */
export function validateOperandRuns(tree: StaveTree): ValidationReport {
  const issues: ValidationIssue[] = [];
  const SCRIPT_KINDS: readonly Node["kind"][] = ["Sup", "Sub", "Charge"];
  const edges = (node: Node, depth = 0): { head: string; tail: string } => {
    if (depth > 12) return { head: "", tail: "" };
    const kids = node.children
      .map((childId) => tree.nodes[childId])
      .filter((child): child is Node => !!child && !SCRIPT_KINDS.includes(child.kind));
    const value = node.value?.trim() ?? "";
    const head = value ? value.slice(0, 1) : kids.length ? edges(kids[0], depth + 1).head : "";
    const tail = kids.length ? edges(kids[kids.length - 1], depth + 1).tail : value ? value.slice(-1) : "";
    return { head, tail };
  };
  const isDigit = (text: string) => /^\d$/.test(text);
  const push = (left: Node, right: Node, leftDigit: string, rightDigit: string, separate: string): void => {
    issues.push({
      code: "operand-run-on",
      severity: "warning",
      nodeId: right.id,
      meta: { left: left.id, right: right.id, merged: `${leftDigit}${rightDigit}` },
      message: `${nodeLabel(left)} and ${nodeLabel(right)} touch with no operation between them; the ${leftDigit} and the ${rightDigit} are read and exported as ${leftDigit}${rightDigit}.`,
      accessibleMessage: `Two values, ${nodeLabel(left)} and ${nodeLabel(right)}, sit directly beside each other with no operation between them, so the ${leftDigit} before and the ${rightDigit} after are read and exported as one run-together number ${leftDigit}${rightDigit}. ${separate} You can keep editing.`,
    });
  };

  for (const id of Object.keys(tree.nodes).sort()) {
    const node = tree.nodes[id];
    const ownValue = node.value?.trim() ?? "";
    // Inside one term the node's own value is emitted before its children.
    if (node.kind === "Term" && /\d$/.test(ownValue)) {
      const child = node.children
        .map((childId) => tree.nodes[childId])
        .find((candidate) => candidate && !SCRIPT_KINDS.includes(candidate.kind));
      const childHead = child ? edges(child).head : "";
      if (child && isDigit(childHead)) {
        push(
          node,
          child,
          ownValue.slice(-1),
          childHead,
          "Press U to undo the insertion, or insert a fraction, root or group so the second value has its own slot.",
        );
      }
    }
    // Siblings are emitted in order, so a digit-ending surface directly before a
    // digit-starting one has no boundary in the output.
    if (!["Row", "Group", "Root", "Func"].includes(node.kind)) continue;
    const children = node.children
      .map((childId) => tree.nodes[childId])
      .filter((child): child is Node => !!child);
    for (let i = 0; i + 1 < children.length; i += 1) {
      const left = children[i];
      const right = children[i + 1];
      const tail = edges(left).tail;
      const head = edges(right).head;
      if (right.kind === "Op" || !isDigit(tail) || !isDigit(head)) continue;
      push(left, right, tail, head, "Press U to undo the removal, or insert an operator between them first.");
    }
  }
  return { ok: true, canSimulate: true, issues };
}

/**
 * Pass 120: an infix operator that lost one of its sides.
 *
 * Reproduced on the built demo: select the left row of the quadratic
 * (`x^2 - 5x + 6`) and press Delete twice. The root row was then left holding
 * `= 0`, `validateDocument` reported `issues: []`, and MathML, LaTeX and the
 * alt text all began with `=`, so the document read and exported an equation
 * with no left-hand side. `removeNode` refuses only the root and positional
 * operands, and no rule looked at whether an operator still had both sides.
 *
 * Detection is deliberately narrow. Only an operator that ends up as the
 * *last* child of a left-to-right surface (a guaranteed missing right operand)
 * or as the *first* child (a missing left operand) is reported, and a leading
 * `-`/`+` is exempt because students type one as a sign (`-5`) rather than as
 * a subtraction. A `Frac`'s children are positional, not ordered, so fractions
 * are read by `validateFractionOperands` instead.
 *
 * Severity is a warning with a node for `E`: authoring stays open.
 */
export function validateOperatorOperands(tree: StaveTree): ValidationReport {
  const issues: ValidationIssue[] = [];
  const ORDERED: readonly Node["kind"][] = ["Row", "Group", "Root", "Func"];
  const SIGNS = new Set(["-", "+", "\u2212", "\uff0b"]);
  for (const parentId of Object.keys(tree.nodes).sort()) {
    const parent = tree.nodes[parentId];
    if (!ORDERED.includes(parent.kind)) continue;
    const children = parent.children
      .map((childId) => tree.nodes[childId])
      .filter((child): child is Node => !!child);
    for (const [index, node] of children.entries()) {
      if (node.kind !== "Op") continue;
      const value = (node.value ?? "").trim();
      const missingLeft = index === 0 && !SIGNS.has(value);
      const missingRight = index === children.length - 1;
      if (!missingLeft && !missingRight) continue;
      const symbol = value || "operator";
      const message =
        missingLeft && missingRight
          ? `Operator ${symbol} has nothing on either side; it is exported on its own.`
          : missingLeft
            ? `Operator ${symbol} is first in its ${parent.kind === "Root" ? "root" : parent.kind.toLowerCase()}; it has no left operand and is exported first.`
            : `Operator ${symbol} is last in its ${parent.kind === "Root" ? "root" : parent.kind.toLowerCase()}; it has no right operand and is exported last.`;
      const side = missingLeft && missingRight ? "either" : missingLeft ? "left" : "right";
      const accessibleMessage =
        (missingLeft && missingRight
          ? `The ${nodeLabel(node)} has an expression on neither side.`
          : missingLeft
            ? `The ${nodeLabel(node)} has nothing before it on its left.`
            : `The ${nodeLabel(node)} has nothing after it on its right.`) +
        ` It is still read and exported as a bare ${symbol}, so the result is not the expression you meant. Press E to jump to the operator, insert the missing side beside it, or press U to undo the removal. You can keep editing.`;
      issues.push({
        code: "operator-operand",
        severity: "warning",
        nodeId: node.id,
        message,
        accessibleMessage,
        meta: { parent: parentId, side, operator: value },
      });
    }
  }
  return { ok: true, canSimulate: true, issues };
}

export function validateDocument(tree: StaveTree): ValidationReport {
  const issues: ValidationIssue[] = [];
  const invariants = validateTreeInvariants(tree);
  for (const error of invariants.errors) {
    issues.push({
      code: `tree-${error.code}`,
      severity: "error",
      nodeId: error.nodeId,
      message: `Tree ${error.code}: ${error.detail}.`,
      accessibleMessage: `Structure error: ${error.detail}. Fix this before export.`,
    });
  }
  issues.push(...validateFractionOperands(tree).issues);
  issues.push(...validateOperandRuns(tree).issues);
  issues.push(...validateOperatorOperands(tree).issues);
  issues.push(...validateDepthBound(tree).issues);
  if (usesPack(tree, "chem")) issues.push(...validateChemistry(tree).issues);
  if (usesPack(tree, "chem")) issues.push(...validateReactionBalance(tree).issues);
  if (usesPack(tree, "mech")) {
    issues.push(...validateMechanics(tree).issues);
    issues.push(...validateUnits(tree).issues);
  }
  const ok = issues.every((issue) => issue.severity !== "error");
  const canSimulate =
    !usesPack(tree, "mech") || validateMechanics(tree).canSimulate;
  return { ok, canSimulate, issues };
}

/** Data-only lexicon pack. Adding a pack must not add engine branches. */
export type PackSymbol = {
  token: string;
  speech: string;
  kind: string;
  hapticClass: string;
  meta?: Record<string, unknown>;
};

export type LexiconPack = {
  id: string;
  label: string;
  symbols: PackSymbol[];
  speechTemplates: Partial<Record<string, string>>;
  hapticClass: string;
  sonifyRelevance: { trend: boolean; precision: boolean };
};

export type PackIssueCode =
  | "pack-id"
  | "pack-symbols"
  | "pack-symbol"
  | "pack-speech-template"
  | "pack-haptic-class"
  | "pack-sonify";

export type PackIssue = { code: PackIssueCode; message: string; path?: string };
export type PackValidation = { ok: boolean; pack?: LexiconPack; issues: PackIssue[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Validate one pack from JSON. The three built-in packs must cover all sixteen
 * node kinds; an additional data-only pack may cover a subset. Invalid input
 * yields typed issues instead of throwing.
 */
export function validatePack(input: unknown): PackValidation {
  const issues: PackIssue[] = [];
  if (!isRecord(input)) {
    return { ok: false, issues: [{ code: "pack-id", message: "Pack must be an object." }] };
  }
  const id = input.id;
  if (!isNonEmptyString(id)) {
    issues.push({ code: "pack-id", message: "Pack id must be a non-empty string." });
  }
  const label = input.label;
  if (!isNonEmptyString(label)) {
    issues.push({ code: "pack-id", message: "Pack label must be a non-empty string." });
  }

  const symbols: PackSymbol[] = [];
  if (!Array.isArray(input.symbols) || input.symbols.length === 0) {
    issues.push({ code: "pack-symbols", message: "Pack symbols must be a non-empty array." });
  } else {
    input.symbols.forEach((entry, index) => {
      const path = `symbols[${index}]`;
      if (!isRecord(entry)) {
        issues.push({ code: "pack-symbol", message: `${path} must be an object.`, path });
        return;
      }
      const validKind = isNonEmptyString(entry.kind) && (NODE_KINDS as readonly string[]).includes(entry.kind);
      if (!isNonEmptyString(entry.token) || !isNonEmptyString(entry.speech) || !validKind || !isNonEmptyString(entry.hapticClass)) {
        issues.push({
          code: "pack-symbol",
          message: `${path} needs token, speech, a valid kind and hapticClass.`,
          path,
        });
        return;
      }
      symbols.push({
        token: entry.token as string,
        speech: entry.speech as string,
        kind: entry.kind as string,
        hapticClass: entry.hapticClass as string,
        ...(isRecord(entry.meta) ? { meta: entry.meta } : {}),
      });
    });
  }

  const templates: Partial<Record<string, string>> = {};
  if (!isRecord(input.speechTemplates)) {
    issues.push({ code: "pack-speech-template", message: "speechTemplates must be an object." });
  } else {
    for (const [kind, text] of Object.entries(input.speechTemplates)) {
      if (!(NODE_KINDS as readonly string[]).includes(kind) || !isNonEmptyString(text)) {
        issues.push({
          code: "pack-speech-template",
          message: `Invalid speech template for ${kind}.`,
          path: `speechTemplates.${kind}`,
        });
        continue;
      }
      templates[kind] = text;
    }
    const builtIn = isNonEmptyString(id) && (PACK_IDS as readonly string[]).includes(id);
    if (builtIn) {
      for (const kind of NODE_KINDS) {
        if (!isNonEmptyString(templates[kind])) {
          issues.push({
            code: "pack-speech-template",
            message: `Built-in pack ${id} is missing the ${kind} template.`,
            path: `speechTemplates.${kind}`,
          });
        }
      }
    }
  }

  if (!isNonEmptyString(input.hapticClass)) {
    issues.push({ code: "pack-haptic-class", message: "Pack hapticClass must be a non-empty string." });
  }
  const sonify = input.sonifyRelevance;
  const validSonify = isRecord(sonify) && typeof sonify.trend === "boolean" && typeof sonify.precision === "boolean";
  if (!validSonify) {
    issues.push({ code: "pack-sonify", message: "sonifyRelevance needs boolean trend and precision." });
  }

  if (issues.length > 0) return { ok: false, issues };
  const relevance = sonify as { trend: boolean; precision: boolean };
  const pack: LexiconPack = {
    id: id as string,
    label: label as string,
    symbols,
    speechTemplates: templates,
    hapticClass: input.hapticClass as string,
    sonifyRelevance: { trend: relevance.trend, precision: relevance.precision },
  };
  return { ok: true, pack, issues };
}
