import { describe, expect, it } from "vitest";
import {
  createCursor,
  focusNode,
  isCursorConsistent,
  moveCursor,
  operandOrder,
  scanOperand,
  traversalOrder,
} from "../src/core/cursor";
import type { CursorCommand } from "../src/core/cursor";
import { buildKindShowcase, buildQuadratic, createTree, findNode, getDepth, insertChild } from "../src/core/tree";
import { createAppState, reduce } from "../src/ui/app";
import { helpRows } from "../src/ui/describe";
import { shortcutForEvent } from "../src/ui/keys";
import type { CursorState, StaveTree } from "../src/core/types";

/**
 * A2 evidence: the additive operand scan (N / Shift+N).
 *
 * The 8 documented structural commands left one quadratic node (`num`, the
 * fraction numerator) six keystrokes from the root. Rather than retune the
 * fixed demo fixture or redefine an existing arrow, this adds one documented
 * shortcut: scan leaf-to-leaf in document order. The exhaustive search below
 * still includes every old command, so all previously reachable nodes must stay
 * reachable, and it pins the arrows-only cost map so the fix cannot be faked by
 * silently changing existing navigation.
 */

const COMMANDS: CursorCommand[] = [
  "left",
  "right",
  "up",
  "down",
  "enter",
  "escape",
  "tab",
  "shiftTab",
];

type Move = { label: string; cursor: CursorState };

function movesFor(tree: StaveTree, cursor: CursorState): Move[] {
  return [
    ...COMMANDS.map((command) => ({
      label: command,
      cursor: moveCursor(tree, cursor, command),
    })),
    { label: "N", cursor: scanOperand(tree, cursor, "next") },
    { label: "Shift+N", cursor: scanOperand(tree, cursor, "previous") },
  ];
}

/** Breadth-first search over real transitions: minimum keystrokes per node. */
function keystrokeCosts(tree: StaveTree): Map<string, number> {
  const costs = new Map<string, number>();
  const start = createCursor(tree);
  costs.set(start.nodeId, 0);
  let frontier: CursorState[] = [start];
  let distance = 0;
  while (frontier.length > 0) {
    distance += 1;
    const next: CursorState[] = [];
    for (const cursor of frontier) {
      for (const move of movesFor(tree, cursor)) {
        if (!findNode(tree, move.cursor.nodeId)) {
          throw new Error(`${move.label} from ${cursor.nodeId} left the tree`);
        }
        if (costs.has(move.cursor.nodeId)) continue;
        costs.set(move.cursor.nodeId, distance);
        next.push(move.cursor);
      }
    }
    frontier = next;
  }
  return costs;
}

/** The same search restricted to the eight commands documented before this change. */
function arrowsOnlyCosts(tree: StaveTree): Map<string, number> {
  const costs = new Map<string, number>();
  const start = createCursor(tree);
  costs.set(start.nodeId, 0);
  let frontier: CursorState[] = [start];
  let distance = 0;
  while (frontier.length > 0) {
    distance += 1;
    const next: CursorState[] = [];
    for (const cursor of frontier) {
      for (const command of COMMANDS) {
        const moved = moveCursor(tree, cursor, command);
        if (!findNode(tree, moved.nodeId)) throw new Error(`move ${command} left the tree`);
        if (costs.has(moved.nodeId)) continue;
        costs.set(moved.nodeId, distance);
        next.push(moved);
      }
    }
    frontier = next;
  }
  return costs;
}

function chemFixture(): StaveTree {
  let t = createTree({ id: "rxn", kind: "Row", pack: "chem" });
  t = insertChild(t, "rxn", { id: "h2", kind: "Term", pack: "chem", value: "2H2" });
  t = insertChild(t, "rxn", { id: "plus", kind: "Op", pack: "chem", value: "+" });
  t = insertChild(t, "rxn", { id: "o2", kind: "Term", pack: "chem", value: "O2" });
  t = insertChild(t, "rxn", { id: "arrow", kind: "Arrow", pack: "chem", value: "->" });
  t = insertChild(t, "rxn", { id: "water", kind: "Term", pack: "chem", value: "2H2O" });
  t = insertChild(t, "water", { id: "aq", kind: "State", pack: "chem", value: "(aq)" });
  t = insertChild(t, "water", { id: "charge", kind: "Charge", pack: "chem", value: "-1" });
  return t;
}

