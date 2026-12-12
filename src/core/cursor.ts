import { KIND_WORDS, findNode, getPath, siblingsOf } from "./tree";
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
  const visit = (id: string): void => {
    if (seen.has(id)) return;
    const node = findNode(tree, id);
    if (!node) return;
    seen.add(id);
    order.push(id);
    for (const childId of node.children) visit(childId);
  };
  visit(tree.root);
  return order;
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
  const value = node.value ? ` ${node.value}` : "";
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
