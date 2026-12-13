import { KIND_WORDS, findNode, getPath, siblingsOf } from "./tree";
import { echoValue } from "./labels";
import type { CursorState, NodeKind, PackId, StaveTree } from "./types";

/**
 * Stream A / structural cursor. Cursor moves are pure functions over the tree:
 * they never mutate it and never silently leave it.
 */

export type CursorCommand =
  | "left" | "right" | "up" | "down" | "enter" | "escape" | "tab" | "shiftTab";

export type CursorAnnouncement = {
  nodeId: string;
  depth: number;
  path: string[];
  kind: NodeKind;
  value?: string;
  pack: PackId;
  /** Deterministic text data for the speech channel to render. */
  text: string;
};

/** Start at the root. Throws when the root id has no node. */
export function createCursor(tree: StaveTree): CursorState {
  if (!findNode(tree, tree.root)) throw new Error(`unknown root: ${tree.root}`);
  return { nodeId: tree.root, depth: 0, path: [tree.root] };
}

/** Focus any node directly. Bounded access for search results and the mirror. */
export function focusNode(tree: StaveTree, nodeId: string): CursorState {
  const path = getPath(tree, nodeId);
  return { nodeId, depth: path.length - 1, path };
}

/** Verify the cursor agrees with the tree (id, depth, path and parent links). */
export function isCursorConsistent(tree: StaveTree, cursor: CursorState): boolean {
  const node = findNode(tree, cursor.nodeId);
  if (!node) return false;
  if (cursor.path.length === 0 || cursor.path[0] !== tree.root) return false;
  if (cursor.path[cursor.path.length - 1] !== cursor.nodeId) return false;
  if (cursor.depth !== cursor.path.length - 1) return false;
  for (let i = 1; i < cursor.path.length; i += 1) {
    const child = findNode(tree, cursor.path[i]);
    if (!child || child.parent !== cursor.path[i - 1]) return false;
  }
  return true;
}

/** Pre-order depth-first traversal; every reachable node exactly once. */
export function traversalOrder(tree: StaveTree): string[] {
  const order: string[] = [];
  const seen = new Set<string>();
  // Explicit stack instead of recursion: a restored document may nest far
  // deeper than the call stack allows (localStorage accepts any depth), and
  // walking it must not throw. Children are pushed in reverse so they pop in
  // reading order, keeping the sequence identical to a recursive pre-order.
  const stack: string[] = [tree.root];
  while (stack.length > 0) {
    const id = stack.pop() as string;
    if (seen.has(id)) continue;
    const node = findNode(tree, id);
    if (!node) continue;
    seen.add(id);
    order.push(id);
    for (let index = node.children.length - 1; index >= 0; index -= 1) {
      stack.push(node.children[index]);
    }
  }
  return order;
}

export type OperandDirection = "next" | "previous";

/**
 * Leaf nodes in document (pre-order) order: the operands and tokens of the
 * equation. Containers are deliberately excluded; this is the scan target set.
 */
export function operandOrder(tree: StaveTree): string[] {
  return traversalOrder(tree).filter((id) => {
    const node = findNode(tree, id);
    return node !== undefined && node.children.length === 0;
  });
}

/**
 * A2 shortcut: scan operand to operand. Moves to the next (or previous) leaf
 * token in document order and starts inside a container when it has no operand
 * before it. At either end the cursor stays put, so a scan can never leave the
 * tree, skip a node's announcement or trap focus. Existing commands are
 * unchanged; this is purely additive.
 */
export function scanOperand(
  tree: StaveTree,
  cursor: CursorState,
  direction: OperandDirection,
): CursorState {
  const order = traversalOrder(tree);
  const index = order.indexOf(cursor.nodeId);
  if (index < 0) return createCursor(tree);
  const operands = operandOrder(tree);
  if (operands.length === 0) return cursor;
  if (direction === "next") {
    const target = operands.find((id) => order.indexOf(id) > index);
    return target === undefined ? cursor : focusNode(tree, target);
  }
  for (let i = operands.length - 1; i >= 0; i -= 1) {
    if (order.indexOf(operands[i]) < index) return focusNode(tree, operands[i]);
  }
  return cursor;
}

/**
 * Apply one structural command. Boundary moves are safe no-ops (the cursor
 * stays on the same node); `down`/`enter` descend into the first child, `up`/
 * `escape` climb to the parent, `left`/`right` move between siblings, and
 * `tab`/`shiftTab` walk the pre-order sequence without wrapping.
 */
export function moveCursor(tree: StaveTree, cursor: CursorState, command: CursorCommand): CursorState {
  const node = findNode(tree, cursor.nodeId);
  if (!node) return createCursor(tree);

  if (command === "tab" || command === "shiftTab") {
    const order = traversalOrder(tree);
    const index = order.indexOf(cursor.nodeId);
    if (index < 0) return createCursor(tree);
    const next = command === "tab" ? index + 1 : index - 1;
    return focusNode(tree, order[Math.min(order.length - 1, Math.max(0, next))]);
  }

  if (command === "down" || command === "enter") {
    if (node.children.length === 0) return cursor;
    return focusNode(tree, node.children[0]);
  }

  if (command === "up" || command === "escape") {
    if (node.parent === null) return cursor;
    return focusNode(tree, node.parent);
  }

  const siblings = siblingsOf(tree, node.id);
  const index = siblings.indexOf(node.id);
  const next = command === "right" ? index + 1 : index - 1;
  const clamped = Math.min(siblings.length - 1, Math.max(0, next));
  return focusNode(tree, siblings[clamped]);
}

/**
 * Node, depth, path and plain-language text as deterministic data. The speech
 * channel owns prosody; this function only supplies content.
 */
export function announceCursor(tree: StaveTree, cursor: CursorState): CursorAnnouncement {
  const node = findNode(tree, cursor.nodeId);
  if (!node) throw new Error(`unknown node: ${cursor.nodeId}`);
  const words = KIND_WORDS[node.kind];
  const echoed = echoValue(node.value);
  const value = echoed ? ` ${echoed}` : "";
  const path = [...cursor.path];
  const text = `${words}${value}, depth ${cursor.depth}, path ${path.join(" > ")}`;
  return {
    nodeId: node.id,
    depth: cursor.depth,
    path,
    kind: node.kind,
    ...(node.value === undefined ? {} : { value: node.value }),
    pack: node.pack,
    text,
  };
}
