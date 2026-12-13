import type { Node, NodeKind, PackId, StaveTree } from "./types";

/**
 * Stream A / core tree. All functions are pure and deterministic: they never
 * mutate their inputs. `StaveTree` is the shared contract shape from types.ts.
 */

export type NodeInit = {
  id: string;
  kind: NodeKind;
  pack: PackId;
  value?: string;
  meta?: Record<string, unknown>;
};

export type TreeIssueCode =
  | "root-missing"
  | "root-parent"
  | "missing-child"
  | "missing-parent"
  | "duplicate-child"
  | "parent-mismatch"
  | "orphan-node"
  | "cycle";

export type TreeIssue = { code: TreeIssueCode; nodeId: string; detail: string };
export type TreeInvariants = { ok: boolean; errors: TreeIssue[] };

/** Create a tree containing only a root node (parent null, no children). */
export function createTree(init: NodeInit): StaveTree {
  const root: Node = {
    id: init.id,
    kind: init.kind,
    parent: null,
    children: [],
    pack: init.pack,
    ...(init.value === undefined ? {} : { value: init.value }),
    ...(init.meta === undefined ? {} : { meta: init.meta }),
  };
  return { root: root.id, nodes: { [root.id]: root } };
}

/**
 * Deterministic, collision-free id for authoring: `<kind>-<n>` using the
 * lowest unused n. The same tree always yields the same id, so ids inserted
 * from the keyboard stay stable across reloads of the same document.
 */
