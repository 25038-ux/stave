# Stream A — core tree, cursor, validation, packs

Owner files: `src/core/tree.ts`, `src/core/cursor.ts`, `src/core/validate.ts`,
`src/packs/*.json`, `tests/A-*.test.ts`, this report. The shared public types in
`src/core/types.ts` were not changed (`NODE_KINDS` still has exactly the 16
contract names).

## Status (attempt 1, after inspecting partial work)

Starting point: 3 of 29 A/contract tests failed; pack JSON and most core code
already existed. I did **not** rewrite working code. Changes were small and
targeted, each preceded by an inspection of the failing fixture:

1. **`buildQuadratic` ids** — the cursor fixture expects the path
   `quad > lhs > lhsTerm > sup2` and a node with id `x`, but the tree used
   `x` as the exponent base and `fiveX` for the linear term. Renamed the base to
   `lhsTerm` and the linear term to `x`; values and structure are unchanged, so
   MathML/LaTeX/alt-text output is byte-identical. `frac`/`num`/`den` still hang
   off the linear term, so fraction editing stays reachable.
2. **`reparentNode`** — cycle detection now runs before the root guard, so
   reparenting the root into its own descendant reports a cycle
   (`cycle: ... inside the subtree`) instead of the misleading root error.
   Reparenting the root elsewhere is still rejected.
3. **`validateChemistry`** — the fixture defines `left +1 / right -1` as
   balanced and `left +2 / right -1` as unbalanced. Implemented the documented
   rule "net charge of the equation must be zero" (`left + right`), with
   `left`, `right` and `net` kept in `issue.meta`. Still a warning: authoring,
   export and `ok` are never blocked.
4. **`validateMechanics`** — a mass is now any node with
   `meta.quantity === "mass"` (not only `Unit`). A new test proved the old
   behaviour wrong before the fix. `m <= 0`, non-numeric and missing values give
   `canSimulate: false` plus an accessible, non-blocking warning.
5. **New: `makeNodeId(tree, kind)`** — deterministic `<kind>-<n>` ids using the
   lowest unused counter, so keyboard-inserted nodes keep stable ids across
   reloads of the same document.
6. **New: `DEMO_MAX_DEPTH` / `validateDepthBound(tree, maxDepth = 4)`** — the
   engineering-notes correction of the impossible "any node in 5 keys" promise.
   Documents deeper than the published bound get a `depth-beyond-bound`
   **warning** (announced, never blocking); direct search remains the bounded
   access path. Wired into `validateDocument`.
7. **Packs** — added demo tokens (`5 6 0`; `Na Cl OH s`; `s J 9.81`) plus tests
   for token uniqueness, demo coverage, and per-symbol `hapticClass` /
   `sonifyRelevance`. Packs stay data-only; no engine branch was added for a
   pack (validator accepts an arbitrary data-only pack such as `optics`).

## Exported call signatures (all pure and deterministic)

### `src/core/tree.ts`
```ts
type NodeInit = { id: string; kind: NodeKind; pack: PackId; value?: string; meta?: Record<string, unknown> };
createTree(init: NodeInit): StaveTree                                  // root only, parent null
findNode(tree: StaveTree, id: string): Node | undefined
makeNodeId(tree: StaveTree, kind: NodeKind): string                    // "<kind>-<n>", lowest unused n
insertChild(tree: StaveTree, parentId: string, init: NodeInit): StaveTree  // throws duplicate id / unknown parent
getPath(tree: StaveTree, id: string): string[]                         // root-to-node, throws unknown / cycle
getDepth(tree: StaveTree, id: string): number                          // path.length - 1
siblingsOf(tree: StaveTree, id: string): string[]                      // root is its own sibling
isAncestor(tree: StaveTree, ancestorId: string, descendantId: string): boolean  // strict ancestor
removeNode(tree: StaveTree, id: string): StaveTree                     // whole subtree; root removal throws
reparentNode(tree: StaveTree, id: string, newParentId: string): StaveTree // throws cycle / root / unknown
validateTreeInvariants(tree: StaveTree): { ok: boolean; errors: TreeIssue[] }
searchTree(tree: StaveTree, query: { id?: string; kind?: NodeKind; value?: string; text?: string }): Node[]
buildQuadratic(): StaveTree                                            // x^2 - 5x + 6 = 0 fixture
buildKindShowcase(): StaveTree                                         // exactly one node of each of the 16 kinds
KIND_WORDS: Record<NodeKind, string>
```
Invariants checked by `validateTreeInvariants`: one parentless root, every child
id exists, child back-pointers match, no duplicate children, every node reached
from the root, no node reached twice (cycle). Issues are typed and emitted in
sorted id order, so output is deterministic.

### `src/core/cursor.ts`
```ts
type CursorCommand = "left" | "right" | "up" | "down" | "enter" | "escape" | "tab" | "shiftTab";
createCursor(tree: StaveTree): CursorState
focusNode(tree: StaveTree, nodeId: string): CursorState                // direct/bounded access
isCursorConsistent(tree: StaveTree, cursor: CursorState): boolean      // id, depth, path, parent links
traversalOrder(tree: StaveTree): string[]                              // pre-order DFS, each node once
moveCursor(tree: StaveTree, cursor: CursorState, command: CursorCommand): CursorState
announceCursor(tree: StaveTree, cursor: CursorState): CursorAnnouncement
```
Transitions: `down`/`enter` first child; `up`/`escape` parent; `left`/`right`
siblings; `tab`/`shiftTab` pre-order without wrap. Boundary moves are safe
no-ops. `CursorAnnouncement` is data: `{ nodeId, depth, path, kind, value?, pack, text }`
— the speech channel owns prosody, this stream only supplies content.

