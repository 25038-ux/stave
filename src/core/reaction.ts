import type { Node, StaveTree } from "./types";
import { findNode } from "./tree";

/**
 * Element-count check for a chemistry equation. This is deliberately a small,
 * offline parser: it reads the visible text of the reaction row (Term values,
 * optional subscripts, coefficients) and counts atoms on each side of the
 * arrow. Anything it cannot read with confidence returns null, so an unusual
 * but legitimate notation never produces a false "unbalanced" warning.
 */

export type ElementCounts = Record<string, number>;

export type ReactionBalance = {
  left: ElementCounts;
  right: ElementCounts;
  /** Element symbols whose left and right counts differ, sorted. */
  mismatched: string[];
};

const ELEMENTS = new Set(
  (
    "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni " +
    "Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I " +
    "Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt " +
    "Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr " +
    "Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og"
  ).split(" "),
);

const SUBSCRIPT_RE = /^\d+$/;
const COEFFICIENT_RE = /^(\d+)/;
const ELEMENT_UNIT_RE = /^(?:[A-Z][a-z]?\d*)+$/;

/** Read a script node's text: its own value first, then a single child Term. */
function scalarText(tree: StaveTree, node: Node): string | null {
  const own = (node.value ?? "").trim();
  if (own !== "") return own;
  if (node.children.length !== 1) return null;
  const only = findNode(tree, node.children[0]!);
  if (!only || only.kind !== "Term") return null;
  const child = (only.value ?? "").trim();
  return child === "" ? null : child;
}

/**
 * A Term's formula unit: its base text plus an optional subscript count.
 *
 * Pass 213: exported for the chemistry studio panel, which names each species
 * in the reaction from the same reader the atom counter uses, so the panel can
 * never describe a species the counter did not read.
 */
export function formulaUnit(tree: StaveTree, term: Node): string | null {
  const base = (term.value ?? "").trim();
  if (base === "") return null;
  let subText = "";
  let seenSub = false;
  for (const childId of term.children) {
    const child = findNode(tree, childId);
    if (!child) continue;
    if (child.kind === "Sub") {
      if (seenSub) return null; // two subscripts: ambiguous, do not judge
      seenSub = true;
      const text = scalarText(tree, child);
      if (text === null || !SUBSCRIPT_RE.test(text)) return null;
      subText = text;
    } else if (child.kind === "Sup") {
      // A superscript can be a charge or an isotope; neither is an atom count.
      return null;
    }
  }
  return base + subText;
}

/**
 * Atom tally for one species text ("2H2" -> {H: 4}). Pass 213: exported so the
 * chemistry studio shows exactly the per-species numbers the balance check
 * summed; a second parser would let the panel and the warning disagree.
 */
export function parseSpeciesCounts(raw: string): ElementCounts | null {
  const text = raw.replace(/\s+/g, "");
  if (text === "") return null;
  let rest = text;
  let coefficient = 1;
  const coefficientMatch = COEFFICIENT_RE.exec(text);
  if (coefficientMatch) {
    const digits = coefficientMatch[1]!;
    if (digits.length > 1 && digits.startsWith("0")) return null;
    coefficient = Number(digits);
    if (!Number.isSafeInteger(coefficient) || coefficient < 1) return null;
    rest = text.slice(digits.length);
  }
  if (rest === "" || !ELEMENT_UNIT_RE.test(rest)) return null;
  const atoms: ElementCounts = {};
  const tokenRe = /([A-Z][a-z]?)(\d*)/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(rest)) !== null) {
    const symbol = match[1]!;
    if (!ELEMENTS.has(symbol)) return null;
    const digits = match[2]!;
    if (digits.length > 1 && digits.startsWith("0")) return null;
    const count = digits === "" ? 1 : Number(digits);
    if (!Number.isSafeInteger(count) || count < 1) return null;
    atoms[symbol] = (atoms[symbol] ?? 0) + count * coefficient;
  }
  return Object.keys(atoms).length > 0 ? atoms : null;
}

/**
 * Flatten a row into visible node order, descending into plain grouping rows.
 * Pass 213: shared with the chemistry studio so a species run is grouped by the
 * same rule that splits it for the atom counter.
 */
export function walkRow(tree: StaveTree, rowId: string, emit: (node: Node) => void): void {
  const row = findNode(tree, rowId);
  if (!row) return;
  for (const childId of row.children) {
    const child = findNode(tree, childId);
    if (!child) continue;
    if (child.kind === "Row" || child.kind === "Group") {
      walkRow(tree, child.id, emit);
      continue;
    }
    emit(child);
  }
}

/**
 * Balance a reaction row. Returns null when the document is not a readable
 * one-arrow reaction (no arrow, an "=" equation, a fraction/root/superscript,
 * an unknown element symbol, ...).
 */
export function balanceReaction(tree: StaveTree): ReactionBalance | null {
  const root = findNode(tree, tree.root);
  if (!root) return null;

  const sides: string[][] = [[], []];
  let current: string[] = [];
  let side = 0;
  let sawArrow = false;
  let unreadable = false;

  const finishSpecies = () => {
    const text = current.join("");
    current = [];
    if (text !== "") sides[side]!.push(text);
  };

  walkRow(tree, root.id, (node) => {
    if (unreadable) return;
    switch (node.kind) {
      case "Term": {
        const unit = formulaUnit(tree, node);
        if (unit === null) {
          unreadable = true;
          return;
        }
        current.push(unit);
        return;
      }
      case "Op": {
        const value = (node.value ?? "").trim();
        if (value !== "+") {
          unreadable = true;
          return;
        }
        finishSpecies();
        return;
      }
      case "Arrow": {
        finishSpecies();
        if (sawArrow) {
          unreadable = true;
          return;
        }
        sawArrow = true;
        side = 1;
        return;
      }
      // States, units and charges describe the species without changing atoms.
      case "State":
      case "Unit":
      case "Charge":
      case "Delim":
        return;
      default:
        unreadable = true;
    }
  });

  if (unreadable || !sawArrow) return null;
  finishSpecies();
  if (sides[0]!.length === 0 || sides[1]!.length === 0) return null;

  const tally = (species: string[]): ElementCounts | null => {
    const counts: ElementCounts = {};
    for (const text of species) {
      const atoms = parseSpeciesCounts(text);
      if (atoms === null) return null;
      for (const [symbol, count] of Object.entries(atoms)) {
        counts[symbol] = (counts[symbol] ?? 0) + count;
      }
    }
    return counts;
  };

  const left = tally(sides[0]!);
  const right = tally(sides[1]!);
  if (left === null || right === null) return null;

  const symbols = [...new Set([...Object.keys(left), ...Object.keys(right)])].sort();
  const mismatched = symbols.filter((symbol) => (left[symbol] ?? 0) !== (right[symbol] ?? 0));
  return { left, right, mismatched };
}
