import type { Node, NodeKind, StaveTree } from "./types";
import { findNode, getPath } from "./tree";
import { LABEL_WORDS } from "./labels";

/**
 * Lexical container-boundary cue for cursor moves (Pass 108, review of
 * hypothesis F054-2).
 *
 * The move announcement already names the node, its depth, its parent and the
 * whole root-to-node path, so a container *entry* is audible ("depth 4, inside
 * fraction, as the numerator"). Exiting is not: moving from the denominator out
 * to the enclosing term spoke "term x. depth 2, inside row. Path: row, term x."
 * — the only evidence that the fraction was left is that the listener diffs the
 * path against the previous one from memory. Nested fractions and two nested
 * groups are exactly where that reconstruction fails.
 *
 * F054-2 proposed a double haptic pulse on entering or leaving a parenthesis
 * block. Two reasons not to take that route first: (a) the haptic packet held
 * in `/evidence/packet-054.json` reports *no significant* comprehension or
 * transfer difference from adding haptic feedback to a STEM game, so it is not
 * evidence that a boundary thump would help; (b) `detectHapticSupport` cannot
 * promise a pulse on a desktop browser, so the cue would silently disappear on
 * the demo machine. A spoken boundary word is the channel that already exists,
 * works while haptics are off, and survives into the mirror and the live region.
 * Wording here is an engineering default, not a validated optimum; the lexical
 * cue approach is the one described at metadata level in
 * https://doi.org/10.1002/ets2.12119 (Frankel & Brownstein), whose abstract
 * reports evaluating prosodic and lexical cues for math speech. No effect size
 * is claimed and no comprehension study of this wording was run.
 *
 * Rules kept deliberately narrow, so the announcement does not become chatty:
 *  - only *leaving* a container is cued; entering already says "inside X";
 *  - only structural containers count, never rows or terms;
 *  - a container still on the destination's path is not "left", so moving
 *    between a fraction's numerator and denominator stays silent;
 *  - at most two distinct names, deepest first, so one move is one short clause.
 */
export const CONTAINER_KINDS: readonly NodeKind[] = [
  "Frac",
  "Group",
  "Root",
  "Sup",
  "Sub",
  "Func",
  "Delim",
  "Vector",
];

const CONTAINER_SET: ReadonlySet<NodeKind> = new Set(CONTAINER_KINDS);

/**
 * Deepest-first label words of containers the cursor was inside at `fromId`
 * and is no longer inside at `toId`. Empty when nothing was left, including
 * every same-node (edge no-op) move.
 */
export function exitedContainers(tree: StaveTree, fromId: string, toId: string): string[] {
  if (fromId === toId) return [];
  if (!findNode(tree, fromId) || !findNode(tree, toId)) return [];
  const fromPath = getPath(tree, fromId);
  const toPath = getPath(tree, toId);
  let shared = 0;
  while (shared < fromPath.length && shared < toPath.length && fromPath[shared] === toPath[shared]) {
    shared += 1;
  }

  const names: string[] = [];
  // Walk outward from the deepest left node so "the nearest scope I was in"
  // is spoken first; `fromPath` is root-to-node, so reverse the tail.
  for (const id of [...fromPath.slice(shared)].reverse()) {
    const node: Node | undefined = findNode(tree, id);
    if (!node || !CONTAINER_SET.has(node.kind)) continue;
    const name = LABEL_WORDS[node.kind];
    if (!names.includes(name)) names.push(name);
  }
  return names;
}

/**
 * One short clause naming the container(s) just left, or "" when the move did
 * not leave one. Trailing space included so it can prefix the node sentence.
 */
export function containerExitCue(tree: StaveTree, fromId: string, toId: string): string {
  const names = exitedContainers(tree, fromId, toId);
  if (names.length === 0) return "";
  if (names.length === 1) return `Left ${names[0]}. `;
  if (names.length === 2) return `Left ${names[0]} and ${names[1]}. `;
  return `Left ${names[0]}, ${names[1]} and ${names.length - 2} more. `;
}

/**
 * Position-among-siblings cue for horizontal moves (Pass 252, review of
 * hypothesis F164-1).
 *
 * F164-1 proposed a turn-direction overlay inspired by outdoor-wayfinding
 * sonification (doi:10.1016/j.ijhcs.2023.103057). That packet is an abstract
 * only and its stimuli are co-located landmark audio, not an AST walk, so the
 * overlay itself is not shipped. The transferable part is narrower: in a
 * wayfinding task the listener always knows *where the current branch sits*,
 * while a Stave walk does not say it. `describeCursor` names the node, the
 * depth and the full path, and `containerExitCue` names a scope just left, but
 * nothing states "this term is the second of the five operands inside this
 * row" — the listener has to count presses from the last remembered landmark.
 *
 * Rules kept narrow, in the spirit of the container cue:
 *  - only a horizontal move between two nodes of the *same* parent is cued;
 *    climbing to the parent, descending, jumps and edits stay silent;
 *  - a parent with fewer than three children stays silent, because with two
 *    branches the direction of the move is already unambiguous;
 *  - one short clause, before the node sentence.
 *
 * Wording ("Sibling 2 of 3.") is an engineering default; no comprehension
 * study of it was run and no effect size is claimed.
 */
export function siblingPositionCue(tree: StaveTree, fromId: string, toId: string): string {
  if (fromId === toId) return "";
  const from: Node | undefined = findNode(tree, fromId);
  const to: Node | undefined = findNode(tree, toId);
  if (!from || !to || from.parent === null || from.parent !== to.parent) return "";
  const siblings = tree.nodes[to.parent].children;
  if (siblings.length < 3) return "";
  const index = siblings.indexOf(toId);
  if (index < 0) return "";
  return `Sibling ${index + 1} of ${siblings.length}. `;
}
