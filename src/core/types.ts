export const NODE_KINDS = [
  "Row", "Term", "Op", "Group", "Frac", "Sup", "Sub", "Root", "Func",
  "Delim", "Unit", "Vector", "Greek", "Charge", "Arrow", "State"
] as const;

export type NodeKind = typeof NODE_KINDS[number];
export type PackId = "algebra" | "chem" | "mech";

export type Node = {
  id: string;
  kind: NodeKind;
  parent: string | null;
  children: string[];
  value?: string;
  pack: PackId;
  meta?: Record<string, unknown>;
};

export type CursorState = { nodeId: string; depth: number; path: string[] };

export type StaveTree = { root: string; nodes: Record<string, Node> };
