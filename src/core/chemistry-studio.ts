import type { Node, StaveTree } from "./types";
import { findNode } from "./tree";
import type { ReactionBalance } from "./reaction";
import { balanceReaction, formulaUnit, parseSpeciesCounts, walkRow } from "./reaction";
import { elementNameFor } from "./elements";

/**
 * Pass 213: the data behind the chemistry studio panel on the main Chemistry
 * view.
 *
 * Before this, the reaction's atom counts were only visible in two places: the
 * `#balance-readout` line inside the inspector's Document actions, and whatever
 * the `chem-reaction-unbalanced` warning happened to say. Both are away from
 * the equation, both are one line, and neither offers an edit: a student who
 * saw "H left 4, right 2" still had to select the product term, press F, retype
 * its whole value and commit. This module turns the same tree into per-species
 * rows with an editable coefficient, per-side element counts, and one
 * actionable sentence per mismatched element, so the feedback and the edit sit
 * together.
 *
 * Everything here is derived from the shipped readers:
 * `balanceReaction` (counts and the mismatch list), `formulaUnit` (species
 * text), `parseSpeciesCounts` (per-species atoms) and `walkRow` (side
 * splitting). Nothing is re-derived locally, so the panel cannot claim a
 * species or a count the warning would deny, and a document the counter refuses
 * (a two-arrow row, a superscript, an unknown symbol) is refused here too.
 *
 * Not a claim of correctness beyond that reader: the panel shows whole-number
 * coefficients only, does not propose a balanced set, and does not draw
 * molecular geometry. It reports what the author wrote.
 */

export const CHEMISTRY_STUDIO = {
  /**
   * Largest coefficient the stepper will write. The atom reader handles longer
   * numbers, but two digits keeps the row readable at 320px and matches how
   * coefficients are taught; the refusal names the limit instead of clipping.
   */
  maxCoefficient: 99,
  /** Mismatched elements given their own sentence before the rest are summed. */
  maxGuidance: 3,
} as const;

export type ChemistrySide = "reactant" | "product";

export type ChemistrySpecies = {
  /** Node the coefficient lives on: the first Term of the species run. */
  nodeId: string;
  side: ChemistrySide;
  /** 1-based position on its side, so two species never share a label. */
  position: number;
  /** Value of that Term as written ("2H"), so the stepper can rewrite it. */
  value: string;
  /** Whole-number coefficient as written; 1 when the author wrote none. */
  coefficient: number;
  /** Formula without the coefficient ("H2"). */
  formula: string;
  /** Display form with subscript digits ("2H₂"). */
  label: string;
  /** Atoms in one molecule of this species, in written order ("H2O" -> 2 H, 1 O). */
  atoms: { symbol: string; count: number }[];
};

export type ChemistryAtomRow = {
  symbol: string;
  left: number;
  right: number;
  balanced: boolean;
};

export type ChemistryStudio = {
  /** The reaction as the panel reads it: "2H₂ + O₂ → 2H₂O". */
  equation: string;
  species: ChemistrySpecies[];
  atoms: ChemistryAtomRow[];
  balanced: boolean;
  mismatched: string[];
  /** Short visible verdict for the panel heading. */
  verdict: string;
  /** One actionable sentence per mismatched element, or one when balanced. */
  guidance: string[];
};

/** Shown in place of the counts when the document is not a readable reaction. */
export const CHEMISTRY_STUDIO_REFUSAL =
  "No atom counts to compare: this document is not a one-arrow reaction. Put reactants, an arrow, then products, or load the chemistry example.";

/** Short form of the refusal, for the verdict line. */
export const CHEMISTRY_STUDIO_REFUSAL_VERDICT = "Not a readable reaction";

const ARROW_GLYPH = "→";
const SUBSCRIPT_DIGITS = "₀₁₂₃₄₅₆₇₈₉";

/** "H2O" -> "H₂O": every digit after the coefficient is a subscript here. */
export function subscriptText(text: string): string {
  return text.replace(/\d/g, (digit) => SUBSCRIPT_DIGITS[Number(digit)] ?? digit);
}

function coefficientSplit(value: string): { coefficient: number; rest: string } | null {
  const text = value.trim();
  if (text === "") return null;
  const match = /^(\d+)/.exec(text);
  if (!match) return { coefficient: 1, rest: text };
  const digits = match[1]!;
  const coefficient = Number(digits);
  if (!Number.isSafeInteger(coefficient) || coefficient < 1) return null;
  return { coefficient, rest: text.slice(digits.length) };
}