function mechFixture(): StaveTree {
  let t = createTree({ id: "sys", kind: "Row", pack: "mech" });
  t = insertChild(t, "sys", { id: "F", kind: "Vector", pack: "mech", value: "F" });
  t = insertChild(t, "F", { id: "newton", kind: "Unit", pack: "mech", value: "N" });
  t = insertChild(t, "sys", { id: "eq", kind: "Op", pack: "mech", value: "=" });
  t = insertChild(t, "sys", { id: "m", kind: "Term", pack: "mech", value: "m" });
  t = insertChild(t, "m", { id: "kg", kind: "Unit", pack: "mech", value: "kg" });
  t = insertChild(t, "sys", { id: "a", kind: "Term", pack: "mech", value: "a" });
  t = insertChild(t, "a", { id: "accel", kind: "Unit", pack: "mech", value: "m/s^2" });
  return t;
}

const FIXTURES: Array<[string, () => StaveTree]> = [
  ["quadratic demo", buildQuadratic],
  ["kind showcase", buildKindShowcase],
  ["chemistry reaction", chemFixture],
  ["mechanics system", mechFixture],
];

function key(key: string, extra: { shiftKey?: boolean; target?: EventTarget | null } = {}) {
  return {
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: extra.shiftKey ?? false,
    target: extra.target ?? null,
  } as KeyboardEvent;
}

describe("A2 operand scan keeps the fixed quadratic fixture honest", () => {
  it("does not change the fixture or the arrows-only route", () => {
    const tree = buildQuadratic();
    // Fixed fixture shape: 13 nodes, the fraction still nested under `x`.
    expect(Object.keys(tree.nodes).sort()).toEqual(
      ["den", "eq", "frac", "lhs", "lhsTerm", "minus", "num", "plus", "quad", "six", "sup2", "x", "zero"].sort(),
    );
    expect(tree.nodes.frac.parent).toBe("x");
    expect(tree.nodes.num.parent).toBe("frac");
    expect(tree.nodes.frac.children).toEqual(["num", "den"]);
    // Pre-change measurement, pinned: the shortcut must add a route, not retune
    // the existing commands to hide the old six-key cost.
    const arrows = arrowsOnlyCosts(tree);
    expect(Object.fromEntries(arrows)).toEqual({
      quad: 0,
      lhs: 1,
      eq: 2,
      lhsTerm: 2,
      zero: 3,
      six: 3,
      minus: 3,
      sup2: 3,
      plus: 4,
      x: 4,
      den: 5,
      frac: 5,
      num: 6,
    });
    expect(arrows.get("num")).toBe(6);
  });

  it("scans operands in document order without skipping or wrapping", () => {
    const tree = buildQuadratic();
    expect(operandOrder(tree)).toEqual(["sup2", "minus", "num", "den", "plus", "six", "eq", "zero"]);

    let cursor = createCursor(tree);
    const visited: string[] = [];
    for (let guard = 0; guard < 20; guard += 1) {
      const next = scanOperand(tree, cursor, "next");
      if (next.nodeId === cursor.nodeId) break;
      visited.push(next.nodeId);
      cursor = next;
    }
    expect(visited).toEqual(["sup2", "minus", "num", "den", "plus", "six", "eq", "zero"]);
    // At the last operand the cursor stays put: no wrap and no ghost node.
    expect(scanOperand(tree, cursor, "next")).toEqual(cursor);
    // Backwards is the exact inverse.
    const back = scanOperand(tree, cursor, "previous");
    expect(back.nodeId).toBe("eq");
  });

  it("reaches the fraction numerator in three scans, from the root", () => {
    const tree = buildQuadratic();
    let cursor = createCursor(tree);
    const route: string[] = [];
    for (let step = 1; step <= 3; step += 1) {
      cursor = scanOperand(tree, cursor, "next");
      route.push(cursor.nodeId);
    }
    expect(route).toEqual(["sup2", "minus", "num"]);
    expect(isCursorConsistent(tree, cursor)).toBe(true);
    expect(cursor.depth).toBe(getDepth(tree, "num"));
    expect(cursor.path).toEqual(["quad", "lhs", "x", "frac", "num"]);
  });

  it("brings every quadratic node within the literal five-key bound", () => {
    const costs = keystrokeCosts(buildQuadratic());
    expect(costs.size).toBe(13);
    expect(costs.get("num")).toBeLessThanOrEqual(5);
    // Exhaustive, not sampled: nothing on the fixed fixture may exceed five.
    const overFive = [...costs.entries()].filter(([, cost]) => cost > 5);
    expect(overFive).toEqual([]);
    expect(Math.max(...costs.values())).toBeLessThanOrEqual(5);
  });

  it("keeps every fixture exhaustively reachable and trap-free", () => {
    for (const [name, build] of FIXTURES) {
      const tree = build();
      const costs = keystrokeCosts(tree);
      const all = Object.keys(tree.nodes);
      expect([...costs.keys()].sort(), `${name} reachability`).toEqual([...all].sort());
      for (const id of all) {
        const cursor = focusNode(tree, id);
        expect(isCursorConsistent(tree, cursor), `${name} ${id}`).toBe(true);
        expect(cursor.depth).toBe(getDepth(tree, id));
      }
      // Every transition stays inside the tree and on a consistent cursor.
      for (const id of all) {
        for (const move of movesFor(tree, focusNode(tree, id))) {
          expect(findNode(tree, move.cursor.nodeId), `${name} ${id} ${move.label}`).toBeDefined();
          expect(isCursorConsistent(tree, move.cursor), `${name} ${id} ${move.label}`).toBe(true);
        }
      }
      // Pre-order is still a permutation: the scan did not disturb traversal.
      const order = traversalOrder(tree);
      expect(order).toHaveLength(all.length);
      expect(new Set(order).size).toBe(order.length);
    }
  });

  it("never mutates the tree while scanning", () => {
    for (const [, build] of FIXTURES) {
      const tree = build();
      const before = JSON.stringify(tree);
      for (const id of Object.keys(tree.nodes)) {
        scanOperand(tree, focusNode(tree, id), "next");
        scanOperand(tree, focusNode(tree, id), "previous");
      }
      expect(JSON.stringify(tree)).toBe(before);
    }
  });
});

