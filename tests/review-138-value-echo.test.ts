import { describe, expect, it } from "vitest";
import { VALUE_ECHO_LIMIT, echoValue, nodeLabel } from "../src/core/labels";
import { compileNode, compileUtterance } from "../src/core/speech";
import { announceCursor, focusNode } from "../src/core/cursor";
import { buildQuadratic, findNode } from "../src/core/tree";
import { describeCursor } from "../src/ui/describe";
import { exportTree } from "../src/core/export";
import { createAppState, reduce } from "../src/ui/app";
import type { StaveTree } from "../src/core/types";

/**
 * Pass 138: bound the spoken/echoed value, keep the document exact.
 *
 * Measured before this fix (headless Chromium, `dist/`, reduced motion): a
 * 20,000-character value committed into a term froze the commit handler for
 * ~820 ms (2,000 characters cost 16 ms) and grew the polite `#status` live
 * region to 60,417 characters, because the value was echoed unbounded into the
 * node label, the commit announcement and the cursor line. Those are the
 * surfaces a screen reader reads; the document, the value field and every
 * export are not echoes and must stay byte-exact.
 */

const LONG_LENGTH = 5_000;
const longValue = "1".repeat(LONG_LENGTH);

function withLongValue(): { tree: StaveTree; nodeId: string } {
  const tree = buildQuadratic();
  const node = Object.values(tree.nodes).find((candidate) => candidate.kind === "Term");
  if (!node) throw new Error("fixture term missing");
  return {
    nodeId: node.id,
    tree: { ...tree, nodes: { ...tree.nodes, [node.id]: { ...node, value: longValue } } },
  };
}

describe("review-138 value echo is bounded and honest", () => {
  it("leaves ordinary values byte-exact", () => {
    expect(echoValue("x^2")).toBe("x^2");
    expect(echoValue("5")).toBe("5");
    expect(echoValue(" 7 ")).toBe("7");
    expect(echoValue(undefined)).toBe("");
    expect(echoValue(""));
    const exact = "1".repeat(VALUE_ECHO_LIMIT);
    expect(echoValue(exact)).toBe(exact);
  });

  it("keeps a head of the value and names the true length", () => {
    const echoed = echoValue(longValue);
    expect(echoed.startsWith("1".repeat(VALUE_ECHO_LIMIT))).toBe(true);
    expect(echoed).toContain("…");
    expect(echoed).toContain(`${LONG_LENGTH} characters`);
    expect(echoed.length).toBeLessThan(VALUE_ECHO_LIMIT + 30);
  });

  it("bounds the node label but leaves short labels untouched", () => {
    const label = nodeLabel({ id: "n", kind: "Term", pack: "algebra", value: longValue, children: [], parent: null });
    expect(label.length).toBeLessThan(100);
    expect(label).toContain(`${LONG_LENGTH} characters`);
    const short = nodeLabel({ id: "n", kind: "Term", pack: "algebra", value: "x^2", children: [], parent: null });
    expect(short).toBe("term x^2");
  });

  it("never queues minutes of digits in one utterance", () => {
    const utterance = compileNode({ kind: "Term", value: longValue }, "standard");
    expect(utterance.text.length).toBeLessThan(120);
    expect(utterance.text).toContain(`${LONG_LENGTH} characters`);
    // The value still drives pitch/rate decisions; only its echo is short.
    expect(compileNode({ kind: "Term", value: "x^2" }, "standard").text).toBe("term x^2");
    expect(compileUtterance("Op", "verbose", { value: "+" }).text).toBe("operator +, binary operation");
  });

  it("keeps the structural announcement short but keeps the value as data", () => {
    const { tree, nodeId } = withLongValue();
    const announcement = announceCursor(tree, focusNode(tree, nodeId));
    expect(announcement.text.length).toBeLessThan(200);
    expect(announcement.text).toContain(`${LONG_LENGTH} characters`);
    expect(announcement.value).toBe(longValue);
  });

  it("bounds the cursor line the live region reads", () => {
    const { tree, nodeId } = withLongValue();
    const line = describeCursor(tree, focusNode(tree, nodeId), "standard");
    expect(line.length).toBeLessThan(400);
    expect(line).toContain(`${LONG_LENGTH} characters`);
  });

  it("bounds the commit announcement while the tree stays exact", () => {
    const state = createAppState();
    const node = findNode(state.tree, "x");
    if (!node) throw new Error("fixture node x missing");
    const result = reduce(state, { type: "set-value", nodeId: node.id, value: longValue }) as {
      state: typeof state;
      announcement: { text: string };
    };
    // The announcement quotes the label, the label head and the validation
    // warning, so it is a constant-size sentence: it must not grow with the
    // value. 5,000 and 100,000 characters differ only in the digit count.
    const huge = reduce(state, { type: "set-value", nodeId: node.id, value: "1".repeat(100_000) }) as {
      announcement: { text: string };
    };
    expect(result.announcement.text.length).toBeLessThan(700);
    expect(huge.announcement.text.length - result.announcement.text.length).toBeLessThan(10);
    expect(result.announcement.text).toContain(`${LONG_LENGTH} characters`);
    expect(result.state.tree.nodes[node.id]?.value).toBe(longValue);
  });

  it("exports every character even though speech clips", () => {
    const { tree } = withLongValue();
    const bundle = exportTree(tree);
    expect(bundle.mathml).toContain(longValue);
    expect(bundle.latex).toContain(longValue);
  });
});