function sideLabel(side: ChemistrySide): string {
  return side === "reactant" ? "reactant" : "product";
}

/** "the reactant H₂" / "the product 2H₂O": a species named by what it is. */
export function speciesPhrase(species: ChemistrySpecies): string {
  return `${sideLabel(species.side)} ${species.label}`;
}

/**
 * Splits one species run into its editable parts. Returns null when the joined
 * text is not something the atom counter could read, which keeps a coefficient
 * stepper off a row whose numbers are unknown.
 */
function speciesFromRun(
  tree: StaveTree,
  termIds: readonly string[],
  side: ChemistrySide,
  position: number,
): ChemistrySpecies | null {
  const units: string[] = [];
  for (const id of termIds) {
    const term = findNode(tree, id);
    if (!term) return null;
    const unit = formulaUnit(tree, term);
    if (unit === null) return null;
    units.push(unit);
  }
  const text = units.join("");
  const split = coefficientSplit(text);
  if (!split) return null;
  // The composition of one molecule, so the row can say "2 H, 1 O" next to
  // "coefficient 2" instead of mixing the two scales.
  const counts = parseSpeciesCounts(split.rest);
  if (!counts) return null;
  const atoms = Object.entries(counts).map(([symbol, count]) => ({ symbol, count }));
  const first = findNode(tree, termIds[0]!);
  return {
    nodeId: termIds[0]!,
    side,
    position,
    value: (first?.value ?? "").trim(),
    coefficient: split.coefficient,
    formula: split.rest,
    // Only the formula is subscripted: the coefficient is a normal digit, so
    // "2H₂" cannot be misread as a species of subscript 2 hydrogen.
    label:
      split.coefficient === 1
        ? subscriptText(split.rest)
        : `${split.coefficient}${subscriptText(split.rest)}`,
    atoms,
  };
}

/**
 * Every species in the row, in written order, with the side it sits on. Returns
 * null for anything the balance reader refuses, using the same node rules.
 */