### `src/core/validate.ts`
```ts
PACK_IDS: readonly ["algebra", "chem", "mech"]
DEMO_MAX_DEPTH = 4
validateTreeInvariants (re-exported use via tree)
validateMechanics(tree: StaveTree): ValidationReport
validateChemistry(tree: StaveTree): ValidationReport
validateUnits(tree: StaveTree): ValidationReport
validateDepthBound(tree: StaveTree, maxDepth?: number): ValidationReport
validateDocument(tree: StaveTree): ValidationReport
validatePack(input: unknown): { ok: boolean; pack?: LexiconPack; issues: PackIssue[] }
// ValidationReport = { ok: boolean; canSimulate: boolean; issues: ValidationIssue[] }
// ValidationIssue.severity is "error" | "warning"; every issue has accessibleMessage
```
Only structural tree errors set `ok: false`. Mass, charge, unit and depth
findings are warnings with an `accessibleMessage` that says authoring can
continue; `canSimulate` is the separate mechanics gate.

### Packs (data, not code)
`symbols[]` (`token`, `speech`, `kind`, `hapticClass`, optional `meta`),
`speechTemplates` for all 16 kinds, `hapticClass`, `sonifyRelevance`.
`algebra` 17 symbols, `chem` 18, `mech` 17. Adding a pack requires no engine
change; `validatePack` accepts any well-formed extra pack with a subset of
templates, while the three built-ins must cover all 16.

## Verification actually run

```
npx vitest run tests/A-tree.test.ts tests/A-cursor.test.ts tests/A-validate.test.ts \
  tests/A-packs.test.ts tests/tree-contract.test.ts tests/packs-schema.test.ts
→ 39 passed (0 failed)   [6 files]

npx tsc --noEmit --strict --target ES2022 --module ESNext --moduleResolution Bundler \
  --skipLibCheck src/core/tree.ts src/core/cursor.ts src/core/validate.ts tests/A-*.test.ts \
  tests/tree-contract.test.ts tests/packs-schema.test.ts
→ exit 0

npx vite build
→ built ok (dist/assets written)

npm run build  → FAILS in the `tsc -b` stage, in files Stream A does not own:
  tests/C-graph.test.ts, tests/C-keys.test.ts, tests/C-state.test.ts: cannot find
    module '../src/ui/graph', '../src/ui/keys', '../src/ui/state' (src/ui/ absent)
  tests/D-export.test.ts(1,30): cannot find module 'node:fs' (tsconfig "types"
    only lists vitest/globals; @types/node is not installed)
```

Editing coverage is exercised for the three requested structures: a `Frac`
inserted into the quadratic fixture (the `sup2` path is unchanged afterwards)
and a `Sub` inserted, announced, reparented and re-checked against
`validateTreeInvariants`, plus `Group` insertion in the boundary-move test.

`tests/A-packs.test.ts` needs Node's `fs` too; it carries a scoped
`@ts-expect-error` with a comment because the manifest/tsconfig are not Stream A
files. `npx vite build` itself succeeds; the blocker is only the shared
typecheck over other streams' tests.

Full suite at last run: 115 tests, 114 passed, 1 failed
`tests/D-export.test.ts > serialises every one of the 16 node kinds` (MathML
lacks `data-stave-kind` attributes) — Stream D's file. The three C test files
cannot load because `src/ui/*` does not exist yet — Stream C's files. Neither
failure involves Stream A code, and the A fixture they consume is unchanged in
value/structure.

## Remaining gaps / unverified

- **Not verified with assistive technology.** No NVDA, JAWS, VoiceOver or
  hardware test was run in this environment; no user testing of any kind.
  Announcement text is data only and its usefulness is unmeasured.
- **A2: literal bound met on the demo fixture, reinterpreted elsewhere.**
  Constant five-key access for unbounded depth is still impossible (engineering
  notes). Review-10 added a documented operand scan (`N` / `Shift+N`) that moves
  leaf-to-leaf in document order; exhaustive BFS over the 8 structural commands
  plus both scans puts all 13 quadratic nodes within 4 keys (`num` = 3), while
  the arrows-only route still costs 6 for `num` — pinned in
  `tests/review-10-a2-operand-scan.test.ts`. What remains tested: every fixture
  node is reachable without a trap, `focusNode` gives O(1) direct access, and
  depth > 4 is announced by `validateDepthBound`.
- **Charge rule is fixture-defined.** "Net charge zero" matches the A fixture
  (`+1` left, `-1` right balanced). It is not a full ionic charge-conservation
  checker, and no real chemistry equation was validated against it.
- **`validateUnits` relies on author-set metadata** (`meta.dimension`,
  `meta.expectedDimension`); there is no dimensional analysis of real units.
- **Pack symbol lists are not exhaustive.** All 16 kinds appear in
  `speechTemplates`, but not every kind has a symbol in every pack; UI lexicon
  affordances are Stream C's concern.
- Unbalanced-charge and dimension warnings are not surfaced in the UI here;
  that wiring belongs to Streams C/B.
- No performance or cold-start measurement was made in this stream.
