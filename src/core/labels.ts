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

export function nodeLabel(node: Node): string {
  const value = node.value?.trim();
  return value ? `${LABEL_WORDS[node.kind]} ${value}` : LABEL_WORDS[node.kind];
}

/** The label word alone, for nodes that do not exist yet (an insert action). */
export function kindLabel(kind: Node["kind"]): string {
  return LABEL_WORDS[kind];
}