export function chemistrySpecies(tree: StaveTree): ChemistrySpecies[] | null {
  const root = findNode(tree, tree.root);
  if (!root) return null;

  const species: ChemistrySpecies[] = [];
  let run: string[] = [];
  let side: ChemistrySide = "reactant";
  let position = 1;
  let sawArrow = false;
  let unreadable = false;

  const finish = (): void => {
    if (run.length === 0) return;
    const built = speciesFromRun(tree, run, side, position);
    run = [];
    if (!built) {
      unreadable = true;
      return;
    }
    species.push(built);
    position += 1;
  };

  walkRow(tree, root.id, (node: Node) => {
    if (unreadable) return;
    switch (node.kind) {
      case "Term":
        run.push(node.id);
        return;
      case "Op": {
        if ((node.value ?? "").trim() !== "+") {
          unreadable = true;
          return;
        }
        finish();
        return;
      }
      case "Arrow": {
        finish();
        if (sawArrow) {
          unreadable = true;
          return;
        }
        sawArrow = true;
        side = "product";
        position = 1;
        return;
      }
      // States, units, charges and delimiters describe a species without
      // changing which atoms it contains; the counter ignores them too.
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
  finish();
  if (unreadable) return null;
  if (!species.some((entry) => entry.side === "reactant")) return null;
  if (!species.some((entry) => entry.side === "product")) return null;
  return species;
}

function atomRows(balance: ReactionBalance): ChemistryAtomRow[] {
  const symbols = [...new Set([...Object.keys(balance.left), ...Object.keys(balance.right)])].sort();
  return symbols.map((symbol) => {
    const left = balance.left[symbol] ?? 0;
    const right = balance.right[symbol] ?? 0;
    return { symbol, left, right, balanced: left === right };
  });
}

function equationText(species: readonly ChemistrySpecies[]): string {
  const reactants = species.filter((entry) => entry.side === "reactant");
  const products = species.filter((entry) => entry.side === "product");
  return `${reactants.map((entry) => entry.label).join(" + ")} ${ARROW_GLYPH} ${products
    .map((entry) => entry.label)
    .join(" + ")}`;
}

/**
 * The actionable line for one mismatched element.
 *
 * It states both counts, names the side that is short, names the species there
 * that carries the element (so the coefficient to raise is unambiguous), and
 * warns that a coefficient scales every element in the species. It does not
 * claim the named edit balances the equation: only the next count can say that.
 */
export function fixHint(
  row: ChemistryAtomRow,
  species: readonly ChemistrySpecies[],
): string {
  const shortSide: ChemistrySide = row.left > row.right ? "product" : "reactant";
  const gap = Math.abs(row.left - row.right);
  const carrier = species.find(
    (entry) => entry.side === shortSide && entry.atoms.some((atom) => atom.symbol === row.symbol),
  );
  const counts = `${row.left} on the left, ${row.right} on the right`;
  if (!carrier) {
    return `${row.symbol} does not balance: ${counts}. Add ${gap} more ${row.symbol} on the ${sideLabel(
      shortSide,
    )} side.`;
  }
  return `${row.symbol} does not balance: ${counts}. Raise the coefficient of ${carrier.label} on the ${sideLabel(
    shortSide,
  )} side; every element in a species scales with its coefficient, so recheck the others after the change.`;
}

/**
 * Builds the studio model for a document, or null when the balance reader
 * refuses it. Pure: the same tree always yields the same rows and sentences.
 */
export function chemistryStudioFor(tree: StaveTree): ChemistryStudio | null {
  const balance = balanceReaction(tree);
  if (!balance) return null;
  const species = chemistrySpecies(tree);
  if (!species) return null;

  const atoms = atomRows(balance);
  const balanced = balance.mismatched.length === 0;
  const verdict = balanced
    ? `Balanced · ${atoms.length} element${atoms.length === 1 ? "" : "s"} equal on both sides`
    : `Not balanced · ${balance.mismatched.length} of ${atoms.length} element${
        atoms.length === 1 ? "" : "s"
      } differ`;

  const guidance = balanced
    ? [
        `Every element balances: ${equationText(species)}. Change a coefficient to watch both counts move, or press B to hear them.`,
      ]
    : balance.mismatched.slice(0, CHEMISTRY_STUDIO.maxGuidance).flatMap((symbol) => {
        const row = atoms.find((entry) => entry.symbol === symbol);
        return row ? [fixHint(row, species)] : [];
      });

  const extra = balance.mismatched.length - guidance.length;
  if (!balanced && extra > 0) {
    guidance.push(
      `${extra} more element${extra === 1 ? "" : "s"} also differ${extra === 1 ? "s" : ""}: ${balance.mismatched
        .slice(CHEMISTRY_STUDIO.maxGuidance)
        .join(", ")}.`,
    );
  }

  return {
    equation: equationText(species),
    species,
    atoms,
    balanced,
    mismatched: balance.mismatched,
    verdict,
    guidance,
  };
}

export type CoefficientStep =
  | { ok: true; value: string; next: number }
  | { ok: false; reason: "min" | "max" | "unreadable" };

/**
 * The next term value when a species' coefficient steps by `delta`.
 *
 * Writes into the Term's existing value, so the edit goes through the shipped
 * `set-value` reducer: it is undoable, announced once, and re-validated like a
 * typed value. A coefficient of one is written implicitly ("H2", not "1H2"),
 * which is the notation the chemistry example already uses. The old value is
 * rebuilt from the species, never from a stored copy, so a stepper can only
 * ever move a coefficient the tree actually holds.
 */
export function stepCoefficient(species: ChemistrySpecies, delta: 1 | -1): CoefficientStep {
  const next = species.coefficient + delta;
  if (next < 1) return { ok: false, reason: "min" };
  if (next > CHEMISTRY_STUDIO.maxCoefficient) return { ok: false, reason: "max" };
  // Rebuild from the Term's own text, not from the species: a formula can span
  // several Terms ("2H" + "2" + "O" for 2H2O), and writing the whole formula
  // into the first one would duplicate the digits the later Terms still hold.
  const split = coefficientSplit(species.value);
  if (!split || split.rest === "") return { ok: false, reason: "unreadable" };
  const value = next === 1 ? split.rest : `${next}${split.rest}`;
  if (value.trim() === species.value) return { ok: false, reason: "unreadable" };
  return { ok: true, value, next };
}

/** One sentence for a stepper that refused, naming the limit it hit. */
export function coefficientRefusal(species: ChemistrySpecies, reason: "min" | "max" | "unreadable"): string {
  const label = speciesPhrase(species);
  if (reason === "min") {
    return `${label} already has the smallest coefficient, 1, so it was not lowered. Press F to type a value.`;
  }
  if (reason === "max") {
    return `${label} is at the largest coefficient this panel steps, ${CHEMISTRY_STUDIO.maxCoefficient}. Press F to type a value.`;
  }
  return `${label} has no coefficient this panel can step. Press F to type a value.`;
}

/**
 * Pass 241: a per-species atom map, the geometry the studio was missing.
 *
 * The panel could already say "H 6, 4, differs by 2"; a reader who was counting
 * atoms still had to hold the coefficient multiplication in their head, and a
 * sighted reader had no picture of how many atoms a species actually brings.
 * This draws one small square per atom, in written element order, inside a
 * deterministic grid, so raising a coefficient visibly grows the map and the
 * change is countable without arithmetic.
 *
 * Honest limits: the flat tree records species text, not bonds or 3D
 * structure, so no bond is ever drawn and no geometry is invented. The squares
 * are a composition map. The spoken text says so, and every cell carries the
 * element symbol so the map never depends on colour.
 */
export const CHEMISTRY_MAP = {
  /** Most cells drawn for one species; a bigger count is summarised, not clipped silently. */
  maxCells: 48,
  /** Cells per row, so a full map stays countable in a narrow column. */
  maxColumns: 8,
} as const;

export type MoleculeMapAtom = {
  /** 1-based position among the drawn atoms, in written element order. */
  index: number;
  symbol: string;
  /** Spoken element name from the frozen lexicon, or the symbol when absent. */
  name: string;
  /** 1-based column in the drawn grid. */
  column: number;
  /** 1-based row in the drawn grid. */
  row: number;
};

export type MoleculeMap = {
  label: string;
  /** Cells to draw, at most `CHEMISTRY_MAP.maxCells`. */
  atoms: MoleculeMapAtom[];
  /** "4 hydrogen, 2 oxygen": atoms this species brings, coefficient applied. */
  composition: string;
  /** Atoms in one molecule, before the coefficient. */
  perMolecule: string;
  groups: { symbol: string; name: string; count: number }[];
  /** Atoms the reaction holds; larger than `atoms.length` when the map is capped. */
  total: number;
  columns: number;
  /** One sentence naming the counts and stating that nothing shows bonds. */
  summary: string;
};

function countText(groups: readonly { count: number; name: string }[]): string {
  if (groups.length === 0) return "no atoms";
  return groups.map((group) => `${group.count} ${group.name}`).join(", ");
}

/**
 * Builds the atom map for one species. Pure: the same species always yields the
 * same cells, so the map can be diffed in tests and cannot drift from the row
 * it belongs to.
 */
export function moleculeMap(species: ChemistrySpecies): MoleculeMap {
  const groups = species.atoms.map((atom) => ({
    symbol: atom.symbol,
    name: elementNameFor(atom.symbol) ?? atom.symbol,
    count: atom.count * species.coefficient,
  }));
  const perMoleculeGroups = species.atoms.map((atom) => ({
    symbol: atom.symbol,
    name: elementNameFor(atom.symbol) ?? atom.symbol,
    count: atom.count,
  }));
  const total = groups.reduce((sum, group) => sum + group.count, 0);
  const drawn = Math.min(total, CHEMISTRY_MAP.maxCells);
  const columns = Math.max(1, Math.min(CHEMISTRY_MAP.maxColumns, drawn));

  const atoms: MoleculeMapAtom[] = [];
  for (const group of groups) {
    for (let taken = 0; taken < group.count && atoms.length < drawn; taken += 1) {
      const index = atoms.length;
      atoms.push({
        index: index + 1,
        symbol: group.symbol,
        name: group.name,
        column: (index % columns) + 1,
        row: Math.floor(index / columns) + 1,
      });
    }
  }

  const composition = countText(groups);
  const perMolecule = countText(perMoleculeGroups);
  const opening =
    species.coefficient === 1
      ? `${species.label} is one molecule: ${perMolecule}.`
      : `${species.label} in this reaction is ${species.coefficient} molecules of ${subscriptText(
          species.formula,
        )}: ${composition}.`;
  const capped = total > drawn ? ` The map draws the first ${drawn} of ${total} atoms.` : "";
  return {
    label: species.label,
    atoms,
    composition,
    perMolecule,
    groups,
    total,
    columns,
    summary: `${opening}${capped} Squares mark atoms; no bonds are drawn.`,
  };
}

/**
 * Pass 249: the drawn atom map is a spatial surface, not an image. These two
 * helpers keep its keyboard model and spoken cell names out of the DOM layer,
 * so the geometry a reader hears cannot drift from the grid the renderer draws.
 *
 * `target` is a 1-based atom index, or null when the key would leave the grid.
 * Arrows do not wrap: moving right on the last cell of a row stays there, and
 * moving down from the last row stays there, so a reader can build a stable
 * row/column picture. Home/End go to the first/last atom named in the help text.
 */
export function moleculeMapFocusTarget(
  count: number,
  columns: number,
  index: number,
  key: string,
): number | null {
  if (count <= 0 || index < 1 || index > count) return null;
  if (key === "Home") return 1;
  if (key === "End") return count;
  if (key === "ArrowRight") {
    if (index >= count || index % Math.max(1, columns) === 0) return null;
    return index + 1;
  }
  if (key === "ArrowLeft") {
    if (index <= 1 || (index - 1) % Math.max(1, columns) === 0) return null;
    return index - 1;
  }
  if (key === "ArrowUp") {
    return index - columns >= 1 ? index - columns : null;
  }
  if (key === "ArrowDown") {
    return index + columns <= count ? index + columns : null;
  }
  return null;
}

/** One spoken name per atom, including position but never an invented bond. */
export function moleculeMapAtomLabel(
  map: Pick<MoleculeMap, "atoms" | "total" | "columns">,
  atom: MoleculeMapAtom,
): string {
  const scope =
    map.total > map.atoms.length ? `${map.atoms.length} drawn of ${map.total}` : String(map.atoms.length);
  return `Atom ${atom.index} of ${scope}: ${atom.name}, ${atom.symbol}. Row ${atom.row}, column ${atom.column} of ${map.columns}. Composition only; no bond is shown.`;
}

/**
 * Pass 245: the panel could show that a reaction was unbalanced and which
 * coefficient to raise, but the student still had to find the whole-number set
 * by hand. This solver reads the same parsed species the table reads and
 * returns the smallest positive integer coefficients when the atom equations
 * have exactly one independent solution.
 *
 * Limits are deliberate. A reaction with more than one independent balance
 * (for example two products that can trade atoms) is refused as ambiguous
 * rather than picking a set that happens to fit. No solution, a zero
 * coefficient, a fraction that cannot scale into the panel's range, or a
 * result above `CHEMISTRY_STUDIO.maxCoefficient` is likewise refused with a
 * sentence. The returned values rewrite only the coefficient prefix of the
 * species' first Term, through the same `set-values` path as the steppers, so
 * the edit is one undo step and is validated again after it lands.
 */
export type BalancedCoefficient = {
  nodeId: string;
  /** Whole-number coefficient the solver chose. */
  coefficient: number;
  /** Exact Term value to commit ("2H", or "H" for coefficient one). */
  value: string;
};

export type BalanceProposal =
  | {
      ok: true;
      coefficients: BalancedCoefficient[];
      /** Coefficient-bearing equation, e.g. "2H₂ + O₂ → 2H₂O". */
      equation: string;
      /** True when the tree already carried these coefficients. */
      unchanged: boolean;
    }
  | {
      ok: false;
      reason: "ambiguous" | "no-solution" | "too-large" | "unreadable";
      message: string;
    };

type Fraction = { n: bigint; d: bigint };

function bigAbs(value: bigint): bigint {
  return value < 0n ? -value : value;
}

function bigGcd(a: bigint, b: bigint): bigint {
  let left = bigAbs(a);
  let right = bigAbs(b);
  while (right !== 0n) {
    const next = left % right;
    left = right;
    right = next;
  }
  return left;
}

function bigLcm(a: bigint, b: bigint): bigint {
  if (a === 0n || b === 0n) return 0n;
  return bigAbs((a / bigGcd(a, b)) * b);
}

function fraction(n: bigint, d = 1n): Fraction {
  if (d === 0n) throw new Error("zero denominator");
  const sign = d < 0n ? -1n : 1n;
  const divisor = bigGcd(n, d);
  return { n: (sign * n) / divisor, d: (sign * d) / divisor };
}

const ZERO: Fraction = { n: 0n, d: 1n };

function add(a: Fraction, b: Fraction): Fraction {
  return fraction(a.n * b.d + b.n * a.d, a.d * b.d);
}

function sub(a: Fraction, b: Fraction): Fraction {
  return fraction(a.n * b.d - b.n * a.d, a.d * b.d);
}

function mul(a: Fraction, b: Fraction): Fraction {
  return fraction(a.n * b.n, a.d * b.d);
}

function div(a: Fraction, b: Fraction): Fraction {
  return fraction(a.n * b.d, a.d * b.n);
}

function isZero(a: Fraction): boolean {
  return a.n === 0n;
}

/**
 * Reduced row echelon form and the one free column, for a homogeneous system.
 * Only the nullspace dimension matters here: one free column is a unique
 * balance ray, none is the trivial solution, and two or more is ambiguous.
 */
function nullspaceShape(matrix: Fraction[][], columns: number):
  | { kind: "none" }
  | { kind: "ambiguous"; freeColumns: number[] }
  | { kind: "unique"; freeColumn: number; rref: Fraction[][] } {
  const rows = matrix.length;
  const rref = matrix.map((row) => [...row]);
  const pivotColumns: number[] = [];
  let pivotRow = 0;
  for (let column = 0; column < columns && pivotRow < rows; column += 1) {
    let found = -1;
    for (let row = pivotRow; row < rows; row += 1) {
      if (!isZero(rref[row]![column]!)) {
        found = row;
        break;
      }
    }
    if (found < 0) continue;
    if (found !== pivotRow) {
      const swap = rref[pivotRow]!;
      rref[pivotRow] = rref[found]!;
      rref[found] = swap;
    }
    const pivot = rref[pivotRow]![column]!;
    for (let col = 0; col < columns; col += 1) {
      rref[pivotRow]![col] = div(rref[pivotRow]![col]!, pivot);
    }
    for (let row = 0; row < rows; row += 1) {
      if (row === pivotRow) continue;
      const factor = rref[row]![column]!;
      if (isZero(factor)) continue;
      for (let col = 0; col < columns; col += 1) {
        rref[row]![col] = sub(rref[row]![col]!, mul(factor, rref[pivotRow]![col]!));
      }
    }
    pivotColumns.push(column);
    pivotRow += 1;
  }
  const freeColumns: number[] = [];
  for (let column = 0; column < columns; column += 1) {
    if (!pivotColumns.includes(column)) freeColumns.push(column);
  }
  if (freeColumns.length === 0) return { kind: "none" };
  if (freeColumns.length > 1) return { kind: "ambiguous", freeColumns };
  return { kind: "unique", freeColumn: freeColumns[0]!, rref };
}

function proposalEquation(
  species: readonly ChemistrySpecies[],
  coefficients: readonly number[],
): string {
  const rendered = species.map((entry, index) => {
    const coefficient = coefficients[index] ?? 1;
    return coefficient === 1
      ? subscriptText(entry.formula)
      : `${coefficient}${subscriptText(entry.formula)}`;
  });
  const reactants: string[] = [];
  const products: string[] = [];
  species.forEach((entry, index) => {
    (entry.side === "reactant" ? reactants : products).push(rendered[index]!);
  });
  return `${reactants.join(" + ")} ${ARROW_GLYPH} ${products.join(" + ")}`;
}

/**
 * Finds the smallest positive whole-number coefficients for a parsed reaction,
 * or explains why it will not guess. Pure and deterministic.
 */
export function balanceProposal(species: readonly ChemistrySpecies[]): BalanceProposal {
  if (species.length < 2) {
    return {
      ok: false,
      reason: "unreadable",
      message: "A reaction needs at least one reactant and one product before it can be balanced.",
    };
  }
  const symbols = [...new Set(species.flatMap((entry) => entry.atoms.map((atom) => atom.symbol)))].sort();
  if (symbols.length === 0) {
    return {
      ok: false,
      reason: "unreadable",
      message: "No element symbols were read, so there is nothing to balance.",
    };
  }
  // A row with reactants and products is already guaranteed by the panel's
  // reader, but the solver stays honest when called directly.
  if (!species.some((entry) => entry.side === "reactant") || !species.some((entry) => entry.side === "product")) {
    return {
      ok: false,
      reason: "unreadable",
      message: "A reaction needs both a reactant and a product before it can be balanced.",
    };
  }

  const matrix: Fraction[][] = symbols.map((symbol) =>
    species.map((entry) => {
      const atom = entry.atoms.find((candidate) => candidate.symbol === symbol);
      const count = atom?.count ?? 0;
      return fraction(BigInt(entry.side === "reactant" ? count : -count));
    }),
  );
  const shape = nullspaceShape(matrix, species.length);
  if (shape.kind === "none") {
    return {
      ok: false,
      reason: "no-solution",
      message:
        "These species cannot balance with positive whole-number coefficients: the atom equations have only the zero solution. Check that every product's elements appear on the reactant side.",
    };
  }
  if (shape.kind === "ambiguous") {
    return {
      ok: false,
      reason: "ambiguous",
      message:
        "This reaction has more than one independent way to balance, so no single coefficient set was chosen. Adjust one coefficient by hand to choose the reaction you mean.",
    };
  }

  const vector: Fraction[] = Array.from({ length: species.length }, () => ZERO);
  vector[shape.freeColumn] = fraction(1n);
  shape.rref.forEach((row) => {
    const pivotColumn = row.findIndex((value, column) => column !== shape.freeColumn && !isZero(value));
    // RREF rows after the pivot rows are all zero; findIndex finds the pivot.
    if (pivotColumn < 0) return;
    let sum = ZERO;
    for (let column = 0; column < species.length; column += 1) {
      if (column === pivotColumn) continue;
      sum = add(sum, mul(row[column]!, vector[column]!));
    }
    vector[pivotColumn] = fraction(-sum.n, sum.d);
  });

  const nonzero = vector.filter((value) => !isZero(value));
  if (nonzero.length !== species.length) {
    return {
      ok: false,
      reason: "no-solution",
      message:
        "At least one species drops out of every solution, so this is not a reaction that can be balanced with every species present.",
    };
  }
  const positive = nonzero.every((value) => value.n > 0n);
  const negative = nonzero.every((value) => value.n < 0n);
  if (!positive && !negative) {
    return {
      ok: false,
      reason: "no-solution",
      message:
        "The atom equations point in opposite directions, so no positive whole-number coefficients balance them. Check the reactants and products.",
    };
  }
  if (negative) {
    for (let index = 0; index < vector.length; index += 1) vector[index] = fraction(-vector[index]!.n, vector[index]!.d);
  }

  let denominator = 1n;
  for (const value of vector) denominator = bigLcm(denominator, value.d);
  const integers = vector.map((value) => (value.n * denominator) / value.d);
  let divisor = 0n;
  for (const value of integers) divisor = bigGcd(divisor, value);
  if (divisor === 0n) {
    return {
      ok: false,
      reason: "no-solution",
      message: "The solver produced no positive coefficients, so the document was not changed.",
    };
  }
  const normalised = integers.map((value) => value / divisor);
  if (normalised.some((value) => value > BigInt(CHEMISTRY_STUDIO.maxCoefficient))) {
    return {
      ok: false,
      reason: "too-large",
      message: `The smallest whole-number solution has a coefficient above ${CHEMISTRY_STUDIO.maxCoefficient}, so it was not written. Simplify the reaction or use smaller coefficients.`,
    };
  }

  // Verify against the same parsed per-molecule counts. The algebra above is
  // already exact, but this check keeps a future parser change from letting a
  // silent mismatch reach the document.
  for (const symbol of symbols) {
    let left = 0n;
    let right = 0n;
    species.forEach((entry, index) => {
      const count = BigInt(entry.atoms.find((atom) => atom.symbol === symbol)?.count ?? 0);
      const total = count * normalised[index]!;
      if (entry.side === "reactant") left += total;
      else right += total;
    });
    if (left !== right) {
      return {
        ok: false,
        reason: "no-solution",
        message: `The proposed coefficients leave ${symbol} unequal, so they were not written.`,
      };
    }
  }

  const coefficients: BalancedCoefficient[] = species.map((entry, index) => {
    const coefficient = Number(normalised[index]!);
    const split = coefficientSplit(entry.value);
    if (!split || split.rest === "") {
      throw new Error("unreadable species reached the balance proposal");
    }
    return {
      nodeId: entry.nodeId,
      coefficient,
      value: coefficient === 1 ? split.rest : `${coefficient}${split.rest}`,
    };
  });
  const unchanged = species.every((entry, index) => entry.coefficient === coefficients[index]!.coefficient);
  return {
    ok: true,
    coefficients,
    equation: proposalEquation(species, coefficients.map((entry) => entry.coefficient)),
    unchanged,
  };
}
