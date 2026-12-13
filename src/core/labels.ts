import type { Node } from "./types";

/**
 * Plain-language names for node kinds, shared by the UI, the mirror and the
 * validator. These live in `core/` because `core/validate.ts` has to name a
 * node in its accessible message, and a core module importing from `ui/` would
 * point the dependency backwards (Pass 103). `ui/describe.ts` re-exports them,
 * so the call sites there did not move.
 */
export const LABEL_WORDS: Record<Node["kind"], string> = {
  Row: "row",
  Term: "term",
  Op: "operator",
  Group: "group",
  Frac: "fraction",
  Sup: "exponent",
  Sub: "subscript",
  Root: "root",
  Func: "function",
  Delim: "delimiter",
  Unit: "unit",
  Vector: "vector",
  Greek: "Greek letter",
  Charge: "charge",
  Arrow: "arrow",
  State: "state",
};

/**
 * Longest slice of an authored value that any spoken line, live region or
 * accessible label may echo.
 *
 * Measured (Pass 138, headless Chromium against `dist/`): committing a
 * 20,000-character value froze the main thread for ~820 ms and inflated the
 * polite `#status` live region to 60,417 characters, because the value was
 * echoed unbounded into the label, the announcement and the cursor line. A
 * screen reader would be asked to read tens of thousands of characters, and
 * the very first commit paid for laying all of it out. The document itself
 * keeps every character (the tree, the value field and every export are
 * untouched); only the echo is bounded, and the count is always named so
 * nothing is silently hidden.
 */
export const VALUE_ECHO_LIMIT = 40;

/** Bounded echo of an authored value: head, ellipsis, then the real length. */
export function echoValue(value: string | undefined | null, limit = VALUE_ECHO_LIMIT): string {
  const text = value?.trim() ?? "";
  if (text.length <= limit) return text;
  return `${text.slice(0, limit)}\u2026 ${text.length} characters`;
}

export function nodeLabel(node: Node): string {
  const value = echoValue(node.value);
  return value ? `${LABEL_WORDS[node.kind]} ${value}` : LABEL_WORDS[node.kind];
}

/** The label word alone, for nodes that do not exist yet (an insert action). */
export function kindLabel(kind: Node["kind"]): string {
  return LABEL_WORDS[kind];
}