export function makeNodeId(tree: StaveTree, kind: NodeKind): string {
  const prefix = kind.toLowerCase();
  let n = 1;
  while (findNode(tree, `${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}

/** Return the node for `id`, or undefined when it is absent. */
export function findNode(tree: StaveTree, id: string): Node | undefined {
  return Object.prototype.hasOwnProperty.call(tree.nodes, id) ? tree.nodes[id] : undefined;
}

/**
 * Insert `init` as the last child of `parentId` and return a new tree.
 * Throws on duplicate ids and unknown parents.
 */
export function insertChild(tree: StaveTree, parentId: string, init: NodeInit): StaveTree {
  if (findNode(tree, init.id)) throw new Error(`duplicate node id: ${init.id}`);
  if (!findNode(tree, parentId)) throw new Error(`unknown parent: ${parentId}`);
  const parent = tree.nodes[parentId];
  const node: Node = {
    id: init.id,
    kind: init.kind,
    parent: parentId,
    children: [],
    pack: init.pack,
    ...(init.value === undefined ? {} : { value: init.value }),
    ...(init.meta === undefined ? {} : { meta: init.meta }),
  };
  return {
    root: tree.root,
    nodes: {
      ...tree.nodes,
      [parentId]: { ...parent, children: [...parent.children, node.id] },
      [node.id]: node,
    },
  };
}

/** Root-to-node id path. Throws for an unknown id. */
export function getPath(tree: StaveTree, id: string): string[] {
  if (!findNode(tree, id)) throw new Error(`unknown node: ${id}`);
  const path: string[] = [];
  const seen = new Set<string>();
  let current: string | null = id;
  while (current !== null) {
    if (seen.has(current)) throw new Error(`cycle in path at node: ${current}`);
    seen.add(current);
    path.unshift(current);
    const node: Node | undefined = findNode(tree, current);
    if (!node) throw new Error(`unknown node in path: ${current}`);
    current = node.parent;
  }
  return path;
}

/** Depth is path length minus one; the root is depth 0. */
export function getDepth(tree: StaveTree, id: string): number {
  return getPath(tree, id).length - 1;
}

/** Ids of the node and its immediate siblings; the root is its own sibling. */
export function siblingsOf(tree: StaveTree, id: string): string[] {
  const node = findNode(tree, id);
  if (!node) throw new Error(`unknown node: ${id}`);
  if (node.parent === null) return [node.id];
  return [...tree.nodes[node.parent].children];
}

/** True when `ancestorId` is a strict ancestor of `descendantId`. */
export function isAncestor(tree: StaveTree, ancestorId: string, descendantId: string): boolean {
  const path = getPath(tree, descendantId);
  return path.slice(0, -1).includes(ancestorId);
}

/**
 * Remove `id` and its whole subtree; returns a new tree. Removing the root is
 * rejected because the contract requires exactly one parentless root.
 */
export function removeNode(tree: StaveTree, id: string): StaveTree {
  if (id === tree.root) throw new Error("cannot remove the root node");
  const node = findNode(tree, id);
  if (!node) return tree;
  const doomed = new Set<string>();
  const stack = [id];
  while (stack.length > 0) {
    const current = stack.pop() as string;
    if (doomed.has(current)) continue;
    doomed.add(current);
    const found = findNode(tree, current);
    if (found) stack.push(...found.children);
  }
  const nodes: Record<string, Node> = {};
  for (const [key, value] of Object.entries(tree.nodes)) {
    if (!doomed.has(key)) nodes[key] = value;
  }
  if (node.parent !== null) {
    nodes[node.parent] = {
      ...nodes[node.parent],
      children: nodes[node.parent].children.filter((child) => child !== id),
    };
  }
  return { root: tree.root, nodes };
}

/**
 * Move a subtree under a new parent. Rejects cycles (a node cannot become its
 * own descendant) and root moves, since the root must stay parentless.
 */
export function reparentNode(tree: StaveTree, id: string, newParentId: string): StaveTree {
  const node = findNode(tree, id);
  if (!node) throw new Error(`unknown node: ${id}`);
  if (!findNode(tree, newParentId)) throw new Error(`unknown parent: ${newParentId}`);
  if (id === newParentId || isAncestor(tree, id, newParentId)) {
    throw new Error(`cycle: ${newParentId} is inside the subtree of ${id}`);
  }
  if (id === tree.root) throw new Error("cannot reparent the root node");
  const oldParentId = node.parent;
  if (oldParentId === null) throw new Error(`node has no parent: ${id}`);
  return {
    root: tree.root,
    nodes: {
      ...tree.nodes,
      [oldParentId]: {
        ...tree.nodes[oldParentId],
        children: tree.nodes[oldParentId].children.filter((child) => child !== id),
      },
      [newParentId]: {
        ...tree.nodes[newParentId],
        children: [...tree.nodes[newParentId].children, id],
      },
      [id]: { ...node, parent: newParentId },
    },
  };
}

/**
 * Move a part one place earlier ("earlier") or later ("later") among its
 * siblings.
 *
 * Feature discovery, Pass 122. Authoring could insert, remove and change a
 * value, but it could not change the *order* of two existing parts: to turn
 * `x squared minus 5x plus 6` into `x squared plus 6 minus 5x` the author had to
 * remove a term and retype it, losing any nested nodes and the undo trail's
 * meaning. Reordering inside one parent keeps the child count and every parent
 * link exactly as they were, so it cannot introduce a structural error the
 * document did not already have; it only changes reading order.
 *
 * An infix operator is not a part on its own. `x^2 - 5x + 6` is three groups
 * (`x^2`, `- 5x`, `+ 6`), and moving the `6` before `5x` has to carry its `+`
 * with it, otherwise the row would read `x^2 - 5x 6 +` with a dangling
 * operator. So an operator travels with the child that follows it and the
 * groups are exchanged as units. Rows without operators (the two slots of a
 * fraction, the components of a vector) are therefore plain swaps. Selecting a
 * bare operator is refused by the caller, because it has no group of its own.
 *
 * Returns the same tree object for an unknown id, a parentless (root) node, an
 * operator and an edge, so callers can detect "nothing moved" by identity.
 * Scripts are moved by the caller's policy, not here: keep this primitive
 * mechanical.
 */
export function siblingGroups(tree: StaveTree, parentId: string): string[][] {
  const parent = tree.nodes[parentId];
  if (!parent) return [];
  const groups: string[][] = [];
  let index = 0;
  while (index < parent.children.length) {
    const id = parent.children[index];
    const child = tree.nodes[id];
    if (child?.kind === "Op" && index + 1 < parent.children.length) {
      groups.push([id, parent.children[index + 1]]);
      index += 2;
    } else {
      groups.push([id]);
      index += 1;
    }
  }
  return groups;
}

export function moveSibling(
  tree: StaveTree,
  id: string,
  direction: "earlier" | "later",
): StaveTree {
  const node = findNode(tree, id);
  if (!node || node.parent === null) return tree;
  if (node.kind === "Op") return tree;
  const parent = tree.nodes[node.parent];
  if (!parent) return tree;
  const groups = siblingGroups(tree, parent.id);
  const from = groups.findIndex((group) => group.includes(id));
  if (from < 0) return tree;
  const to = from + (direction === "earlier" ? -1 : 1);
  if (to < 0 || to >= groups.length) return tree;
  const reordered = [...groups];
  reordered[from] = groups[to];
  reordered[to] = groups[from];
  const children = reordered.flat();
  return {
    root: tree.root,
    nodes: { ...tree.nodes, [parent.id]: { ...parent, children } },
  };
}

/**
 * Insert `init` in `childId`'s slot and adopt `childId` as its first child.
 *
 * Pass 86: a fraction owns exactly two operand slots. Inserting a structural
 * node while a numerator or denominator was selected used to *append* to the
 * fraction, producing a third child that `renderNode` (which reads
 * `const [top, bottom] = children`), `toMathML`, `toLatex` and the alt-text
 * exporter all drop: the author saw "5 over 1" while the new fraction lived in
 * the tree, validation warned "needs exactly a numerator and a denominator",
 * and the structural cursor sat on a node that was never drawn (its
 * `aria-activedescendant` target did not exist). Wrapping keeps the slot count
 * valid *and* keeps the authored value: the selected operand becomes the new
 * node's first argument. The caller then scaffolds the arguments still missing.
 */
export function wrapChild(tree: StaveTree, childId: string, init: NodeInit): StaveTree {
  const child = findNode(tree, childId);
  if (!child) throw new Error(`unknown node: ${childId}`);
  if (child.parent === null) throw new Error(`cannot wrap the root node: ${childId}`);
  if (findNode(tree, init.id)) throw new Error(`duplicate node id: ${init.id}`);
  const parentId = child.parent;
  const parent = tree.nodes[parentId];
  const wrapper: Node = {
    id: init.id,
    kind: init.kind,
    parent: parentId,
    children: [child.id],
    pack: init.pack,
    ...(init.value === undefined ? {} : { value: init.value }),
    ...(init.meta === undefined ? {} : { meta: init.meta }),
  };
  return {
    root: tree.root,
    nodes: {
      ...tree.nodes,
      [parentId]: {
        ...parent,
        children: parent.children.map((id) => (id === child.id ? wrapper.id : id)),
      },
      [wrapper.id]: wrapper,
      [child.id]: { ...child, parent: wrapper.id },
    },
  };
}

/**
 * Check every structural invariant instead of trusting the stored shape:
 * one root, bidirectional parent/child links, no duplicates, reachability and
 * acyclicity. Returns all typed issues in deterministic id order.
 */
export function validateTreeInvariants(tree: StaveTree): TreeInvariants {
  const errors: TreeIssue[] = [];
  const root = findNode(tree, tree.root);
  if (!root) {
    errors.push({ code: "root-missing", nodeId: tree.root, detail: "root id has no node" });
    return { ok: false, errors };
  }
  if (root.parent !== null) {
    errors.push({ code: "root-parent", nodeId: root.id, detail: "root must have parent null" });
  }
  const ids = Object.keys(tree.nodes).sort();
  for (const id of ids) {
    const node = tree.nodes[id];
    const seenChildren = new Set<string>();
    for (const childId of node.children) {
      if (seenChildren.has(childId)) {
        errors.push({ code: "duplicate-child", nodeId: id, detail: `duplicate child ${childId}` });
      }
      seenChildren.add(childId);
      const child = findNode(tree, childId);
      if (!child) {
        errors.push({ code: "missing-child", nodeId: id, detail: `missing child ${childId}` });
        continue;
      }
      if (child.parent !== id) {
        errors.push({ code: "parent-mismatch", nodeId: childId, detail: `parent is not ${id}` });
      }
    }
    if (id !== tree.root) {
      if (node.parent === null) {
        errors.push({ code: "missing-parent", nodeId: id, detail: "non-root has parent null" });
      } else if (!findNode(tree, node.parent)) {
        errors.push({ code: "missing-parent", nodeId: id, detail: `missing parent ${node.parent}` });
      }
    }
  }
  const reached = new Set<string>();
  const stack = [tree.root];
  while (stack.length > 0) {
    const id = stack.pop() as string;
    if (reached.has(id)) {
      errors.push({ code: "cycle", nodeId: id, detail: "node reached twice" });
      continue;
    }
    reached.add(id);
    const node = findNode(tree, id);
    if (node) for (const childId of node.children) if (findNode(tree, childId)) stack.push(childId);
  }
  for (const id of ids) {
    if (!reached.has(id)) {
      errors.push({ code: "orphan-node", nodeId: id, detail: "not reachable from root" });
    }
  }
  return { ok: errors.length === 0, errors };
}

/** Plain-language words used for direct text search and cursor announcements. */
export const KIND_WORDS: Record<NodeKind, string> = {
  Row: "row",
  Term: "term",
  Op: "operator",
  Group: "group parenthesis",
  Frac: "fraction",
  Sup: "superscript exponent",
  Sub: "subscript",
  Root: "root radical",
  Func: "function",
  Delim: "delimiter",
  Unit: "unit",
  Vector: "vector",
  Greek: "greek letter",
  Charge: "charge",
  Arrow: "arrow",
  State: "state",
};

export type TreeQuery = {
  id?: string;
  kind?: NodeKind;
  value?: string;
  /** Case-insensitive substring over id, value and plain-language kind words. */
  text?: string;
};

/**
 * Direct tree search so access is bounded by the number of nodes, not by an
 * unbounded five-key cursor promise. Results follow insertion order.
 */
export function searchTree(tree: StaveTree, query: TreeQuery): Node[] {
  const text = query.text?.toLowerCase();
  return Object.values(tree.nodes).filter((node) => {
    if (query.id !== undefined && node.id !== query.id) return false;
    if (query.kind !== undefined && node.kind !== query.kind) return false;
    if (query.value !== undefined && node.value !== query.value) return false;
    if (text !== undefined) {
      const haystack = `${node.id} ${node.value ?? ""} ${KIND_WORDS[node.kind]}`.toLowerCase();
      if (!haystack.includes(text)) return false;
    }
    return true;
  });
}

/**
 * Fixture: x^2 - 5x + 6 = 0. Stable ids are asserted by tests and the demo.
 * The linear term is x times the fraction 5/1. The coefficient is stored once. Fraction editing is
 * reachable in the same document.
 */
export function buildQuadratic(): StaveTree {
  let tree = createTree({ id: "quad", kind: "Row", pack: "algebra", meta: { label: "quadratic" } });
  tree = insertChild(tree, "quad", { id: "lhs", kind: "Row", pack: "algebra" });
  tree = insertChild(tree, "quad", { id: "eq", kind: "Op", pack: "algebra", value: "=" });
  tree = insertChild(tree, "quad", { id: "zero", kind: "Term", pack: "algebra", value: "0" });

  tree = insertChild(tree, "lhs", { id: "lhsTerm", kind: "Term", pack: "algebra", value: "x" });
  tree = insertChild(tree, "lhsTerm", { id: "sup2", kind: "Sup", pack: "algebra", value: "2" });
  tree = insertChild(tree, "lhs", { id: "minus", kind: "Op", pack: "algebra", value: "-" });
  tree = insertChild(tree, "lhs", { id: "x", kind: "Term", pack: "algebra", value: "x" });
  tree = insertChild(tree, "lhs", { id: "plus", kind: "Op", pack: "algebra", value: "+" });
  tree = insertChild(tree, "lhs", { id: "six", kind: "Term", pack: "algebra", value: "6" });

  tree = insertChild(tree, "x", { id: "frac", kind: "Frac", pack: "algebra" });
  tree = insertChild(tree, "frac", { id: "num", kind: "Term", pack: "algebra", value: "5" });
  tree = insertChild(tree, "frac", { id: "den", kind: "Term", pack: "algebra", value: "1" });
  return tree;
}

/**
 * Fixture: 2H2 + O2 -> 2H2O, the balanced reaction the chemistry pack and the
 * demo script both name. Written with the editor's own vocabulary (a
 * coefficient inside the term's value, one Sub node per subscript, one Arrow
 * between the sides), so nothing here is a new node kind.
 *
 * Why a fixture: the only shipped document is the quadratic, and the chemistry
 * on-ramp was "press C for an empty row". A student who chose the chemistry
 * lexicon then had to assemble nine nodes before any chemistry feedback could
 * fire, and a visitor could not see the pack do its one distinctive thing
 * without authoring a whole reaction first. Loading this document is undoable.
 */
export function buildChemistryExample(): StaveTree {
  let tree = createTree({ id: "chem", kind: "Row", pack: "chem", meta: { label: "chemistry-example" } });
  tree = insertChild(tree, "chem", { id: "chem-h2", kind: "Term", pack: "chem", value: "2H" });
  tree = insertChild(tree, "chem-h2", { id: "chem-h2-sub", kind: "Sub", pack: "chem", value: "2" });
  tree = insertChild(tree, "chem", { id: "chem-plus", kind: "Op", pack: "chem", value: "+" });
  tree = insertChild(tree, "chem", { id: "chem-o2", kind: "Term", pack: "chem", value: "O" });
  tree = insertChild(tree, "chem-o2", { id: "chem-o2-sub", kind: "Sub", pack: "chem", value: "2" });
  tree = insertChild(tree, "chem", { id: "chem-arrow", kind: "Arrow", pack: "chem", value: "->" });
  tree = insertChild(tree, "chem", { id: "chem-water", kind: "Term", pack: "chem", value: "2H" });
  tree = insertChild(tree, "chem-water", { id: "chem-water-sub", kind: "Sub", pack: "chem", value: "2" });
  tree = insertChild(tree, "chem", { id: "chem-water-o", kind: "Term", pack: "chem", value: "O" });
  return tree;
}

/**
 * Fixture: a mechanics mass declaration, "m = 2 kg", written with the
 * editor's own vocabulary (a Term for the symbol, the pack's equals operator,
 * a Term for the number and the pack's kg Unit beside it).
 *
 * Pass 107 feature discovery: unlike chemistry, mechanics never got an
 * on-ramp. The `mech` pack, its palette and the mass guard
 * (`mech-mass-nonpositive`, A15) all shipped, but the only way to reach them
 * was to choose the pack, press C for an empty row and author four nodes; the
 * guard could only be demonstrated by typing "0 kg" into the algebra demo's
 * palette-built tree. This document loads the smallest honest mechanics
 * statement whose number the author can edit: changing 2 to 0 or a negative
 * number must trip the existing warning without blocking the edit.
 *
 * The Term deliberately carries no `meta.quantity`: a Unit's value is not a
 * number, so declaring the unit as the quantity would warn on a correct
 * document. The authored "number then kg Unit" pair is the path
 * validateMechanics() already recognises (pass 82). Loading is undoable.
 */
export function buildMechanicsExample(): StaveTree {
  let tree = createTree({
    id: "mech",
    kind: "Row",
    pack: "mech",
    meta: { label: "mechanics-example" },
  });
  tree = insertChild(tree, "mech", { id: "mech-mass", kind: "Term", pack: "mech", value: "m" });
  tree = insertChild(tree, "mech", { id: "mech-eq", kind: "Op", pack: "mech", value: "=" });
  tree = insertChild(tree, "mech", { id: "mech-value", kind: "Term", pack: "mech", value: "2" });
  tree = insertChild(tree, "mech", { id: "mech-unit", kind: "Unit", pack: "mech", value: "kg" });
  return tree;
}

/**
 * Empty authoring start: one root Row and nothing else, in the chosen lexicon.
 * "Reset" restores the quadratic demo, which is useful for a talk but useless
 * for authoring a chemistry or mechanics document: before this, a student had
 * to delete twelve demo nodes one at a time (the root itself cannot be removed)
 * to reach a blank equation. The root stays so the document keeps a valid tree
 * shape and the structural cursor has somewhere to stand.
 */
export function buildBlank(pack: PackId): StaveTree {
  return createTree({ id: "doc", kind: "Row", pack, meta: { label: "blank" } });
}

/** Fixture containing exactly one node of every NodeKind, for coverage tests. */
export function buildKindShowcase(): StaveTree {
  const kinds: NodeKind[] = [
    "Term", "Op", "Group", "Frac", "Sup", "Sub", "Root", "Func",
    "Delim", "Unit", "Vector", "Greek", "Charge", "Arrow", "State",
  ];
  let tree = createTree({ id: "showcase", kind: "Row", pack: "algebra" });
  for (const kind of kinds) {
    tree = insertChild(tree, "showcase", {
      id: `k-${kind.toLowerCase()}`,
      kind,
      pack: "algebra",
      value: kind,
    });
  }
  return tree;
}