describe("A2 operand scan through the real reducer and key map", () => {
  it("routes n and Shift+N, and keeps the shortcut out of text fields", () => {
    expect(shortcutForEvent(key("n"))).toBe("next-operand");
    expect(shortcutForEvent(key("N", { shiftKey: true }))).toBe("previous-operand");
    const input = { tagName: "INPUT", isContentEditable: false } as unknown as EventTarget;
    expect(shortcutForEvent(key("n", { target: input }))).toBeNull();
    expect(shortcutForEvent(key("N", { shiftKey: true, target: input }))).toBeNull();
    expect(helpRows().some((row) => row.keys.includes("N / Shift+N"))).toBe(true);
  });

  it("announces the scanned operand with its full path", () => {
    const state = createAppState({ tree: buildQuadratic() });
    const result = reduce(state, { type: "scan-operand", direction: "next" });
    expect(result.state.cursor.nodeId).toBe("sup2");
    expect(result.announcement?.nodeId).toBe("sup2");
    expect(result.announcement?.text).toContain("depth 3");
    expect(result.announcement?.text).toContain("Path:");
    expect(result.announcement?.hapticClass).not.toBeNull();
  });

  it("says when the scan is at an edge instead of moving or throwing", () => {
    const state = createAppState({ tree: buildQuadratic() });
    const atStart = reduce(state, { type: "scan-operand", direction: "previous" });
    expect(atStart.state.cursor).toEqual(state.cursor);
    expect(atStart.announcement?.text).toContain("Already at the first operand.");

    const last = focusNode(state.tree, "zero");
    const atEnd = reduce({ ...state, cursor: last }, { type: "scan-operand", direction: "next" });
    expect(atEnd.state.cursor).toEqual(last);
    expect(atEnd.announcement?.text).toContain("Already at the last operand.");
  });

  it("keeps the eight structural commands untouched", () => {
    const tree = buildQuadratic();
    const start = createCursor(tree);
    expect(moveCursor(tree, start, "down").nodeId).toBe("lhs");
    expect(moveCursor(tree, start, "enter").nodeId).toBe("lhs");
    expect(moveCursor(tree, start, "right").nodeId).toBe("quad");
    expect(moveCursor(tree, start, "left").nodeId).toBe("quad");
    expect(moveCursor(tree, start, "up").nodeId).toBe("quad");
    expect(moveCursor(tree, start, "tab").nodeId).toBe("lhs");
    expect(moveCursor(tree, focusNode(tree, "num"), "shiftTab").nodeId).toBe("frac");
  });
});
