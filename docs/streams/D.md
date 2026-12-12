# Stream D — Export / accessibility serializers

## Status: complete for owned surface; `npm run build` blocked by two non-D files

Owned files

- `src/core/export.ts`
- `tests/D-export.test.ts`, `tests/D-validity.test.ts`, `tests/D-chem-mech.test.ts`
- `docs/a11y.md`, `docs/streams/D.md`

Not edited: the shared contract (`src/core/types.ts`), packs, UI, other streams' tests,
package manifests. No new dependencies. No network use.

## What the serializers do

Deterministic, escaped serializers over `StaveTree` and the shared `NODE_KINDS` union:

- **MathML** — native semantic structure: `mfrac`, `msqrt`/`mroot`, `msup`/`msub`/
  `msubsup`, `mover` for vectors, `mo` for operators/arrows/delimiters, `mtext` for
  state/annotations, `mi mathvariant="normal"` for functions and units. Compound units
  become `mfrac` + `msup` (`m/s^2` → m over s²). Chemistry charges attach to their term
  as `msup` with sign and magnitude separated (`-1` → `- 1`). No image or SVG primary
  representation; no `data-*` attributes in MathML.
- **LaTeX** — same tree in one pass: `\frac`, `\sqrt`, `\vec`, `\rightarrow`,
  `\mathrm` units/state, `^{...}` charge, Greek names (`\alpha` and reverse char→name).
- **Alt text** — one deterministic, whitespace-collapsed line built from pack symbol
  speech, pack/override `speechTemplates` (now wired in for leaf kinds), and a curated
  standard-register phrase map. `plain()` neutralises `<`, `>`, braces and NUL.
- **Escaping** — `escapeXml` drops XML-invalid C0 controls, lone surrogates and
  U+FFFE/U+FFFF, then escapes `& < > " '`. `escapeLatex` applies the same input
  sanitisation before LaTeX escaping. `exportTree` is pure/deterministic.

## Evidence (commands run)

| Command | Result |
|---|---|
| `npx vitest run tests/D-export.test.ts tests/D-validity.test.ts tests/D-chem-mech.test.ts` | **32 passed, 0 failed** (18 + 8 + 6) |
| `npx vitest run` | **164 passed, 0 failed** across 18 files (final run) |
| `npx tsc --noEmit --strict ... src/core/export.ts` | exit 0 |
| `npm run build` | **FAIL** (final run) — see blocker below |

Fixtures: fraction/root/sup/sub (exact MathML, LaTeX and alt text), chemistry
arrow/charge/state, mechanics vector/units, all 16 kinds individually and as showcase in
inline and block mode, determinism, escaping, image-free assertions, plus a strict
in-test XML checker (balanced tags, quoted attributes, known MathML element set, no
`data-*`, valid entities, no invalid control characters). That checker is ours, not the
W3C Nu validator.

## Blocker (exact, reproducible)

`npm run build` fails in `tsc -b` on two files owned by other streams:

```
src/ui/app.ts(1,15): error TS2305: Module '"../core/types"' has no exported member 'CursorCommand'.
tests/C-keys.test.ts(6,5): error TS2783: 'key' is specified more than once, so this usage will be overwritten.
```

- `CursorCommand` appears only in `src/ui/app.ts`; it is not in `src/core/types.ts` or
  `src/core/CONTRACT.md`. Renaming/adding it in the contract is out of Stream D scope.
- `tests/C-keys.test.ts` spreads `...overrides` after `key: overrides.key`.

I did not edit those files (ownership + shared contract). `vite build` itself is not
reached; no D-owned type errors exist.

## Manual checks — NOT RUN (not passes)

- NVDA and JAWS on Firefox reading the exported MathML (A9): **MANUAL NOTRUN**.
- Mobile haptics on physical devices (A8): **MANUAL NOTRUN**.
- Real blind/low-vision user usability: **NONE RUN**. No proxy session was run or
  claimed; a blindfold proxy would be an engineering check only.
- 320 px / 400% reflow (A12), reduced-motion parity (A11), keyboard-only end-to-end
  (A13), DevTools network silence (A17), console cleanliness (A18), cold start (A20):
  all **MANUAL NOTRUN**. See `docs/a11y.md`.

No WCAG conformance is claimed from these static tests. No "first" or superiority claim
is made.

## Known gaps / next steps

1. MathML for `mroot` (indexed roots) is emitted via the shared `Root` node's children;
   only the square-root path has a fixture so far — add an indexed-root fixture when the
   tree contract allows an index child.
2. Alt text for deeply nested fractions is linearised but reads long; needs editorial
   review with a blind reader before any quality claim.
3. `annotation`/`semantics` output is not emitted; decide whether the demo wants a
   TeX annotation alongside presentation MathML.
4. Build is green only after Stream C fixes the two errors above; rerun
   `npm run build` then.
